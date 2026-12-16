import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { apiKey, ticketFor } from './keys.mjs';
import { HOME, accountProblem, checkSignedIn, findReplies, sendMessage } from './linkedin.mjs';
import * as queue from './queue.mjs';

const LOGIN_MS = 15 * 60_000;
const TICK_MS = 15_000;
const COOKIE = 'orbit_linkedin_login';
const hash = value => createHash('sha256').update(String(value)).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));

// Chromium opens once and keeps the signed-in profile on its volume. Jobs and the sign-in page take turns.
export function createBrowser(launch) {
  let opening;
  let turn = Promise.resolve();
  const context = () => {
    opening ??= launch().then(ctx => {
      ctx.on('close', () => { opening = undefined; });
      return ctx;
    }, error => { opening = undefined; throw error; });
    return opening;
  };
  const page = async () => {
    const ctx = await context();
    return ctx.pages()[0] ?? ctx.newPage();
  };
  return {
    page,
    // One thing at a time on the page.
    use(work) {
      const next = turn.then(async () => work(await page()));
      turn = next.catch(() => {});
      return next;
    },
    close: async () => { await (await opening?.catch(() => null))?.close().catch(() => {}); }
  };
}

export function createWorker({ pool, browser, loginActive = () => false, log = console }) {
  let layoutFailures = 0;
  const pause = async reason => {
    log.error('linkedin paused', reason);
    await queue.setState(pool, { paused: reason, ...(reason === 'signed_out' && { signedIn: false }) });
  };
  async function tick() {
    if (loginActive()) return 'login_open';
    const job = await queue.claim(pool);
    if (job) {
      return browser.use(async page => {
        let out;
        try {
          out = await sendMessage(page, job);
        } catch (error) {
          // sendMessage catches everything from the Send click on, so this message has not gone out.
          out = { state: 'failed', reason: 'LinkedIn did not load in time. Nothing was sent.' };
          log.error('linkedin send failed', error.name);
        }
        if (out.state === 'blocked') {
          await queue.release(pool, job.id);
          await pause(out.reason);
          return 'blocked';
        }
        const shot = out.shot ?? await page.screenshot({ type: 'jpeg', quality: 55, timeout: 10_000 }).catch(() => null);
        await queue.finish(pool, job.id, { ...out, shot });
        layoutFailures = out.layout ? layoutFailures + 1 : 0;
        const problem = await accountProblem(page).catch(() => null);
        if (problem) await pause(problem);
        else if (layoutFailures >= 2) { layoutFailures = 0; await pause('layout'); }
        return out.state;
      });
    }
    const people = await queue.awaitingReply(pool);
    if (!people.length) return 'idle';
    return browser.use(async page => {
      const { problem, names } = await findReplies(page, people);
      if (problem) await pause(problem);
      if (names.length) await queue.markReplied(pool, names);
      return 'replies_checked';
    });
  }
  return { tick };
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 100_000) {
      req.resume();
      throw new queue.QueueError(413, 'Request is too large');
    }
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch { /* refused below */ }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new queue.QueueError(400, 'Invalid request');
  return value;
}

