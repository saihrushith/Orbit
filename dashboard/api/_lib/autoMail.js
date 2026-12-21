// Deeksha's first-contact emails: every Migration lead with an email address gets one email, written from the sales team's templates by Position,
// sent from the sales mailbox. The queue is the auto_emails table (vps-db/data-api/auto-mail.sql; a database trigger queues every new lead);
// an n8n workflow calls tick() every minute and tick() sends at most one email, then waits 1 to 2 minutes (random) before the next.
//   - A lead that arrived after the automation was switched on (is_new) is sent at once, at any hour.
//   - The backlog (leads that were already there) is sent newest first, only inside the sending hours, up to perDay a day.
// Nothing here changes a lead; the sent email is logged in auto_emails, in the sales team's email log (task_events 'emailed', so the sales
// screen shows "already emailed") and in Deeksha's Sent folder (dk_email_messages).
// Replies: an n8n workflow reads the mailbox (IMAP) and posts every incoming message to recordInbound(), which sorts it (reply, bounce, automatic reply),
// links it to the email it answers and stores it in Deeksha's Inbox (dk_email_messages, thread "auto-<lead id>"). Nothing is marked read in the mailbox.
import { callData } from './orbitData.js';
import { HttpError } from './errors.js';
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

export async function getTemplates() {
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

// ---- Incoming mail -------------------------------------------------------------------------------------------------------------------------
const ADDRESS = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const addressOf = (v) => (String(v ?? '').match(ADDRESS) || [])[0]?.toLowerCase() || '';
// What the person wrote, without the quoted mail below it.
const ownWords = (text) => String(text ?? '').replace(/\r\n/g, '\n').split(/\n(?:-{2,}\s*Original Message|On .{5,120}wrote:|From:\s.+\nSent:)/i)[0].split('\n').filter(l => !l.trim().startsWith('>')).join('\n').slice(0, 3000);

// Sorts one incoming message: { folder, cls, reason }. cls is one of the classes of the email tables (Hot, Warm, Cold, Do Not Contact, Bounced, Auto Reply).
// Rules, not guesswork: a delivery failure, an automatic reply, a request to stop, a no, a question or an interest, otherwise a plain reply (Warm).
export function classifyInbound(m) {
  const from = String(m.from ?? '').toLowerCase();
  const subject = String(m.subject ?? '');
  if (/mailer-daemon|postmaster|mail delivery (sub)?system/.test(from) || /undeliver|delivery status notification|delivery has failed|returned mail|failure notice|mail delivery failed|message not delivered/i.test(subject)) return { folder: 'bounced', cls: 'Bounced', reason: 'Delivery failure' };
  const auto = String(m.autoSubmitted ?? '').toLowerCase();
  if ((auto && auto !== 'no') || /automatic reply|auto[- ]?reply|autoreply|out of office|away from (the )?office|on annual leave|vacation reply/i.test(subject)) return { folder: 'auto_reply', cls: 'Auto Reply', reason: 'Automatic reply' };
  const words = ownWords(m.text) || String(m.text ?? '').slice(0, 3000);
  if (/unsubscribe|remove me|stop (emailing|contacting|sending|messaging)|do not (contact|email)|don'?t (contact|email)/i.test(words)) return { folder: 'inbox', cls: 'Do Not Contact', reason: 'Asked to stop' };
  if (/not interested|no longer interested|don'?t need|do not need|already (have|got|applied|lodged)|not looking/i.test(words)) return { folder: 'inbox', cls: 'Cold', reason: 'Not interested' };
  if (/interested|call me|please call|phone|whatsapp|contact me|more info|more details|how much|cost|fee|price|consult|appointment|book|eligib|please (send|share|advise)|can you help|\byes\b/i.test(words)) return { folder: 'inbox', cls: 'Hot', reason: 'Asked for contact or details' };
  return { folder: 'inbox', cls: 'Warm', reason: 'Replied' };
}

// The lead an incoming message belongs to, from what we sent: the message it answers (In-Reply-To / References), else the email we sent to the address that
// wrote (or, for a bounce, the address that failed). Works for the automatic emails and for the sales team's own. Returns the lead id or null.
async function leadOfInbound(m, kind, ownAddress) {
  const refs = [m.inReplyTo, ...String(m.references ?? '').split(/\s+/)].map(x => String(x).trim()).filter(Boolean).slice(0, 20);
  if (refs.length) {
    const sent = (await select('dk_email_messages', 'thread_id', [{ col: 'direction', op: 'eq', value: 'outbound' }, { col: 'message_id', op: 'in', value: refs }], undefined, 1))[0];
    const lead = /^(auto|sales)-(\d+)$/.exec(sent?.thread_id || '');
    if (lead) return Number(lead[2]);
  }
  const candidates = kind === 'bounced' ? [...new Set((String(m.text ?? '').match(ADDRESS) || []).map(a => a.toLowerCase()))].filter(a => a !== ownAddress && !/mailer-daemon|postmaster/.test(a)).slice(0, 10) : [addressOf(m.from)].filter(Boolean);
  if (!candidates.length) return null;
  for (const address of candidates.slice(0, 5)) {
    const sent = (await select('dk_email_messages', 'thread_id,recipient_email', [{ col: 'direction', op: 'eq', value: 'outbound' }, { col: 'recipient_email', op: 'ilike', value: address }], [{ col: 'date', ascending: false }], 5)).find(r => String(r.recipient_email).toLowerCase() === address);
    const lead = /^(auto|sales)-(\d+)$/.exec(sent?.thread_id || '');
    if (lead) return Number(lead[2]);
  }
  const row = (await select('auto_emails', 'lead_id', [{ col: 'email', op: 'in', value: candidates }, { col: 'status', op: 'eq', value: 'sent' }], [{ col: 'at', ascending: false }], 1))[0];
  return row ? row.lead_id : null;
}

// Stores one incoming message in Deeksha's Inbox. Returns { status: 'stored' | 'duplicate', folder, cls, leadId }.
export async function recordInbound(m) {
  const sentAt = Date.parse(m.date);
  const at = Number.isNaN(sentAt) ? Date.now() : sentAt;
  const messageId = String(m.messageId || '').trim().slice(0, 250) || `in-${at}-${addressOf(m.from)}-${String(m.subject ?? '').length}`;
  if ((await select('dk_email_messages', 'id', [{ col: 'message_id', op: 'eq', value: messageId }], undefined, 1)).length) return { status: 'duplicate' };
  const { folder, cls, reason } = classifyInbound(m);
  const smtp = parseSmtp(await getSetting(KEY_SMTP));
  const leadId = await leadOfInbound(m, folder, String(smtp.user || '').toLowerCase());
  const threadKind = leadId ? ((await select('dk_email_messages', 'thread_id', [{ col: 'thread_id', op: 'eq', value: `sales-${leadId}` }], undefined, 1)).length ? 'sales' : 'auto') : '';
  const lead = leadId ? (await select('ats', 'id,Full Name', [{ col: 'id', op: 'eq', value: leadId }], undefined, 1))[0] : null;
  const from = addressOf(m.from);
  try {
    await run({ op: 'insert', table: 'dk_email_messages', values: [{ thread_id: leadId ? `${threadKind}-${leadId}` : messageId.slice(0, 150), direction: 'inbound', folder, sender_email: from || String(m.from ?? '').slice(0, 250) || 'unknown', sender_name: String(m.fromName ?? '').slice(0, 250) || null, recipient_email: addressOf(m.to) || smtp.user, subject: String(m.subject || '(no subject)').slice(0, 480), body_html: m.html ? String(m.html).slice(0, 200_000) : null, body_text: String(m.text ?? '').slice(0, 200_000), lead_class: cls, lead_reason: reason, contact_name: lead?.['Full Name'] || null, is_read: false, message_id: messageId, in_reply_to: String(m.inReplyTo ?? '').slice(0, 250) || null, date: istIso(at) }], returning: false });
  } catch (e) {
    // Two copies of the same mail can arrive together; the database says "Key (message_id)=(...) already exists" for the second one.
    if (/duplicate|unique|already exists/i.test(e?.message || '')) return { status: 'duplicate' };
    throw e;
  }
  if (folder === 'bounced' && leadId) await finish(leadId, { error: 'Bounced' });
  return { status: 'stored', folder, cls, leadId };
}

// ---- The pages of Deeksha's dashboard: the people emailed, the drafts, the settings ---------------------------------------------------------
// Every lead in the queue with its name, what happened and whether they wrote back (the latest message of its thread).
export async function contacts({ status = 'all', q = '', limit = 300 }) {
  const rows = await select('auto_emails', 'lead_id,email,status,is_new,queued_at,at,template_id,subject,position,reference,error', [], [{ col: 'lead_id', ascending: false }], 5000);
  const counts = { all: rows.length, sent: 0, queued: 0, failed: 0, skipped: 0 };
  for (const r of rows) if (r.status in counts) counts[r.status] += 1; else if (r.status === 'sending') counts.queued += 1;
  const wanted = rows.filter(r => status === 'all' || r.status === status || (status === 'queued' && r.status === 'sending'));
  const names = {};
  for (let i = 0; i < wanted.length; i += 1000) for (const r of await select('ats', 'id,Full Name', [{ col: 'id', op: 'in', value: wanted.slice(i, i + 1000).map(x => x.lead_id) }], undefined, 1000)) names[r.id] = r['Full Name'] || '';
  const replies = {};
  for (const m of await select('dk_email_messages', 'thread_id,folder,lead_class,date', [{ col: 'direction', op: 'eq', value: 'inbound' }, { col: 'thread_id', op: 'like', value: 'auto-%' }], [{ col: 'date', ascending: false }], 5000)) {
    const id = Number(String(m.thread_id).slice(5));
    if (!(id in replies)) replies[id] = { cls: m.lead_class, folder: m.folder, at: m.date };
  }
  const needle = String(q).trim().toLowerCase();
  const list = wanted.map(r => ({ ...r, name: names[r.lead_id] || '', reply: replies[r.lead_id] || null }))
    .filter(r => !needle || `${r.name} ${r.email} ${r.position || ''} ${r.reference || ''}`.toLowerCase().includes(needle))
    .sort((a, b) => String(b.at || b.queued_at).localeCompare(String(a.at || a.queued_at)));
  return { counts, total: list.length, rows: list.slice(0, limit) };
}

// The drafts (the sales team's email templates, by Position) and saving them. One list for the sales dashboard and this one.
export const readTemplates = async () => ({ templates: await getTemplates() });
export async function saveTemplates(list) {
  let clean;
  try { clean = cleanTemplates(list); } catch (e) { throw new HttpError(400, e.message); }
  await run({ op: 'upsert', table: 'app_settings', values: [{ key: KEY_TEMPLATES, value: JSON.stringify(clean), description: 'Sales team and Deeksha emails: the drafts by Position' }], onConflict: 'key', returning: false });
  return { templates: clean };
}

// Backlog per day and sending hours (the on/off switch is setOn).
export async function saveSettings({ perDay, from, to }) {
  const text = await getSetting(KEY);
  if (!text) throw new HttpError(503, 'The automatic emails are not set up yet');
  const cfg = { ...parseConfig(text), ...(perDay !== undefined ? { perDay } : {}), ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}) };
  if (minutesOf(cfg.from) >= minutesOf(cfg.to)) throw new HttpError(400, 'The sending hours must end after they start');
  await run({ op: 'upsert', table: 'app_settings', values: [{ key: KEY, value: JSON.stringify(cfg), description: 'Deeksha first-contact emails: on, per day, sending hours, next send time' }], onConflict: 'key', returning: false });
  return { perDay: cfg.perDay, from: cfg.from, to: cfg.to };
}

// ---- Settings, retry and the numbers for the screens ---------------------------------------------------------------------------------------
export async function setOn(on) {
  const text = await getSetting(KEY);
  if (!text) throw new HttpError(503, 'The automatic emails are not set up yet');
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
  const smtp = parseSmtp(await getSetting(KEY_SMTP));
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
  const dayRange = [{ col: 'date', op: 'gte', value: `${from}T00:00:00+05:30` }, { col: 'date', op: 'lt', value: `${addDays(to, 1)}T00:00:00+05:30` }];
  const inbound = await select('dk_email_messages', 'id,thread_id,folder,lead_class,sender_email,subject,body_text,date', [{ col: 'direction', op: 'eq', value: 'inbound' }, { col: 'thread_id', op: 'like', value: 'auto-%' }, ...dayRange], [{ col: 'date', ascending: false }], 5000);
  const replies = inbound.filter(r => r.folder === 'inbox');
  const inboundAll = await count('dk_email_messages', [{ col: 'direction', op: 'eq', value: 'inbound' }, ...dayRange]);
  const days = new Map();
  for (const r of rows) { const d = istDayOf(Date.parse(r.at)); const x = days.get(d) || { day: d, sent: 0, failed: 0 }; x[r.status] += 1; days.set(d, x); }
  const recent = rows.slice(0, 200);
  const leadOfThread = (r) => Number(String(r.thread_id).slice(5));
  const latestReplies = inbound.slice(0, 100);
  const ids = [...new Set([...recent.map(r => r.lead_id), ...latestReplies.map(leadOfThread)])];
  const names = {};
  for (let i = 0; i < ids.length; i += 200) for (const r of await select('ats', 'id,Full Name', [{ col: 'id', op: 'in', value: ids.slice(i, i + 200) }], undefined, 200)) names[r.id] = r['Full Name'] || '';
  return {
    today, from, to,
    config: { on: Boolean(text) && cfg.on, setUp: Boolean(text), perDay: cfg.perDay, from: cfg.from, to: cfg.to, nextAt: cfg.nextAt, sender: { user: smtp.user, fromName: smtp.fromName } },
    totals: { sentAll, sentToday, queuedNew, queuedBacklog, failed, skipped, sentInRange: sent.length, failedInRange: rows.length - sent.length },
    daily: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byTemplate: tally(sent, r => r.template_id), byPosition: tally(sent, r => String(r.position || '').trim()), byReference: tally(sent, r => String(r.reference || '').trim()),
    recent: recent.map(r => ({ ...r, name: names[r.lead_id] || '' })),
    replies: {
      people: new Set(replies.map(r => r.thread_id)).size, messages: replies.length, bounced: inbound.filter(r => r.folder === 'bounced').length, automatic: inbound.filter(r => r.folder === 'auto_reply').length, otherInbound: inboundAll - inbound.length,
      byClass: tally(replies, r => r.lead_class),
      latest: latestReplies.map(r => ({ id: r.id, at: r.date, lead_id: leadOfThread(r), name: names[leadOfThread(r)] || '', from: r.sender_email, subject: r.subject, folder: r.folder, cls: r.lead_class, snippet: ownWords(r.body_text).replace(/\s+/g, ' ').trim().slice(0, 200) }))
    }
  };
}

// Today and all-time, per Position (Deeksha sends one first email per lead, no follow-ups). "To send today" follows tick(): every new lead in the
// queue goes today at any hour; the backlog goes newest first inside the sending hours, up to perDay a day (sent and failed both count).
const AVERAGE_GAP_SECONDS = 90; // tick() waits 60 to 120 s between emails
export async function today(now = Date.now()) {
  const cfg = parseConfig(await getSetting(KEY));
  const day = istDayOf(now);
  const start = `${day}T00:00:00+05:30`;
  const on = cfg.on && Boolean(await getSetting(KEY));
  const [doneToday, queuedNew, backlogDone, everSent, bouncedRows, replyRows, queuedAll] = await Promise.all([
    select('auto_emails', 'lead_id,status,position', [{ col: 'status', op: 'in', value: ['sent', 'failed'] }, { col: 'at', op: 'gte', value: start }], undefined, 5000),
    select('auto_emails', 'lead_id', [{ col: 'status', op: 'in', value: ['queued', 'sending'] }, { col: 'is_new', op: 'eq', value: true }], undefined, 5000),
    count('auto_emails', [{ col: 'is_new', op: 'eq', value: false }, { col: 'status', op: 'in', value: ['sent', 'failed'] }, { col: 'at', op: 'gte', value: start }]),
    select('auto_emails', 'lead_id,position', [{ col: 'status', op: 'eq', value: 'sent' }], undefined, 20000),
    select('dk_email_messages', 'thread_id,date', [{ col: 'direction', op: 'eq', value: 'inbound' }, { col: 'folder', op: 'eq', value: 'bounced' }, { col: 'thread_id', op: 'like', value: 'auto-%' }], undefined, 20000),
    select('dk_email_messages', 'thread_id', [{ col: 'direction', op: 'eq', value: 'inbound' }, { col: 'folder', op: 'eq', value: 'inbox' }, { col: 'thread_id', op: 'like', value: 'auto-%' }], undefined, 20000),
    count('auto_emails', [{ col: 'status', op: 'in', value: ['queued', 'sending'] }])
  ]);
  const minute = (() => { const d = new Date(now + 19_800_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); })();
  const backlogLeft = on && minute < minutesOf(cfg.to) ? Math.max(0, cfg.perDay - backlogDone) : 0;
  const backlogToday = backlogLeft ? await select('auto_emails', 'lead_id', [{ col: 'status', op: 'eq', value: 'queued' }, { col: 'is_new', op: 'eq', value: false }], [{ col: 'lead_id', ascending: false }], backlogLeft) : [];
  const pendingIds = on ? [...queuedNew, ...backlogToday].map(r => r.lead_id) : [];
  const positionOf = new Map();
  for (let i = 0; i < pendingIds.length; i += 200) {
    for (const r of await select('ats', 'id,Position', [{ col: 'id', op: 'in', value: pendingIds.slice(i, i + 200) }], undefined, 200)) positionOf.set(r.id, String(r.Position || '').trim());
  }
  const rows = new Map();
  const add = (position, field) => {
    const key = String(position || '').trim() || 'No position';
    if (!rows.has(key)) rows.set(key, { position: key, sent: 0, pending: 0, failed: 0, sentAll: 0, replied: 0, bounced: 0 });
    rows.get(key)[field] += 1;
  };
  const sentPosition = new Map(everSent.map(r => [String(r.lead_id), r.position]));
  for (const r of doneToday) add(r.position, r.status === 'sent' ? 'sent' : 'failed');
  for (const id of pendingIds) add(positionOf.get(id), 'pending');
  for (const r of everSent) add(r.position, 'sentAll');
  const leadOf = (r) => String(r.thread_id).slice(5);
  for (const lead of new Set(replyRows.map(leadOf))) if (sentPosition.has(lead)) add(sentPosition.get(lead), 'replied');
  for (const lead of new Set(bouncedRows.map(leadOf))) if (sentPosition.has(lead)) add(sentPosition.get(lead), 'bounced');
  for (const r of bouncedRows) if (istDayOf(Date.parse(r.date)) === day && sentPosition.has(leadOf(r))) add(sentPosition.get(leadOf(r)), 'failed');
  const list = [...rows.values()].map(r => ({ ...r, toSend: r.sent + r.failed + r.pending })).sort((a, b) => b.toSend - a.toSend || b.sentAll - a.sentAll || a.position.localeCompare(b.position));
  // New leads go at once; the backlog only inside the hours, about one every 90 seconds.
  const pending = pendingIds.length;
  const end = Date.parse(`${day}T${cfg.to}:00+05:30`);
  const from = Math.max(now, Date.parse(`${day}T${cfg.from}:00+05:30`));
  const finish = !pending ? { done: true } : { at: new Date(Math.min(from + pending * AVERAGE_GAP_SECONDS * 1000, Math.max(end, now))).toISOString(), left: Math.max(0, pending - Math.max(0, Math.floor((end - from) / (AVERAGE_GAP_SECONDS * 1000)))) };
  if (finish.left) finish.reason = 'hours_end';
  return { today: day, on, perDay: cfg.perDay, from: cfg.from, to: cfg.to, rows: list, stillToCome: queuedAll, finish };
}
