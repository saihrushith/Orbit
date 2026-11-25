// The webinar emails (Email dashboard > Webinar). The registrations are read from the Google Sheet "485 Visa Webinar Registrations"
// (tab Registrations) through the n8n workflow "Webinar registrations (dashboard)". Only registrations with In Australia = Yes get the email,
// each address once per campaign, and only when someone presses Send: they are put in the queue (table webinar_emails), and the n8n
// workflow "Webinar emails (sender)" sends them one by one, waiting 60 to 64 seconds between two emails, like the email marketing automation.
// The email is sent from the sales mailbox (api/_lib/salesMail.js); its text lives in app_settings 'webinar_email' and is edited on the page.
import { callData } from './orbitData.js';
import { HttpError } from './errors.js';
import { loadSmtp, sendSalesMail } from './salesMail.js';
import { buildIcs, configProblem, eligibleRows, isEmail, normalizeConfig, renderWebinarEmail, webinarNumbers } from '../../src/lib/webinarEmail.js';
import { istIso } from '../../src/lib/taskRules.js';

const N8N = 'https://n8n.srv2003019.hstgr.cloud/webhook';
const REG_URL = (process.env.ORBIT_WEBINAR_ROWS_URL || '').trim() || `${N8N}/orbit-webinar-registrations`;
const LOOP_URL = (process.env.ORBIT_WEBINAR_LOOP_URL || '').trim() || `${N8N}/orbit-webinar-sender`;
const KEY_CFG = 'webinar_email';
const KEY_STATE = 'webinar_state';
const LOOP_IDLE_MS = 3 * 60_000; // no heartbeat for this long = no sender loop is running
const key = () => (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();

const run = (request) => callData({ op: 'query', request }).then(d => d?.rows || []);
const select = (table, columns, filters, order, limit = 5000) => run({ op: 'select', table, columns, filters, order, limit });
const count = (filters) => callData({ op: 'query', request: { op: 'select', table: 'webinar_emails', columns: 'id', filters, limit: 1, count: true } }).then(d => Number(d?.count || 0));
const getSetting = async (k) => (await select('app_settings', 'value', [{ col: 'key', op: 'eq', value: k }], undefined, 1))[0]?.value ?? null;
const setSetting = (k, value, description) => run({ op: 'upsert', table: 'app_settings', values: [{ key: k, value: JSON.stringify(value), description }], onConflict: 'key', returning: false });
const parse = (t) => { try { return JSON.parse(t) || {}; } catch { return {}; } };
const chunks = (list, n = 500) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

export const readConfig = async () => normalizeConfig(parse(await getSetting(KEY_CFG)));
const readState = async () => ({ paused: false, beat: 0, ...parse(await getSetting(KEY_STATE)) });
const writeState = (s) => setSetting(KEY_STATE, s, 'Webinar emails: paused, and the last heartbeat of the sender loop');

async function registrations() {
  let res;
  try {
    res = await fetch(REG_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key() }, body: '{}', signal: AbortSignal.timeout(25_000) });
  } catch { throw new HttpError(502, 'The registrations sheet could not be reached. Please try again.'); }
  const data = await res.json().catch(() => null);
  if (res.status === 404) throw new HttpError(502, 'The "Webinar registrations (dashboard)" workflow is switched off in n8n.');
  if (!res.ok || !Array.isArray(data?.rows)) throw new HttpError(502, 'The registrations sheet could not be read (the Google Sheets login in n8n may need reconnecting).');
  return data.rows.filter(r => r && Object.values(r).some(v => String(v ?? '').trim()));
}

// Starts the n8n sender loop unless one is already running (it beats every email).
async function kickLoop(force = false) {
  const state = await readState();
  if (!force && Date.now() - Number(state.beat || 0) < LOOP_IDLE_MS) return false;
  await writeState({ ...state, beat: Date.now() });
  try { await fetch(LOOP_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key() }, body: '{}', signal: AbortSignal.timeout(10_000) }); } catch { /* the queue stays; Retry / Send starts it again */ }
  return true;
}

export async function overview() {
  const [config, rows, state] = await Promise.all([readConfig(), registrations(), readState()]);
  const log = await select('webinar_emails', 'id,email,name,status,queued_at,sent_at,error', [{ col: 'campaign', op: 'eq', value: config.campaign }], [{ col: 'id', ascending: false }], 5000);
  const sent = Object.fromEntries(log.map(l => [l.email, { status: l.status, at: l.sent_at }]));
  return { config, rows, log, numbers: webinarNumbers(rows, sent), state: { paused: Boolean(state.paused), running: Date.now() - Number(state.beat || 0) < LOOP_IDLE_MS } };
}

