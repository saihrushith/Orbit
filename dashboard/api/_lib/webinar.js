// The webinar emails (Email dashboard > Webinar). The registrations are read from the Google Sheet "485 Visa Webinar Registrations"
// (tab Registrations) through the n8n workflow "Webinar registrations (dashboard)". Only registrations with In Australia = Yes get an email,
// each address once per email, and only when someone presses Send.
// A webinar has several emails (the confirmation, then reminders): each has its own text and its own key (campaign), so a reminder goes to
// everyone again. Pressing Send puts that email's recipients in the queue (table webinar_emails), and the n8n workflow "Webinar emails (sender)"
// sends them one by one, waiting 60 to 64 seconds between two emails, like the email marketing automation. Each sent row keeps the subject
// and the email exactly as it went out (Send log > View). The text lives in app_settings 'webinar_email' as { emails: [...] }.
import { callData } from './orbitData.js';
import { HttpError } from './errors.js';
import { loadSmtp, sendSalesMail } from './salesMail.js';
import { buildIcs, configProblem, eligibleRows, isEmail, newReminder, normalizeConfig, normalizeSettings, renderWebinarEmail, webinarNumbers } from '../../src/lib/webinarEmail.js';
import { istIso } from '../../src/lib/taskRules.js';

const N8N = 'https://n8n.srv2003019.hstgr.cloud/webhook';
const REG_URL = (process.env.ORBIT_WEBINAR_ROWS_URL || '').trim() || `${N8N}/orbit-webinar-registrations`;
const LOOP_URL = (process.env.ORBIT_WEBINAR_LOOP_URL || '').trim() || `${N8N}/orbit-webinar-sender`;
const KEY_CFG = 'webinar_email';
const KEY_STATE = 'webinar_state';
const LOOP_IDLE_MS = 3 * 60_000; // no heartbeat for this long = no sender loop is running
const MAX_EMAILS = 20;
const LOG_COLUMNS = 'id,campaign,email,name,status,queued_at,sent_at,error,subject';
const key = () => (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();

const run = (request) => callData({ op: 'query', request }).then(d => d?.rows || []);
const select = (table, columns, filters, order, limit = 5000) => run({ op: 'select', table, columns, filters, order, limit });
const count = (filters) => callData({ op: 'query', request: { op: 'select', table: 'webinar_emails', columns: 'id', filters, limit: 1, count: true } }).then(d => Number(d?.count || 0));
const getSetting = async (k) => (await select('app_settings', 'value', [{ col: 'key', op: 'eq', value: k }], undefined, 1))[0]?.value ?? null;
const setSetting = (k, value, description) => run({ op: 'upsert', table: 'app_settings', values: [{ key: k, value: JSON.stringify(value), description }], onConflict: 'key', returning: false });
const parse = (t) => { try { return JSON.parse(t) || {}; } catch { return {}; } };
const chunks = (list, n = 500) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

export const readEmails = async () => normalizeSettings(parse(await getSetting(KEY_CFG))).emails;
const writeEmails = (emails) => setSetting(KEY_CFG, { emails }, 'Webinar emails: the confirmation and the reminders (subject, text, Zoom details, poster)');
const emailOf = (emails, k) => {
  const e = emails.find(x => x.campaign === k);
  if (!e) throw new HttpError(404, 'This email was not found. Refresh the page.');
  return e;
};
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
async function kickLoop() {
  const state = await readState();
  if (Date.now() - Number(state.beat || 0) < LOOP_IDLE_MS) return false;
  await writeState({ ...state, beat: Date.now() });
  try { await fetch(LOOP_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key() }, body: '{}', signal: AbortSignal.timeout(10_000) }); } catch { /* the queue stays; Retry / Send starts it again */ }
  return true;
}

// Everything the page shows. `selected` = the email the numbers are about (default: the first one).
export async function overview(selected) {
  const [emails, rows, state] = await Promise.all([readEmails(), registrations(), readState()]);
  const current = emails.find(e => e.campaign === selected) || emails[0];
  const log = await select('webinar_emails', LOG_COLUMNS, [{ col: 'campaign', op: 'in', value: emails.map(e => e.campaign) }], [{ col: 'id', ascending: false }], 5000);
  const byEmail = (k) => Object.fromEntries(log.filter(l => l.campaign === k).map(l => [l.email, { status: l.status, at: l.sent_at }]));
  const perEmail = Object.fromEntries(emails.map(e => [e.campaign, webinarNumbers(rows, byEmail(e.campaign))]));
  return { emails, selected: current.campaign, config: current, rows, log, numbers: perEmail[current.campaign], perEmail, state: { paused: Boolean(state.paused), running: Date.now() - Number(state.beat || 0) < LOOP_IDLE_MS } };
}

// Saves one email (found by its key); a new key adds it.
export async function saveConfig(input) {
  const config = normalizeConfig(input);
  const problem = configProblem(config);
  if (problem) throw new HttpError(400, problem);
  const emails = await readEmails();
  const i = emails.findIndex(e => e.campaign === config.campaign);
  if (i >= 0) emails[i] = config; else { if (emails.length >= MAX_EMAILS) throw new HttpError(400, `At most ${MAX_EMAILS} emails`); emails.push(config); }
  await writeEmails(emails);
  return { config, emails };
}

// A new reminder, copied from an email (same Zoom details and text, new key, so it can go to everyone again).
export async function addReminder(fromKey) {
  const emails = await readEmails();
  if (emails.length >= MAX_EMAILS) throw new HttpError(400, `At most ${MAX_EMAILS} emails`);
  const config = newReminder(emails, fromKey);
  emails.push(config);
  await writeEmails(emails);
  return { config, emails };
}

