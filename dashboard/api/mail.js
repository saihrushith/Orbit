import { timingSafeEqual } from 'node:crypto';
import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { contacts, readTemplates, recordInbound, retryFailed, saveSettings, saveTemplates, setOn, stats, tick, today as autoToday } from './_lib/autoMail.js';
import { callData } from './_lib/orbitData.js';
import { addReminder as webinarNew, overview as webinarOverview, queueAll as webinarQueue, removeEmail as webinarRemove, retryFailed as webinarRetry, saveConfig as webinarSave, sendOne as webinarSendOne, sendTest as webinarTest, sentEmail as webinarMail, setPaused as webinarPause } from './_lib/webinar.js';
import { addDays, todayInIst } from '../src/lib/leadAnalytics.js';
import { canUseMail, hasPortal } from '../src/lib/portalAccess.js';
import { istIso } from '../src/lib/taskRules.js';
import { MAX_EMAILS, STATUS_LABELS, STEPS, effectiveCap, isEmail, parseContacts, parseGaps, unknownFields } from '../src/lib/mailRules.js';

// The email automation of one mailbox (Deeksha's): contacts, drafts, replies and settings. The sending itself is the n8n workflow
// "Email automation - Deeksha"; both read and write the mail_* tables (vps-db/data-api/mail-deeksha.sql). Rules: src/lib/mailRules.js.
//   overview   today's sending against the cap, the last 14 days, how the contacts stand, the replies
//   contacts   the list (filter by status, search)        addContacts   paste new contacts        setContact   change one contact
//   templates  the five drafts                            saveTemplate  save one draft
//   inbox      the latest replies and emails sent         settings      cap, warm-up, send time, gaps, pause
// The first-contact emails to the Migration leads (api/_lib/autoMail.js):
//   autoTick   one step of the automation, called every minute by the n8n workflow with the shared key (no login)
//   autoInbound  one incoming message of Deeksha's mailbox, posted by the n8n inbox workflow with the shared key (no login)
//   autoStats  status, queue and the emails sent in the picked days      autoOn  switch it on or off      autoRetry  queue the failed ones again
// The webinar emails (api/_lib/webinar.js): webinar (registrations, numbers, log, the emails), webinarSave, webinarNew (a reminder), webinarRemove,
//   webinarTest (one test email), webinarSend (queue one email for every In Australia = Yes registration that has not had it), webinarPause, webinarRetry,
//   webinarMail (one sent email, exactly as it went out); webinarSendOne is the n8n sender loop (shared key).
//   autoContacts  the leads that were or will be emailed      autoTemplates / autoSaveTemplates  the drafts by Position      autoSettings  per day and sending hours
export const config = { maxDuration: 30 };

