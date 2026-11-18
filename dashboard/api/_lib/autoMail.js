// Deeksha's first-contact emails: every Migration lead with an email address gets one email, written from the sales team's templates by Position,
// sent from the sales mailbox. The queue is the auto_emails table (vps-db/data-api/auto-mail.sql; a database trigger queues every new lead);
// an n8n workflow calls tick() every minute and tick() sends at most one email, then waits 1 to 2 minutes (random) before the next.
//   - A lead that arrived after the automation was switched on (is_new) is sent at once, at any hour.
//   - The backlog (leads that were already there) is sent newest first, only inside the sending hours, up to perDay a day.
// Nothing here changes a lead; the sent email is logged in auto_emails, in the sales team's email log (task_events 'emailed', so the sales
// screen shows "already emailed") and in Deeksha's Sent folder (dk_email_messages).
import { callData } from './orbitData.js';
import { DEFAULT_TEMPLATES, cleanTemplates, leadEmail, pickTemplate, renderEmail } from '../../src/lib/salesEmail.js';
import { parseSmtp, sendSalesMail } from './salesMail.js';
import { scopeOfReference } from '../../src/lib/atsScope.js';
import { addDays, istDayOf } from '../../src/lib/leadAnalytics.js';
import { istIso } from '../../src/lib/taskRules.js';

export const KEY = 'auto_mail';
const KEY_SMTP = 'sales_email_smtp';
const KEY_TEMPLATES = 'sales_email_templates';
export const DEFAULTS = { on: false, perDay: 325, from: '09:00', to: '18:00', nextAt: 0 };
const STUCK_MS = 10 * 60_000;

const run = (request) => callData({ op: 'query', request }).then(d => d?.rows || []);
const select = (table, columns, filters, order, limit = 5000) => run({ op: 'select', table, columns, filters, order, limit });
const count = (table, filters) => callData({ op: 'query', request: { op: 'select', table, columns: 'lead_id', filters, limit: 1, count: true } }).then(d => Number(d?.count || 0));
const getSetting = async (key) => (await select('app_settings', 'value', [{ col: 'key', op: 'eq', value: key }], undefined, 1))[0]?.value ?? null;
const parseJson = (text) => { try { return JSON.parse(text) || {}; } catch { return {}; } };

export const parseConfig = (text) => ({ ...DEFAULTS, ...parseJson(text) });
const minutesOf = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
// Is this moment (ms) inside the sending hours (India time)?
export function inWindow(cfg, ms) {
  const d = new Date(ms + 19_800_000);
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return m >= minutesOf(cfg.from) && m < minutesOf(cfg.to);
}