export async function saveConfig(input) {
  const config = normalizeConfig(input);
  const problem = configProblem(config);
  if (problem) throw new HttpError(400, problem);
  await setSetting(KEY_CFG, config, 'Webinar email: subject, text, Zoom details and poster');
  return { config };
}

export async function sendTest(to) {
  if (!isEmail(to)) throw new HttpError(400, 'Enter a valid email address for the test');
  const config = await readConfig();
  const mail = renderWebinarEmail(config, ''); // exactly what a registration gets (subject, text, card); with no name the greeting is "Hi there,"
  const smtp = await loadSmtp();
  const out = await sendSalesMail(smtp, { to, ...mail, icalEvent: { method: 'PUBLISH', filename: 'invite.ics', content: buildIcs(config, to, smtp.user, smtp.fromName) } });
  return { sentTo: to, via: out.via };
}

// Puts every In Australia = Yes registration that has not had this campaign's email yet into the queue, and starts the sender.
export async function queueAll() {
  const [config, rows] = await Promise.all([readConfig(), registrations()]);
  const problem = configProblem(config);
  if (problem) throw new HttpError(400, `Fix the email first: ${problem}`);
  const have = new Set((await select('webinar_emails', 'email', [{ col: 'campaign', op: 'eq', value: config.campaign }])).map(r => r.email));
  const fresh = eligibleRows(rows).filter(r => !have.has(r.email));
  for (const part of chunks(fresh)) await run({ op: 'upsert', table: 'webinar_emails', values: part.map(r => ({ campaign: config.campaign, email: r.email, name: r.name, status: 'queued', queued_at: istIso() })), onConflict: 'campaign,email', ignoreDuplicates: true, returning: false });
  const state = await readState();
  await writeState({ ...state, paused: false });
  const queued = await count([{ col: 'campaign', op: 'eq', value: config.campaign }, { col: 'status', op: 'in', value: ['queued', 'sending'] }]);
  if (queued) await kickLoop();
  return { added: fresh.length, queued };
}

export async function setPaused(paused) {
  const state = await readState();
  await writeState({ ...state, paused });
  if (!paused) await kickLoop();
  return { paused };
}

export async function retryFailed() {
  const config = await readConfig();
  const back = await run({ op: 'update', table: 'webinar_emails', values: { status: 'queued', error: '' }, filters: [{ col: 'campaign', op: 'eq', value: config.campaign }, { col: 'status', op: 'in', value: ['failed', 'sending'] }] });
  if (back.length) { const state = await readState(); await writeState({ ...state, paused: false }); await kickLoop(); }
  return { requeued: back.length };
}

// Called by the n8n sender loop (shared key): sends ONE queued email and says how many are left and how long to wait (60 to 64 seconds).
export async function sendOne() {
  const state = await readState();
  await writeState({ ...state, beat: Date.now() });
  if (state.paused) return { done: true, reason: 'paused', left: 0 };
  const config = await readConfig();
  const campaign = [{ col: 'campaign', op: 'eq', value: config.campaign }];
  const next = (await select('webinar_emails', 'id,email,name', [...campaign, { col: 'status', op: 'eq', value: 'queued' }], [{ col: 'id', ascending: true }], 1))[0];
  if (!next) return { done: true, reason: 'empty', left: 0 };
  const claimed = await run({ op: 'update', table: 'webinar_emails', values: { status: 'sending' }, filters: [{ col: 'id', op: 'eq', value: next.id }, { col: 'status', op: 'eq', value: 'queued' }] });
  let result = 'skipped';
  if (claimed.length) {
    try {
      const smtp = await loadSmtp();
      const out = await sendSalesMail(smtp, { to: next.email, ...renderWebinarEmail(config, next.name), icalEvent: { method: 'PUBLISH', filename: 'invite.ics', content: buildIcs(config, next.email, smtp.user, smtp.fromName, next.name) } });
      await run({ op: 'update', table: 'webinar_emails', values: { status: 'sent', sent_at: istIso(), message_id: out.messageId || '', error: '' }, filters: [{ col: 'id', op: 'eq', value: next.id }], returning: false });
      result = 'sent';
    } catch (e) {
      await run({ op: 'update', table: 'webinar_emails', values: { status: 'failed', error: String(e?.message || e).slice(0, 500) }, filters: [{ col: 'id', op: 'eq', value: next.id }], returning: false });
      result = 'failed';
    }
  }
  const left = await count([...campaign, { col: 'status', op: 'eq', value: 'queued' }]);
  return { done: left === 0, result, email: next.email, left, waitSeconds: 60 + Math.floor(Math.random() * 5) };
}