const KEYS = new Set(['Enter', 'Tab', 'Shift+Tab', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape', 'ControlOrMeta+A']);
const within = (v, min, max) => Math.max(min, Math.min(max, Number(v) || 0));
async function applyInput(page, body) {
  if (body.type === 'click') return page.mouse.click(within(body.x, 0, 1280), within(body.y, 0, 800));
  if (body.type === 'wheel') {
    await page.mouse.move(within(body.x, 0, 1280), within(body.y, 0, 800));
    return page.mouse.wheel(0, within(body.dy, -800, 800));
  }
  if (body.type === 'text' && typeof body.text === 'string') return page.keyboard.insertText(body.text.slice(0, 500));
  if (body.type === 'key' && KEYS.has(body.key)) return page.keyboard.press(body.key);
  if (body.type === 'back') return page.goBack({ timeout: 10_000 }).catch(() => {});
  throw new queue.QueueError(400, 'Invalid input');
}

export function createApi({ pool, browser, secret, origin, prefix = '' }) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('The shared key must be at least 32 characters');
  if (!origin) throw new Error('The public origin is not set');
  const key = apiKey(secret);
  const html = readFileSync(new URL('./login.html', import.meta.url), 'utf8');
  const operations = { list: queue.overview, schedule: queue.schedule, edit: queue.edit, cancel: queue.cancel, settings: queue.settings, shot: queue.shot };
  const used = new Map(); // tickets already opened, until they expire
  let login = null;
  const loginActive = () => Boolean(login && login.until > Date.now());

  async function loginRoute(req, res, path, json) {
    if (req.method === 'POST' && req.headers.origin !== origin) throw new queue.QueueError(403, 'Origin not allowed');
    if (path === '/login/start' && req.method === 'POST') {
      const ticket = String((await readJson(req)).ticket ?? '');
      const [expires, nonce] = ticket.split('.');
      for (const [old, until] of used) if (until < Date.now()) used.delete(old);
      if (!/^\d{13}$/.test(expires ?? '') || !/^[a-f\d]{32}$/.test(nonce ?? '') || !same(ticket, ticketFor(secret, expires, nonce))
        || Number(expires) < Date.now() || used.has(nonce)) throw new queue.QueueError(401, 'This link has expired. Open it again from the dashboard.');
      used.set(nonce, Number(expires));
      login = { id: randomBytes(32).toString('hex'), until: Date.now() + LOGIN_MS }; // a newer sign-in page replaces an older one
      const { id } = login;
      await browser.use(page => page.goto(`${HOME}/login`, { waitUntil: 'domcontentloaded', timeout: 45_000 }));
      res.setHeader('Set-Cookie', `${COOKIE}=${id}; Path=${prefix}/login; HttpOnly; Secure; SameSite=Strict; Max-Age=${LOGIN_MS / 1000}`);
      return json(200, { success: true });
    }
    const cookie = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f\\d]{64})`).exec(req.headers.cookie ?? '')?.[1];
    if (!loginActive() || !cookie || !same(cookie, login.id)) throw new queue.QueueError(401, 'This sign-in page has expired.');
    if (path === '/login/frame' && req.method === 'GET') {
      const picture = await (await browser.page()).screenshot({ type: 'jpeg', quality: 60, timeout: 5000 });
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      return res.end(picture);
    }
    if (path === '/login/input' && req.method === 'POST') {
      const body = await readJson(req);
      await browser.use(page => applyInput(page, body));
      return json(200, { success: true });
    }
    if (path === '/login/done' && req.method === 'POST') {
      if (!await browser.use(checkSignedIn)) {
        return json(409, { success: false, error: 'LinkedIn is not showing your home page yet. Finish signing in, then press the button again.' });
      }
      await queue.signedIn(pool);
      login = null;
      return json(200, { success: true });
    }
    throw new queue.QueueError(404, 'Not found');
  }

  const server = createServer({ requestTimeout: 60_000, headersTimeout: 10_000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path === '/health' && req.method === 'GET') {
        await pool.query('SELECT 1');
        return json(200, { success: true });
      }
      if (path === '/login' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': "default-src 'none'; img-src blob: data:; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" });
        return res.end(html);
      }
      if (path.startsWith('/login/')) return await loginRoute(req, res, path, json);
      const name = path.startsWith('/api/') ? path.slice(5) : '';
      if (req.method !== 'POST' || !Object.hasOwn(operations, name)) throw new queue.QueueError(404, 'Not found');
      if (!same(req.headers['x-orbit-linkedin-key'] ?? '', key)) throw new queue.QueueError(401, 'Unauthorized');
      return json(200, { success: true, ...await operations[name](pool, await readJson(req)) });
    } catch (error) {
      if (error instanceof queue.QueueError) return json(error.status, { success: false, error: error.message });
      console.error('linkedin request failed', error.code || error.name);
      return json(503, { success: false, error: 'The LinkedIn worker could not do this right now. Please try again.' });
    }
  });
  return { server, loginActive };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: pg } = await import('pg');
  const { chromium } = await import('playwright');
  const pool = new pg.Pool({ max: 4, connectionTimeoutMillis: 10_000, statement_timeout: 15_000 });
  pool.on('error', error => console.error('linkedin database connection closed', error.code || error.name));
  await pool.query(readFileSync(new URL('./worker.sql', import.meta.url), 'utf8'));
  await queue.recover(pool);
  // English pages, because the steps look for English button names.
  const browser = createBrowser(() => chromium.launchPersistentContext(process.env.ORBIT_LINKEDIN_PROFILE, {
    headless: true, viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: false, args: ['--disable-dev-shm-usage']
  }));
  const { server, loginActive } = createApi({
    pool, browser, secret: process.env.ORBIT_DIRECT_DB_KEY?.trim(), origin: process.env.ORBIT_LINKEDIN_ORIGIN, prefix: process.env.ORBIT_LINKEDIN_PREFIX
  });
  server.listen(8080, '0.0.0.0');
  const worker = createWorker({ pool, browser, loginActive });
  let stopping = false;
  const stop = () => { stopping = true; server.close(); };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  console.info('linkedin worker ready');
  for (let n = 0; !stopping; n++) {
    await worker.tick().catch(error => console.error('linkedin run failed', error.code || error.name));
    if (n % 5000 === 0) await queue.dropOldShots(pool).catch(() => {});
    for (let waited = 0; waited < TICK_MS && !stopping; waited += 500) await new Promise(resolve => setTimeout(resolve, 500));
  }
  await browser.close();
  await pool.end();
}