// A lead the automation may email right now: a Migration lead (not Marketing / Scania / Toyota / Orbit AU Website) that is not a Sales Team lead, with an address.
export function problemWith(lead) {
  if (!lead) return 'The lead is not in the ATS any more';
  if (scopeOfReference(lead.References) !== 'migration') return 'Marketing lead';
  if (String(lead.References ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === 'sales team') return 'Sales Team lead';
  if (!leadEmail(lead)) return 'No valid email address';
  return '';
}

async function getTemplates() {
  const text = await getSetting(KEY_TEMPLATES);
  if (!text) return DEFAULT_TEMPLATES;
  try { return cleanTemplates(JSON.parse(text)); } catch { return DEFAULT_TEMPLATES; }
}

// Who the sales team already emailed (by lead and by address): they are not emailed again.
async function salesEmailed() {
  const rows = await select('task_events', 'lead_id,person,detail', [{ col: 'kind', op: 'eq', value: 'emailed' }, { col: 'person', op: 'neq', value: 'Auto' }], undefined, 5000);
  return { leads: new Set(rows.map(r => String(r.lead_id))), addresses: new Set(rows.map(r => String(parseJson(r.detail).to || '').toLowerCase()).filter(Boolean)) };
}

const nextRow = async (cfg, now) => {
  const queued = { col: 'status', op: 'eq', value: 'queued' };
  const fresh = (await select('auto_emails', 'lead_id,attempts', [queued, { col: 'is_new', op: 'eq', value: true }], [{ col: 'queued_at', ascending: true }, { col: 'lead_id', ascending: true }], 1))[0];
  if (fresh) return fresh;
  if (!inWindow(cfg, now)) return null;
  const sentToday = await count('auto_emails', [{ col: 'is_new', op: 'eq', value: false }, { col: 'status', op: 'in', value: ['sent', 'failed'] }, { col: 'at', op: 'gte', value: `${istDayOf(now)}T00:00:00+05:30` }]);
  if (sentToday >= cfg.perDay) return null;
  return (await select('auto_emails', 'lead_id,attempts', [queued, { col: 'is_new', op: 'eq', value: false }], [{ col: 'lead_id', ascending: false }], 1))[0] || null;
};

const finish = (leadId, values) => run({ op: 'update', table: 'auto_emails', values, filters: [{ col: 'lead_id', op: 'eq', value: leadId }], returning: false });

// A send that started and never finished (the server stopped in the middle) may or may not have gone out: it is marked failed and never retried by itself.
const freeStuck = (now) => run({ op: 'update', table: 'auto_emails', values: { status: 'failed', error: 'Interrupted: check the Sent folder before retrying' }, filters: [{ col: 'status', op: 'eq', value: 'sending' }, { col: 'at', op: 'lt', value: istIso(now - STUCK_MS) }], returning: false });

// One step of the automation. Returns { status }: off | wait (+waitSeconds) | idle | busy | sent | failed.
export async function tick(now = Date.now(), rand = Math.random) {
  const text = await getSetting(KEY);
  const cfg = parseConfig(text);
  if (!text || !cfg.on) return { status: 'off' };
  if (now < cfg.nextAt) return { status: 'wait', waitSeconds: Math.ceil((cfg.nextAt - now) / 1000) };
  await freeStuck(now);
  const sales = await salesEmailed();
  for (let tries = 0; tries < 8; tries += 1) {
    const row = await nextRow(cfg, now);
    if (!row) return { status: 'idle' };
    const claimed = await run({ op: 'update', table: 'auto_emails', values: { status: 'sending', attempts: (row.attempts || 0) + 1, at: istIso(now) }, filters: [{ col: 'lead_id', op: 'eq', value: row.lead_id }, { col: 'status', op: 'eq', value: 'queued' }] });
    if (!claimed.length) continue; // another run took it
    const lead = (await select('ats', 'id,Full Name,Email,AlternateEmail,Position,References', [{ col: 'id', op: 'eq', value: row.lead_id }], undefined, 1))[0];
    const to = lead ? leadEmail(lead) : '';
    const problem = problemWith(lead) || (sales.leads.has(String(row.lead_id)) || sales.addresses.has(to.toLowerCase()) ? 'The sales team already emailed this person' : '');
    if (problem) { await finish(row.lead_id, { status: 'skipped', error: problem, at: istIso(now) }); continue; } // a skipped lead does not use up the gap

    // The gap: the next email is 1 to 2 minutes away. Only the run that wins this swap sends.
    const next = now + 60_000 + Math.floor(rand() * 60_001);
    const won = await run({ op: 'update', table: 'app_settings', values: { value: JSON.stringify({ ...cfg, nextAt: next }) }, filters: [{ col: 'key', op: 'eq', value: KEY }, { col: 'value', op: 'eq', value: text }] });
    if (!won.length) { await finish(row.lead_id, { status: 'queued' }); return { status: 'busy' }; }

    const template = pickTemplate(await getTemplates(), { position: lead.Position, reference: lead.References });
    const mail = renderEmail(template);
    const smtp = parseSmtp(await getSetting(KEY_SMTP));
    try {
      const out = await sendSalesMail(smtp, { to, ...mail });
      const at = istIso();
      await finish(row.lead_id, { status: 'sent', at, template_id: template.id, subject: mail.subject, position: lead.Position ?? null, reference: lead.References ?? null, message_id: out.messageId || null, error: null });
      await log(lead, to, template, mail, smtp, out, at);
      return { status: 'sent', leadId: row.lead_id, nextInSeconds: Math.round((next - now) / 1000) };
    } catch (e) {
      await finish(row.lead_id, { status: 'failed', at: istIso(), template_id: template.id, subject: mail.subject, position: lead.Position ?? null, reference: lead.References ?? null, error: String(e?.message || 'The email could not be sent').slice(0, 300) });
      return { status: 'failed', leadId: row.lead_id };
    }
  }
  return { status: 'idle' };
}

// The sent email goes into the sales team's log (so a salesperson sees "already emailed") and into Deeksha's Sent folder. A problem here never undoes the send.
async function log(lead, to, template, mail, smtp, out, at) {
  const name = lead['Full Name'] || '';
  try {
    await run({ op: 'insert', table: 'task_events', values: [{ at, lead_id: lead.id, person: 'Auto', kind: 'emailed', detail: JSON.stringify({ to, template: template.id, name: template.name, subject: mail.subject, body: template.body, via: out.via, auto: true }) }], returning: false });
  } catch (e) { console.error('The automatic email could not be added to the sales log:', e?.message); }
  try {
    await run({ op: 'insert', table: 'dk_email_messages', values: [{ thread_id: `auto-${lead.id}`, direction: 'outbound', folder: 'sent', sender_email: smtp.user, sender_name: smtp.fromName, recipient_email: to, recipient_name: name, subject: mail.subject, body_html: mail.html, body_text: mail.text, contact_name: name, is_read: true, message_id: out.messageId || `auto-${lead.id}@orbit`, date: at }], returning: false });
  } catch (e) { console.error('The automatic email could not be added to the Sent folder:', e?.message); }
}

// ---- Settings, retry and the numbers for the screens ---------------------------------------------------------------------------------------
export async function setOn(on) {
  const text = await getSetting(KEY);
  if (!text) throw Object.assign(new Error('The automatic emails are not set up yet'), { status: 503 });
  await run({ op: 'upsert', table: 'app_settings', values: [{ key: KEY, value: JSON.stringify({ ...parseConfig(text), on: Boolean(on) }), description: 'Deeksha first-contact emails: on, per day, sending hours, next send time' }], onConflict: 'key', returning: false });
  return { on: Boolean(on) };
}

// Failed leads (except an interrupted one, which may have gone out) go back in the queue.
export async function retryFailed() {
  const failed = (await select('auto_emails', 'lead_id,error', [{ col: 'status', op: 'eq', value: 'failed' }], undefined, 2000)).filter(r => !String(r.error || '').startsWith('Interrupted'));
  let retried = 0;
  for (let i = 0; i < failed.length; i += 500) {
    const part = failed.slice(i, i + 500).map(r => r.lead_id);
    const done = await run({ op: 'update', table: 'auto_emails', values: { status: 'queued', error: null }, filters: [{ col: 'lead_id', op: 'in', value: part }, { col: 'status', op: 'eq', value: 'failed' }], returning: false });
    retried += done.length || part.length;
  }
  return { retried };
}

const tally = (rows, keyOf) => {
  const map = new Map();
  for (const r of rows) { const k = keyOf(r) || '(blank)'; map.set(k, (map.get(k) || 0) + 1); }
  return [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
};

// Status, the queue, and the emails of the picked days (India days, both ends included).
export async function stats({ from, to }, now = Date.now()) {
  const text = await getSetting(KEY);
  const cfg = parseConfig(text);
  const today = istDayOf(now);
  const inRange = [{ col: 'status', op: 'in', value: ['sent', 'failed'] }, { col: 'at', op: 'gte', value: `${from}T00:00:00+05:30` }, { col: 'at', op: 'lt', value: `${addDays(to, 1)}T00:00:00+05:30` }];
  const [rows, queuedNew, queuedBacklog, failed, skipped, sentAll, sentToday] = await Promise.all([
    select('auto_emails', 'lead_id,email,status,is_new,at,template_id,subject,position,reference,error', inRange, [{ col: 'at', ascending: false }], 5000),
    count('auto_emails', [{ col: 'status', op: 'eq', value: 'queued' }, { col: 'is_new', op: 'eq', value: true }]),
    count('auto_emails', [{ col: 'status', op: 'eq', value: 'queued' }, { col: 'is_new', op: 'eq', value: false }]),
    count('auto_emails', [{ col: 'status', op: 'eq', value: 'failed' }]),
    count('auto_emails', [{ col: 'status', op: 'eq', value: 'skipped' }]),
    count('auto_emails', [{ col: 'status', op: 'eq', value: 'sent' }]),
    count('auto_emails', [{ col: 'status', op: 'eq', value: 'sent' }, { col: 'at', op: 'gte', value: `${today}T00:00:00+05:30` }])
  ]);
  const sent = rows.filter(r => r.status === 'sent');
  const days = new Map();
  for (const r of rows) { const d = istDayOf(Date.parse(r.at)); const x = days.get(d) || { day: d, sent: 0, failed: 0 }; x[r.status] += 1; days.set(d, x); }
  const recent = rows.slice(0, 200);
  const ids = [...new Set(recent.map(r => r.lead_id))];
  const names = {};
  for (let i = 0; i < ids.length; i += 200) for (const r of await select('ats', 'id,Full Name', [{ col: 'id', op: 'in', value: ids.slice(i, i + 200) }], undefined, 200)) names[r.id] = r['Full Name'] || '';
  return {
    today, from, to,
    config: { on: Boolean(text) && cfg.on, setUp: Boolean(text), perDay: cfg.perDay, from: cfg.from, to: cfg.to, nextAt: cfg.nextAt },
    totals: { sentAll, sentToday, queuedNew, queuedBacklog, failed, skipped, sentInRange: sent.length, failedInRange: rows.length - sent.length },
    daily: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byTemplate: tally(sent, r => r.template_id), byPosition: tally(sent, r => String(r.position || '').trim()), byReference: tally(sent, r => String(r.reference || '').trim()),
    recent: recent.map(r => ({ ...r, name: names[r.lead_id] || '' }))
  };
}