// Removes an email that nobody has been sent (and nobody is waiting for).
export async function removeEmail(k) {
  const emails = await readEmails();
  emailOf(emails, k);
  if (emails.length <= 1) throw new HttpError(400, 'Keep at least one email');
  if (await count([{ col: 'campaign', op: 'eq', value: k }])) throw new HttpError(409, 'This email was already sent or queued, so it stays (its send log needs it)');
  const rest = emails.filter(e => e.campaign !== k);
  await writeEmails(rest);
  return { emails: rest };
}

// One email, exactly as it goes out (also used for the test): { subject, html, text, icalEvent }.
function compose(config, smtp, to, name) {
  return { ...renderWebinarEmail(config, name), icalEvent: { method: 'PUBLISH', filename: 'invite.ics', content: buildIcs(config, to, smtp.user, smtp.fromName, name) } };
}

export async function sendTest(to, k) {
  if (!isEmail(to)) throw new HttpError(400, 'Enter a valid email address for the test');
  const config = emailOf(await readEmails(), k);
  const smtp = await loadSmtp();
  const out = await sendSalesMail(smtp, { to, ...compose(config, smtp, to, '') }); // exactly what a registration gets; with no name the greeting is "Hi there,"
  return { sentTo: to, via: out.via };
}

// Puts every In Australia = Yes registration that has not had THIS email yet into the queue, and starts the sender.
export async function queueAll(k) {
  const [emails, rows] = await Promise.all([readEmails(), registrations()]);
  const config = emailOf(emails, k);
  const problem = configProblem(config);
  if (problem) throw new HttpError(400, `Fix the email first: ${problem}`);
  const have = new Set((await select('webinar_emails', 'email', [{ col: 'campaign', op: 'eq', value: config.campaign }])).map(r => r.email));
  const fresh = eligibleRows(rows).filter(r => !have.has(r.email));
  for (const part of chunks(fresh)) await run({ op: 'upsert', table: 'webinar_emails', values: part.map(r => ({ campaign: config.campaign, email: r.email, name: r.name, status: 'queued', queued_at: istIso() })), onConflict: 'campaign,email', ignoreDuplicates: true, returning: false });
  const state = await readState();
  await writeState({ ...state, paused: false });
  const queued = await count([{ col: 'status', op: 'in', value: ['queued', 'sending'] }]);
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
  const back = await run({ op: 'update', table: 'webinar_emails', values: { status: 'queued', error: '' }, filters: [{ col: 'status', op: 'in', value: ['failed', 'sending'] }] });
  if (back.length) { const state = await readState(); await writeState({ ...state, paused: false }); await kickLoop(); }
  return { requeued: back.length };
}

// The email one person got, exactly as it was sent. Rows sent before the email was kept are shown again from the current text.
export async function sentEmail(id) {
  const row = (await select('webinar_emails', 'id,campaign,email,name,status,sent_at,subject,html,error', [{ col: 'id', op: 'eq', value: id }], undefined, 1))[0];
  if (!row) throw new HttpError(404, 'This email was not found');
  if (row.html) return { row, subject: row.subject, html: row.html, exact: true };
  const config = (await readEmails()).find(e => e.campaign === row.campaign);
  if (!config) return { row, subject: row.subject || '', html: '', exact: false };
  const mail = renderWebinarEmail(config, row.name);
  return { row, subject: mail.subject, html: mail.html, exact: false };
}

// Called by the n8n sender loop (shared key): sends ONE queued email (oldest first, whatever email it is) and says how many are left
// and how long to wait (60 to 64 seconds).
export async function sendOne() {
  const state = await readState();
  await writeState({ ...state, beat: Date.now() });
  if (state.paused) return { done: true, reason: 'paused', left: 0 };
  const next = (await select('webinar_emails', 'id,campaign,email,name', [{ col: 'status', op: 'eq', value: 'queued' }], [{ col: 'id', ascending: true }], 1))[0];
  if (!next) return { done: true, reason: 'empty', left: 0 };
  const claimed = await run({ op: 'update', table: 'webinar_emails', values: { status: 'sending' }, filters: [{ col: 'id', op: 'eq', value: next.id }, { col: 'status', op: 'eq', value: 'queued' }] });
  let result = 'skipped';
  if (claimed.length) {
    const config = (await readEmails()).find(e => e.campaign === next.campaign);
    if (!config) {
      await run({ op: 'update', table: 'webinar_emails', values: { status: 'failed', error: 'This email was removed from the Webinar page' }, filters: [{ col: 'id', op: 'eq', value: next.id }], returning: false });
      result = 'failed';
    } else {
      try {
        const smtp = await loadSmtp();
        const mail = compose(config, smtp, next.email, next.name);
        const out = await sendSalesMail(smtp, { to: next.email, ...mail });
        await run({ op: 'update', table: 'webinar_emails', values: { status: 'sent', sent_at: istIso(), message_id: out.messageId || '', error: '', subject: mail.subject, html: mail.html }, filters: [{ col: 'id', op: 'eq', value: next.id }], returning: false });
        result = 'sent';
      } catch (e) {
        await run({ op: 'update', table: 'webinar_emails', values: { status: 'failed', error: String(e?.message || e).slice(0, 500) }, filters: [{ col: 'id', op: 'eq', value: next.id }], returning: false });
        result = 'failed';
      }
    }
  }
  const left = await count([{ col: 'status', op: 'eq', value: 'queued' }]);
  return { done: left === 0, result, email: next.email, left, waitSeconds: 60 + Math.floor(Math.random() * 5) };
}