const hasKey = (req) => {
  const expected = Buffer.from((process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim());
  const given = Buffer.from(String(req.headers['x-orbit-key'] || '').trim());
  return expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);
};
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00+05:30`));
const PAGE = 5000;
const MAX_ADD = 2000;
const CLASSES = ['hot', 'warm', 'cold', 'auto', 'unsubscribe', 'bounce'];
const isStep = (n) => Number.isInteger(n) && n >= 0 && n < MAX_EMAILS;

export function validateMailRequest(body) {
  const { action } = body || {};
  switch (action) {
    case 'webinarRetry':
    case 'webinarSendOne':
      return { action };
    case 'webinar':
    case 'webinarSend':
    case 'webinarRemove': {
      const key = typeof body.key === 'string' ? body.key.trim() : '';
      if (key && !/^[a-z0-9-]{3,60}$/.test(key)) throw new HttpError(400, 'Unknown email');
      if (!key && action !== 'webinar') throw new HttpError(400, 'Pick an email');
      return { action, key };
    }
    case 'webinarNew':
      return { action, from: typeof body.from === 'string' ? body.from.trim().slice(0, 60) : '' };
    case 'webinarMail':
      if (!Number.isInteger(body.id) || body.id < 1) throw new HttpError(400, 'Unknown email');
      return { action, id: body.id };
    case 'webinarSave':
      if (!body.config || typeof body.config !== 'object' || Array.isArray(body.config) || JSON.stringify(body.config).length > 60_000) throw new HttpError(400, 'Invalid email');
      return { action, config: body.config };
    case 'webinarTest':
      if (typeof body.to !== 'string' || body.to.length > 254) throw new HttpError(400, 'Enter an email address');
      if (typeof body.key !== 'string' || !/^[a-z0-9-]{3,60}$/.test(body.key)) throw new HttpError(400, 'Pick an email');
      return { action, to: body.to.trim(), key: body.key };
    case 'webinarPause':
      if (typeof body.paused !== 'boolean') throw new HttpError(400, 'Invalid setting');
      return { action, paused: body.paused };
    case 'overview':
    case 'templates':
    case 'autoTick':
    case 'autoRetry':
    case 'autoToday':
      return { action };
    case 'autoInbound': {
      const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
      return { action, from: text(body.from, 500), fromName: text(body.fromName, 300), to: text(body.to, 500), subject: text(body.subject, 1000), text: text(body.text, 200_000), html: text(body.html, 200_000), messageId: text(body.messageId, 500), inReplyTo: text(body.inReplyTo, 500), references: text(body.references, 4000), date: text(body.date, 100), autoSubmitted: text(body.autoSubmitted, 100) };
    }
    case 'autoStats':
      if (!isDay(body.from) || !isDay(body.to) || body.to < body.from) throw new HttpError(400, 'Invalid dates');
      return { action, from: body.from, to: body.to };
    case 'autoContacts': {
      const status = body.status === undefined ? 'all' : body.status;
      if (!['all', 'sent', 'queued', 'failed', 'skipped'].includes(status)) throw new HttpError(400, 'Unknown status');
      return { action, status, q: typeof body.q === 'string' ? body.q.trim().slice(0, 100) : '', limit: Math.min(Math.max(Number(body.limit) || 300, 1), 1000) };
    }
    case 'autoTemplates':
      return { action };
    case 'autoSaveTemplates':
      if (!Array.isArray(body.templates)) throw new HttpError(400, 'Invalid drafts');
      return { action, templates: body.templates };
    case 'autoSettings': {
      const out = { action };
      if (body.perDay !== undefined) { if (!Number.isInteger(body.perDay) || body.perDay < 1 || body.perDay > 1000) throw new HttpError(400, 'Emails a day must be between 1 and 1000'); out.perDay = body.perDay; }
      for (const k of ['from', 'to']) if (body[k] !== undefined) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body[k]))) throw new HttpError(400, 'Sending hours must look like 09:00'); out[k] = body[k]; }
      if (Object.keys(out).length === 1) throw new HttpError(400, 'Nothing to save');
      return out;
    }
    case 'autoOn':
      if (typeof body.on !== 'boolean') throw new HttpError(400, 'Invalid setting');
      return { action, on: body.on };
    case 'contacts':
      if (body.status !== undefined && body.status !== 'all' && !STATUS_LABELS[body.status]) throw new HttpError(400, 'Unknown status');
      return { action, status: body.status || 'all', q: typeof body.q === 'string' ? body.q.trim().toLowerCase().slice(0, 100) : '', limit: Math.min(Math.max(Number(body.limit) || 200, 1), 1000), offset: Math.max(Number(body.offset) || 0, 0) };
    case 'addContacts': {
      if (typeof body.text !== 'string' || !body.text.trim()) throw new HttpError(400, 'Paste at least one contact');
      if (body.text.length > 400_000) throw new HttpError(413, 'Too much at once. Paste fewer contacts');
      return { action, text: body.text };
    }
    case 'setContact': {
      if (!Number.isInteger(body.id) || body.id < 1) throw new HttpError(400, 'Invalid contact');
      if (body.status !== undefined && !STATUS_LABELS[body.status]) throw new HttpError(400, 'Unknown status');
      if (body.reply_class !== undefined && body.reply_class !== null && !CLASSES.includes(body.reply_class)) throw new HttpError(400, 'Unknown reply type');
      if (body.notes !== undefined && (typeof body.notes !== 'string' || body.notes.length > 2000)) throw new HttpError(400, 'Notes can be up to 2000 characters');
      return { action, id: body.id, status: body.status, reply_class: body.reply_class, notes: body.notes };
    }
    case 'saveTemplate': {
      if (!isStep(body.step)) throw new HttpError(400, 'Unknown email');
      const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const text = typeof body.body === 'string' ? body.body : '';
      if (subject.length > 300 || text.length > 50_000) throw new HttpError(400, 'The draft is too long');
      const unknown = unknownFields(`${subject}\n${text}`);
      if (unknown.length) throw new HttpError(400, `Unknown merge field: {{${unknown[0]}}}. Use first_name, name, company or role`);
      if (body.active && (!subject || !text.trim())) throw new HttpError(400, 'Write the subject and the email before switching it on');
      return { action, step: body.step, subject, body: text, active: Boolean(body.active) };
    }
    case 'inbox':
      return { action, limit: Math.min(Math.max(Number(body.limit) || 100, 1), 300) };
    case 'settings': {
      const out = { action };
      const num = (key, min, max) => {
        if (body[key] === undefined) return;
        if (!Number.isInteger(body[key]) || body[key] < min || body[key] > max) throw new HttpError(400, `${key.replace('_', ' ')} must be between ${min} and ${max}`);
        out[key] = body[key];
      };
      num('daily_cap', 1, 500); num('ramp_start', 1, 500); num('ramp_step', 0, 100);
      if (body.send_time !== undefined) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.send_time))) throw new HttpError(400, 'Send time must look like 05:30'); out.send_time = body.send_time; }
      if (body.gaps !== undefined) { const g = String(body.gaps).split(/[,\s]+/).map(Number); if (g.length !== 4 || g.some(n => !Number.isInteger(n) || n < 1 || n > 30)) throw new HttpError(400, 'Gaps are four numbers of days, like 3,3,4,7'); out.gaps = g.join(','); }
      if (body.paused !== undefined) { if (typeof body.paused !== 'boolean') throw new HttpError(400, 'Invalid setting'); out.paused = body.paused; }
      if (body.from_email !== undefined) { const v = String(body.from_email).trim(); if (v && !isEmail(v)) throw new HttpError(400, 'Enter a valid sender email'); out.from_email = v.toLowerCase(); }
      if (body.from_name !== undefined) { if (typeof body.from_name !== 'string' || body.from_name.length > 100) throw new HttpError(400, 'Invalid name'); out.from_name = body.from_name.trim(); }
      if (Object.keys(out).length === 1) throw new HttpError(400, 'Nothing to save');
      return out;
    }
    default:
      throw new HttpError(400, 'Unknown action');
  }
}

const SHEET_URL = 'https://docs.google.com/spreadsheets/d/1-Yg47IO2YTq34XwuZ1SfGH4hnc6xuI5WKFuRuDykBCE/edit';
const run = (request) => callData({ op: 'query', request }).then(d => d?.rows || []);
const select = (table, columns, filters, order, limit = PAGE, offset = 0) => run({ op: 'select', table, columns, filters, order, limit, offset });
const count = (table, filters) => callData({ op: 'query', request: { op: 'select', table, columns: 'account_id', filters, limit: 1, count: true } }).then(d => Number(d?.count || 0));
const accountOf = async () => (await select('mail_accounts', undefined, [{ col: 'name', op: 'eq', value: 'Deeksha' }], undefined, 1))[0] || null;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    if (req.body?.action === 'autoTick') {
      if (!hasKey(req)) throw new HttpError(401, 'Not allowed');
      return res.status(200).json({ success: true, ...(await tick()) });
    }
    if (req.body?.action === 'webinarSendOne') {
      if (!hasKey(req)) throw new HttpError(401, 'Not allowed');
      return res.status(200).json({ success: true, ...(await webinarSendOne()) });
    }
    if (req.body?.action === 'autoInbound') {
      if (!hasKey(req)) throw new HttpError(401, 'Not allowed');
      return res.status(200).json({ success: true, ...(await recordInbound(validateMailRequest(req.body))) });
    }
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, undefined, { allowCustom: true });
    rateLimit(`mail:${member.id}`, 180, 60_000);
    // The Analytics portal shows the numbers of the automatic emails, without the switches.
    const reportOnly = ['autoStats', 'autoToday'].includes(req.body?.action) && hasPortal(member, 'analytics');
    if (!canUseMail(member) && !reportOnly) throw new HttpError(403, 'The email automation is for Deeksha and admins');
    const request = validateMailRequest(req.body);
    if (request.action === 'webinar') return res.status(200).json({ success: true, ...(await webinarOverview(request.key)) });
    if (request.action === 'webinarNew') return res.status(200).json({ success: true, ...(await webinarNew(request.from)) });
    if (request.action === 'webinarRemove') return res.status(200).json({ success: true, ...(await webinarRemove(request.key)) });
    if (request.action === 'webinarMail') return res.status(200).json({ success: true, ...(await webinarMail(request.id)) });
    if (request.action === 'webinarSave') return res.status(200).json({ success: true, ...(await webinarSave(request.config)) });
    if (request.action === 'webinarTest') return res.status(200).json({ success: true, ...(await webinarTest(request.to, request.key)) });
    if (request.action === 'webinarSend') return res.status(200).json({ success: true, ...(await webinarQueue(request.key)) });
    if (request.action === 'webinarPause') return res.status(200).json({ success: true, ...(await webinarPause(request.paused)) });
    if (request.action === 'webinarRetry') return res.status(200).json({ success: true, ...(await webinarRetry()) });
    if (request.action === 'autoToday') return res.status(200).json({ success: true, ...(await autoToday()) });
    if (request.action === 'autoStats') return res.status(200).json({ success: true, ...(await stats(request)) });
    if (request.action === 'autoOn') return res.status(200).json({ success: true, ...(await setOn(request.on)) });
    if (request.action === 'autoRetry') return res.status(200).json({ success: true, ...(await retryFailed()) });
    if (request.action === 'autoContacts') return res.status(200).json({ success: true, ...(await contacts(request)) });
    if (request.action === 'autoTemplates') return res.status(200).json({ success: true, ...(await readTemplates()) });
    if (request.action === 'autoSaveTemplates') return res.status(200).json({ success: true, ...(await saveTemplates(request.templates)) });
    if (request.action === 'autoSettings') return res.status(200).json({ success: true, ...(await saveSettings(request)) });
    const account = await accountOf();
    if (!account) throw new HttpError(503, 'The mailbox is not set up yet');
    const id = account.id;
    const today = todayInIst();
    const mine = { col: 'account_id', op: 'eq', value: id };

    if (request.action === 'overview') {
      const statuses = Object.keys(STATUS_LABELS);
      const since = addDays(today, -13);
      const [counts, daily, sendingDays, templates, replies] = await Promise.all([
        Promise.all(statuses.map(s => count('mail_contacts', [mine, { col: 'status', op: 'eq', value: s }]))),
        select('mail_daily', 'day,sent,replies,bounces', [mine, { col: 'day', op: 'gte', value: since }], [{ col: 'day', ascending: true }], 60),
        count('mail_daily', [mine, { col: 'sent', op: 'gt', value: 0 }]),
        select('mail_templates', 'step,subject,body,active', [mine], [{ col: 'step', ascending: true }], 10),
        select('mail_messages', 'id,contact_id,class,at,subject', [mine, { col: 'direction', op: 'eq', value: 'in' }, { col: 'at', op: 'gte', value: `${addDays(today, -29)}T00:00:00+05:30` }], [{ col: 'at', ascending: false }], PAGE)
      ]);
      const byClass = {};
      for (const m of replies) byClass[m.class || 'warm'] = (byClass[m.class || 'warm'] || 0) + 1;
      const hot = replies.filter(m => m.class === 'hot').slice(0, 8);
      const contactIds = [...new Set(hot.map(m => m.contact_id).filter(Boolean))];
      const hotContacts = contactIds.length ? await select('mail_contacts', 'id,email,name,company', [{ col: 'id', op: 'in', value: contactIds }], undefined, 100) : [];
      const byId = Object.fromEntries(hotContacts.map(c => [c.id, c]));
      const sentToday = daily.find(d => d.day === today)?.sent || 0;
      const ready = templates.filter(t => t.active && t.subject && t.body).map(t => t.step);
      return res.status(200).json({
        success: true, today, sheetUrl: SHEET_URL, account: { ...account }, counts: Object.fromEntries(statuses.map((s, i) => [s, counts[i]])), daily,
        sentToday, cap: effectiveCap(account, sendingDays), sendingDays, ready, replyClasses: byClass, replies30: replies.length,
        hot: hot.map(m => ({ at: m.at, subject: m.subject, contact: byId[m.contact_id] || null }))
      });
    }

    if (request.action === 'contacts') {
      const filters = [mine];
      if (request.status !== 'all') filters.push({ col: 'status', op: 'eq', value: request.status });
      let rows = await select('mail_contacts', 'id,email,name,company,role,status,step,last_sent_at,next_due,reply_class,reply_at,notes,created_at', filters, [{ col: 'id', ascending: false }]);
      if (request.q) rows = rows.filter(r => `${r.email} ${r.name || ''} ${r.company || ''} ${r.role || ''}`.toLowerCase().includes(request.q));
      return res.status(200).json({ success: true, total: rows.length, rows: rows.slice(request.offset, request.offset + request.limit) });
    }

    if (request.action === 'addContacts') {
      const { rows, invalid } = parseContacts(request.text);
      if (rows.length > MAX_ADD) throw new HttpError(400, `Add at most ${MAX_ADD} contacts at a time`);
      let added = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const made = await run({ op: 'upsert', table: 'mail_contacts', values: rows.slice(i, i + 500).map(r => ({ ...r, account_id: id, status: 'queued', step: 0 })), onConflict: 'account_id,email', ignoreDuplicates: true, columns: 'id' });
        added += made.length;
      }
      // The same people go into the mailbox copy (the Google Sheet and the Outlook-style screen read it).
      const emails = rows.map(r => r.email);
      for (let i = 0; i < emails.length; i += 500) {
        const slice = emails.slice(i, i + 500);
        const there = new Set((await select('dk_email_contacts', 'Email', [{ col: 'Email', op: 'in', value: slice }], undefined, 1000)).map(r => String(r.Email || '').toLowerCase()));
        const [y, m, d] = todayInIst().split('-'); const date = `${Number(m)}/${Number(d)}/${y}`; // the sheet's own date style
        const fresh = rows.slice(i, i + 500).filter(r => !there.has(r.email)).map(r => ({ Date: date, 'Full name ': r.name || '', 'First Name': (r.name || '').split(' ')[0] || '', 'Last Name': (r.name || '').split(' ').slice(1).join(' '), Email: r.email, 'Company Name': r.company || '', Designation: r.role || '', Status: 'Not Responded' }));
        if (fresh.length) await run({ op: 'insert', table: 'dk_email_contacts', values: fresh, columns: 'id' });
      }
      return res.status(200).json({ success: true, added, alreadyThere: rows.length - added, invalid });
    }

    if (request.action === 'setContact') {
      const values = {};
      for (const k of ['status', 'reply_class', 'notes']) if (request[k] !== undefined) values[k] = request[k];
      if (request.status === 'queued') Object.assign(values, { step: 0, next_due: null, last_sent_at: null }); // start the sequence again
      if (!Object.keys(values).length) throw new HttpError(400, 'Nothing to save');
      const done = await run({ op: 'update', table: 'mail_contacts', values, filters: [{ col: 'id', op: 'eq', value: request.id }, mine] });
      if (!done.length) throw new HttpError(404, 'This contact does not exist');
      return res.status(200).json({ success: true, contact: done[0] });
    }

    if (request.action === 'templates') {
      const rows = await select('mail_templates', 'step,subject,body,active,updated_at', [mine], [{ col: 'step', ascending: true }], 10);
      const byStep = Object.fromEntries(rows.map(r => [r.step, r]));
      return res.status(200).json({ success: true, templates: STEPS.map(s => ({ step: s.step, label: s.label, subject: '', body: '', active: false, updated_at: null, ...(byStep[s.step] || {}) })) });
    }

    if (request.action === 'saveTemplate') {
      const saved = await run({ op: 'upsert', table: 'mail_templates', values: [{ account_id: id, step: request.step, subject: request.subject, body: request.body, active: request.active, updated_at: istIso() }], onConflict: 'account_id,step' });
      return res.status(200).json({ success: true, template: saved[0] });
    }

    if (request.action === 'inbox') {
      const messages = await select('mail_messages', 'id,contact_id,direction,step,subject,body,at,class', [mine], [{ col: 'at', ascending: false }], request.limit);
      const ids = [...new Set(messages.map(m => m.contact_id).filter(Boolean))];
      const contacts = ids.length ? await select('mail_contacts', 'id,email,name,company,status', [{ col: 'id', op: 'in', value: ids }], undefined, 1000) : [];
      const byId = Object.fromEntries(contacts.map(c => [c.id, c]));
      return res.status(200).json({ success: true, messages: messages.map(m => ({ ...m, body: String(m.body || '').slice(0, 5000), contact: byId[m.contact_id] || null })) });
    }

    // settings
    const { action, ...values } = request;
    if (values.paused === false) {
      const main = await select('mail_templates', 'active,subject,body', [mine, { col: 'step', op: 'eq', value: 0 }], undefined, 1);
      if (!main[0]?.active || !main[0].subject || !main[0].body) throw new HttpError(400, 'Write and switch on the main email before sending is switched on');
    }
    const done = await run({ op: 'update', table: 'mail_accounts', values, filters: [{ col: 'id', op: 'eq', value: id }] });
    return res.status(200).json({ success: true, account: done[0], gaps: parseGaps(done[0].gaps) });
  } catch (err) {
    return sendError(res, err);
  }
}
