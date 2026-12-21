import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { decodeAttachments } from '../../dashboard/src/lib/attachments.js';
import { sendManualMessage } from './runner.mjs';
import { todayReport } from './today.mjs';
import { cancelCustom, customCandidatesFor, customJobs, queueCustom, takeFromPool } from './custom.mjs';

const hash = value => createHash('sha256').update(value).digest();
const email = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const id = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function respond(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function messageInput(body) {
  const { requestId, actor, to, cc = [], subject, html = '', text = '', inReplyTo, attachments, exact } = body || {};
  if (typeof requestId !== 'string' || !id.test(requestId) || typeof actor !== 'string' || !actor || actor.length > 255
    || typeof to !== 'string' || to.length > 255 || !email.test(to) || !Array.isArray(cc) || cc.length > 5
    || !cc.every(address => typeof address === 'string' && address.length <= 255 && email.test(address))
    || typeof subject !== 'string' || !subject.trim() || subject.length > 300 || /[\r\n]/.test(subject)
    || typeof html !== 'string' || typeof text !== 'string' || (!html && !text) || html.length > 500000 || text.length > 500000
    || (inReplyTo && (typeof inReplyTo !== 'string' || !/^<[^<>\s]+@[^<>\s]+>$/.test(inReplyTo)))) {
    throw new Error('Invalid email request');
  }
  return { id: requestId, actor, to, cc, subject, html, text, inReplyTo, attachments: decodeAttachments(attachments), exact: exact === true };
}

// The request body as JSON; null when it is too large.
async function readJson(req) {
  let length = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 4_500_000) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// Custom engine actions. "queue" and "pool" lead to emails going out, so they need sending switched on.
const custom = {
  candidates: { run: customCandidatesFor },
  jobs: { run: customJobs },
  today: { run: todayReport },
  queue: { sends: true, run: queueCustom },
  cancel: { run: cancelCustom },
  pool: { sends: true, run: takeFromPool }
};

async function handleCustom(req, res, pool, config, action) {
  if (action.sends && !config.campaignEnabled) return respond(res, 503, { error: 'Orbit sending is disabled for this mailbox.' });
  let body;
  try {
    body = await readJson(req);
  } catch {
    return respond(res, 400, { error: 'Invalid request' });
  }
  if (!body) return respond(res, 413, { error: 'Request is too large' });
  let db;
  try {
    db = await pool.connect();
    return respond(res, 200, { success: true, campaignEnabled: config.campaignEnabled, ...await action.run(db, config, body) });
  } catch (error) {
    if (error.status) return respond(res, error.status, { error: error.message });
    console.error(config.mailbox, 'custom_request_failed', error.code || error.name);
    return respond(res, 503, { error: error.code === '42P01' ? 'Run worker.sql on the server first.' : 'The Custom engine is unavailable right now.' });
  } finally {
    db?.release();
  }
}

export function startManualApi({ pool, config, send, key, port }) {
  if (typeof key !== 'string' || key.length < 32) throw new Error('Manual mail API key must have at least 32 characters');
  const keyHash = hash(key);
  const server = createServer({ requestTimeout: 20000, headersTimeout: 10000 }, async (req, res) => {
    if (!timingSafeEqual(hash(String(req.headers['x-orbit-mail-key'] ?? '')), keyHash)) return respond(res, 401, {});
    if (req.method === 'GET' && req.url === '/activity') {
      try {
        const result = await pool.query(`SELECT recipient, step, state, claimed_at, finished_at, error_code, verification_code
          FROM public.orbit_outreach_delivery WHERE mailbox = $1
          UNION ALL
          SELECT envelope->>'to', NULL, state, claimed_at, finished_at, error_code, NULL
          FROM public.orbit_outreach_manual_delivery WHERE mailbox = $1
          ORDER BY claimed_at DESC LIMIT 50`, [config.mailbox]);
        const errors = await pool.query(`SELECT event_at, event_code FROM public.orbit_outreach_run_events
          WHERE mailbox = $1 ORDER BY id DESC LIMIT 20`, [config.mailbox]);
        return respond(res, 200, { success: true, campaignEnabled: config.campaignEnabled, deliveries: result.rows, errors: errors.rows });
      } catch {
        return respond(res, 503, { error: 'Delivery history unavailable' });
      }
    }
    const name = req.method === 'POST' && req.url.startsWith('/custom/') ? req.url.slice('/custom/'.length) : '';
    if (Object.hasOwn(custom, name)) return handleCustom(req, res, pool, config, custom[name]);
    if (req.method !== 'POST' || req.url !== '/send') return respond(res, 404, {});
    if (!config.campaignEnabled) return respond(res, 503, { error: 'Orbit sending is disabled for this mailbox.' });
    let parsed;
    try {
      const body = await readJson(req);
      if (!body) return respond(res, 413, { error: 'Email request is too large' });
      parsed = messageInput(body);
    } catch {
      return respond(res, 400, { error: 'Invalid email request' });
    }
    let db;
    try {
      db = await pool.connect();
      const result = await sendManualMessage(db, config, send, parsed);
      if (result.state !== 'sent') return respond(res, 409, { error: 'Delivery needs review. This request will not send a second copy.' });
      return respond(res, 200, { success: true, messageId: result.messageId, message: result.message });
    } catch {
      return respond(res, 502, { error: 'Delivery could not be confirmed. Check Sent before retrying.' });
    } finally {
      db?.release();
    }
  });
  server.listen(port, '0.0.0.0');
  return server;
}
