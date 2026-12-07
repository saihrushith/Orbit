import { ASSIGNMENT_TABS } from '../src/lib/taskQueues.js';
import { fetchAts } from './_lib/atsTransport.js';
import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';
import { addDays, daysBetween, istDayOf, todayInIst } from '../src/lib/leadAnalytics.js';
import { trackingVisits } from '../src/lib/tracking.js';
import { phoneCountry } from '../src/lib/localTime.js';
import { DEFAULT_TEMPLATES, cleanTemplates, leadEmail, pickTemplate, renderEmail } from '../src/lib/salesEmail.js';
import { DEFAULT_SMTP, encryptSecret, parseSmtp, publicSmtp, sendSalesMail } from './_lib/salesMail.js';
import { restrictedScope } from '../src/lib/portalAccess.js';
import { scopeOfReference } from '../src/lib/atsScope.js';
import { scheduledFollowup } from '../src/lib/taskQueues.js';
import { parseLeadDate } from '../src/lib/leadAnalytics.js';
import { LEAD_STATUS_COLUMN, LEAD_STATUSES } from '../src/lib/leadStage.js';
import { distributeMigrationBacklog, hasSalesCronSecret } from './_lib/migration-backlog.js';
import { listMarketingReview, marketingLead, marketingProfile, readLeadHistory, recordMarketingReview } from './_lib/marketing-review.js';
import { PEOPLE, DEFAULT_DRIP_PER_DAY, istIso, salesDayOf, salesDayStart, assignNewLead, holdSalesArrival, assignExistingLead, isSalesTeamReference, assignValues, keepsPositiveOpen, withoutPriority, stepColumn, LEAVE_COVER, onLeave, leaveMark, commentTextFor, decodeCall, decide, firstDueDay, nextWorkingDay, personOfMember, summarizeTasks } from '../src/lib/taskRules.js';

// The sales tasks (Tasks tab): who works which lead, the followups, the tracker and the admin numbers. Rules: src/lib/taskRules.js.
// The Latest Comments themselves stay in the ATS table: a save goes through the same ATS service as every other cell edit, so the sheet,
// the edit log and the comment history (ats_lead_events) all see it, and every screen shows the same comment.
//   load      the person's tasks and queue activity (admins pick a person); also adopts new leads
//   open      the person opened a lead (tracker) -> the comment history of the lead
//   save      a comment: Dead lead / Followup - Not Responding / Positive / Converted / Other (+ date)
//   assign    hand the lead to Vivek, Deeksha or Harry
//   customers the leads that were converted into customers (Converted comment): who, when, the note, and how many leads each person has
//   holiday   admin: add or remove a day off (Sunday is always off)
//   settings  admin: how many older leads are fed in per person per working day
//   summary   admin: numbers per person for a period
//   personLeads  the new leads that came in a period for one person (or everyone, for the admin): when each came, first and latest comment, how many comments
//   leadComments admin: every comment saved on one lead (who, when, what)
//   number    the person previews or copies a lead's phone number (the number is only sent on a preview or a copy; both are tracked)
//   tracking  admin: one row per visit to a lead: opened, number previewed, number copied, comment saved
//   rows      the person's own leads with every ATS column (the Leads page); admins also get when each was opened, previewed, copied and saved
//   edit      change one cell of one of the person's leads (written through the ATS service, so the ATS dashboard and sheet follow)
//   emailInfo / emailSend   the first-contact email of a lead (template by Position and Reference, one click, once per lead and address)
//   emails    the emails sent (a person sees their own; an admin picks)
//   emailSettings  admin: the mailbox (password write-only) and the email templates
const KEY_LAST_EVENT = 'tasks_last_event_id';
const KEY_ARRIVAL_HOLD_DAY = 'sales_arrival_hold_day';
const KEY_DRIP = 'tasks_drip_per_day';
const KEY_NURSES = 'tasks_nurses_visible';
const KEY_LEAVES = 'sales_leaves'; // JSON list of { id, person, from, to, by }
const KEY_SMTP = 'sales_email_smtp';
const KEY_TEMPLATES = 'sales_email_templates';
const PAGE = 5000;
const CHUNK = 500;
const MAX_DRIP = 100;
const MAX_RANGE_DAYS = 93;
export const config = { maxDuration: 60 };

const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && istDayOf(Date.parse(`${v}T12:00:00+05:30`)) === v;
const MAX_LEAVE_DAYS = 120;
const MAX_BULK = 2000; // leads moved to another person in one go
const isId = (v) => Number.isInteger(v) && v >= 2 && v <= 10_000_000;
const isPerson = (v) => PEOPLE.includes(v);
// The cells a person may change on their Leads page. Latest Comments goes through the comment form (it moves the task), the phone number is
// hidden, and Date, References, New Comments, Top Priority and Category are fixed or filled in by the system.
export const EDITABLE = ['Full Name', 'Email', 'AlternateEmail', 'Region', 'Position', 'Status', 'Qualified Lead', 'Sales Qualified Lead', 'Lead Relevancy', 'Screening Date', 'Candidate Follow-up Date'];

export function validateTasksRequest(body) {
  const { action } = body || {};
  switch (action) {
    case 'marketingList':
      return { action };
    case 'marketingProfile':
    case 'marketingHistory':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      return { action, leadId: body.leadId, section: body.section, offset: body.offset };
    case 'marketingStatus':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      if (!LEAD_STATUSES.includes(body.status) || typeof body.previous !== 'string' || body.previous.length > 100) throw new HttpError(400, 'Choose a valid Lead Status');
      return { action, leadId: body.leadId, status: body.status, previous: body.previous };
    case 'marketingReview': {
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      if (!['verify', 'assign', 'followup'].includes(body.operation)) throw new HttpError(400, 'Choose a review action');
      const marketingOwner = body.operation === 'followup' && body.to === 'Marketing';
      if ((body.operation === 'assign' || body.to) && !isPerson(body.to) && !marketingOwner) throw new HttpError(400, 'Pick a follow-up owner');
      if (body.operation === 'followup' && (!isDay(body.date) || !Number.isInteger(body.step) || body.step < 0 || body.step > 4)) throw new HttpError(400, 'Choose a follow-up date and step');
      const note = typeof body.note === 'string' ? body.note.trim() : '';
      if (note.length > 2000 || (body.operation === 'verify' && !note)) throw new HttpError(400, 'Enter a review note (up to 2000 characters)');
      return { action, leadId: body.leadId, operation: body.operation, to: body.to, date: body.date, step: body.step, note };
    }
    case 'load':
      if (body.person !== undefined && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, person: body.person, nurses: body.nurses === true };
    case 'contactSearch': {
      const query = typeof body.query === 'string' ? body.query.trim().toLowerCase() : '';
      if (query.length < 3 || query.length > 254 || (!query.includes('@') && !/^\+?[\d(). -]+$/.test(query))) throw new HttpError(400, 'Enter a phone number or email');
      if (body.person !== undefined && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, person: body.person, query, nurses: body.nurses === true };
    }
    case 'held':
      return { action };
    case 'releaseHeld':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      if (!isPerson(body.to)) throw new HttpError(400, 'Unknown person');
      return { action, leadId: body.leadId, to: body.to };
    case 'open':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      return { action, leadId: body.leadId };
    case 'save': {
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      if (!['dead', 'not_responding', 'positive', 'converted', 'closed', 'meeting', 'other'].includes(body.kind)) throw new HttpError(400, 'Pick a comment');
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (body.kind === 'other' && (!text || text.length > 2000)) throw new HttpError(400, 'Write the comment (up to 2000 characters)');
      if (body.kind === 'dead' && (!text || text.length > 2000)) throw new HttpError(400, 'Write why it is a dead lead (up to 2000 characters)');
      if (body.kind === 'not_responding' && (!text || text.length > 2000)) throw new HttpError(400, 'Write a note for Followup - Not Responding, for example what you tried (up to 2000 characters)');
      if (body.kind === 'positive' && (!text || text.length > 2000)) throw new HttpError(400, 'Write a note for Positive, for example what the lead said (up to 2000 characters)');
      if (['converted', 'meeting'].includes(body.kind) && text.length > 2000) throw new HttpError(400, 'The note can be up to 2000 characters');
      if (body.date !== undefined && body.date !== null && body.date !== '' && !isDay(body.date)) throw new HttpError(400, 'Invalid followup date');
      const current = typeof body.current === 'string' ? body.current : '';
      if (current.length > 50_000) throw new HttpError(400, 'Invalid current comment');
      return { action, leadId: body.leadId, kind: body.kind, text, date: body.date || undefined, current };
    }
    case 'personLeads': {
      if (!isDay(body.from) || !isDay(body.to) || body.to < body.from) throw new HttpError(400, 'Invalid dates');
      if (daysBetween(body.from, body.to) >= MAX_RANGE_DAYS) throw new HttpError(400, `Pick at most ${MAX_RANGE_DAYS} days`);
      if (body.person !== undefined && body.person !== 'All' && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, from: body.from, to: body.to, person: body.person };
    }
    case 'leadComments':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      return { action, leadId: body.leadId };
    case 'number':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      if (!['preview', 'copy'].includes(body.step)) throw new HttpError(400, 'Unknown step');
      return { action, leadId: body.leadId, step: body.step };
    case 'tracking': {
      if (!isDay(body.from) || !isDay(body.to) || body.to < body.from) throw new HttpError(400, 'Invalid dates');
      if (daysBetween(body.from, body.to) >= MAX_RANGE_DAYS) throw new HttpError(400, `Pick at most ${MAX_RANGE_DAYS} days`);
      if (body.person !== undefined && body.person !== 'Admin' && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, from: body.from, to: body.to, person: body.person };
    }
    case 'more':
      if (body.person !== undefined && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, person: body.person };
    case 'rows':
      if (body.person !== undefined && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, person: body.person };
    case 'edit': {
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      if (!EDITABLE.includes(body.column)) throw new HttpError(400, 'This column cannot be edited here');
      const value = typeof body.value === 'string' ? body.value : '';
      const expected = typeof body.expected === 'string' ? body.expected : '';
      if (value.length > 5000 || expected.length > 50_000) throw new HttpError(400, 'The value is too long');
      return { action, leadId: body.leadId, column: body.column, value, expected };
    }
    case 'emailInfo':
    case 'emailSend':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      return { action, leadId: body.leadId };
    case 'emails': {
      if (!isDay(body.from) || !isDay(body.to) || body.to < body.from) throw new HttpError(400, 'Invalid dates');
      if (daysBetween(body.from, body.to) >= MAX_RANGE_DAYS) throw new HttpError(400, `Pick at most ${MAX_RANGE_DAYS} days`);
      if (body.person !== undefined && body.person !== 'Admin' && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, from: body.from, to: body.to, person: body.person };
    }
    case 'emailSettings': {
      if (!['get', 'save'].includes(body.op)) throw new HttpError(400, 'Unknown email action');
      if (body.op === 'get') return { action, op: 'get' };
      const out = { action, op: 'save' };
      if (body.smtp !== undefined) {
        const s = body.smtp || {};
        const host = String(s.host ?? '').trim();
        const user = String(s.user ?? '').trim();
        const port = Number(s.port);
        if (!/^[a-z0-9.-]{3,120}$/i.test(host)) throw new HttpError(400, 'Enter the mail server host');
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new HttpError(400, 'Enter the mail server port');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user)) throw new HttpError(400, 'Enter the mailbox email address');
        const password = typeof s.password === 'string' ? s.password : '';
        if (password.length > 300) throw new HttpError(400, 'The password is too long');
        out.smtp = { host, port, user, fromName: String(s.fromName ?? '').replace(/["\r\n]/g, '').trim().slice(0, 80) || DEFAULT_SMTP.fromName, password };
      }
      if (body.templates !== undefined) {
        try { out.templates = cleanTemplates(body.templates); } catch (e) { throw new HttpError(400, e.message); }
      }
      if (!out.smtp && !out.templates) throw new HttpError(400, 'Nothing to save');
      return out;
    }
    case 'assign':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      if (!isPerson(body.to)) throw new HttpError(400, 'Pick Vivek, Deeksha or Harry');
      return { action, leadId: body.leadId, to: body.to };
    case 'assignMany': {
      const ids = Array.isArray(body.leadIds) ? [...new Set(body.leadIds)] : [];
      if (!ids.length || ids.length > MAX_BULK || !ids.every(isId)) throw new HttpError(400, `Pick between 1 and ${MAX_BULK} leads`);
      if (!isPerson(body.to)) throw new HttpError(400, 'Pick Vivek, Deeksha or Harry');
      if (body.tab !== undefined && !ASSIGNMENT_TABS.includes(body.tab)) throw new HttpError(400, 'Pick an assignment tab');
      if (body.tab === 'nurses' && body.to !== 'Deeksha') throw new HttpError(400, 'Nurses is available for Deeksha only');
      return { action, leadIds: ids, to: body.to, tab: body.tab };
    }
    case 'customers':
      return { action };
    case 'reopen':
      if (!isId(body.leadId)) throw new HttpError(400, 'Invalid lead');
      return { action, leadId: body.leadId };
    case 'leaves': {
      if (body.op === 'add') {
        if (!Object.hasOwn(LEAVE_COVER, body.person)) throw new HttpError(400, 'Leave moves leads between Harry and Deeksha, so only they can take leave');
        if (!isDay(body.from) || !isDay(body.to) || body.to < body.from) throw new HttpError(400, 'Pick the first and the last day of the leave');
        if (daysBetween(body.from, body.to) >= MAX_LEAVE_DAYS) throw new HttpError(400, `A leave can be at most ${MAX_LEAVE_DAYS} days`);
        return { action, op: 'add', person: body.person, from: body.from, to: body.to };
      }
      if (body.op === 'remove') {
        if (typeof body.id !== 'string' || !/^[a-z0-9]{6,20}$/.test(body.id)) throw new HttpError(400, 'Unknown leave');
        return { action, op: 'remove', id: body.id };
      }
      if (body.op === 'list') return { action, op: 'list' };
      throw new HttpError(400, 'Unknown leave action');
    }
    case 'holiday':
      if (!['add', 'remove'].includes(body.op)) throw new HttpError(400, 'Unknown holiday action');
      if (!isDay(body.day)) throw new HttpError(400, 'Invalid day');
      return { action, op: body.op, day: body.day, name: typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '' };
    case 'settings': {
      const out = { action };
      if (body.dripPerDay !== undefined) {
        if (!Number.isInteger(body.dripPerDay) || body.dripPerDay < 0 || body.dripPerDay > MAX_DRIP) throw new HttpError(400, `Between 0 and ${MAX_DRIP} leads a day`);
        out.dripPerDay = body.dripPerDay;
      }
      if (body.nursesVisible !== undefined) {
        if (typeof body.nursesVisible !== 'boolean') throw new HttpError(400, 'Invalid setting');
        out.nursesVisible = body.nursesVisible;
      }
      if (out.dripPerDay === undefined && out.nursesVisible === undefined) throw new HttpError(400, 'Nothing to save');
      return out;
    }
    case 'summary': {
      if (!isDay(body.from) || !isDay(body.to) || body.to < body.from) throw new HttpError(400, 'Invalid dates');
      if (daysBetween(body.from, body.to) >= MAX_RANGE_DAYS) throw new HttpError(400, `Pick at most ${MAX_RANGE_DAYS} days`);
      if (body.person !== undefined && !isPerson(body.person)) throw new HttpError(400, 'Unknown person');
      return { action, from: body.from, to: body.to, person: body.person };
    }
    default:
      throw new HttpError(400, 'Unknown action');
  }
}

// ---- Database helpers (Orbit DB through the private data API) ---------------------------------------------------------------------
const run = (request) => callData({ op: 'query', request }).then(d => d?.rows || []);
const select = (table, columns, filters, order, limit = PAGE, offset = 0) => run({ op: 'select', table, columns, filters, order, limit, offset });
async function selectAll(table, columns, filters, order) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const part = await select(table, columns, filters, order, PAGE, offset);
    out.push(...part);
    if (part.length < PAGE) return out;
  }
}
const chunks = (list, n = CHUNK) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));
const getSetting = async (key) => (await select('app_settings', 'value', [{ col: 'key', op: 'eq', value: key }], undefined, 1))[0]?.value ?? null;
const setSetting = (key, value, description) => run({ op: 'upsert', table: 'app_settings', values: [{ key, value: String(value), description }], onConflict: 'key', returning: false });
const logEvent = (rows) => (rows.length ? run({ op: 'insert', table: 'task_events', values: rows, returning: false }) : Promise.resolve());

// Admin only: when each lead arrived and when its latest comment last changed (from the ATS event log; a new lead falls back to the moment its task was made).
async function timesOf(tasks) {
  const out = {};
  for (const part of chunks(tasks.map(t => t.lead_id), 200)) {
    const events = await selectAll('ats_lead_events', 'row_id,kind,at,estimated,by_name', [{ col: 'row_id', op: 'in', value: part }, { col: 'kind', op: 'in', value: ['added', 'comment'] }], [{ col: 'id', ascending: true }]);
    for (const e of events) {
      const t = out[e.row_id] || (out[e.row_id] = {});
      if (e.kind === 'added') { if (!t.came || (t.cameEstimated && !e.estimated)) { t.came = e.at; t.cameEstimated = Boolean(e.estimated); } }
      else { t.commented = e.at; t.commentedBy = e.by_name || ''; }
    }
  }
  for (const t of tasks) if (t.pool === 'new') { const x = out[t.lead_id] || (out[t.lead_id] = {}); if (!x.came) x.came = t.created_at; }
  return out;
}

const loadHolidays = async () => new Set((await select('work_holidays', 'day', [], [{ col: 'day', ascending: true }])).map(r => r.day));

// New leads since the last look become tasks (the owner follows the time the lead entered the ATS).
async function adoptNewLeads(holidays, last, holdDay) {
  if (last === null) return; // the tasks are not switched on yet (seed script)
  const events = await select('ats_lead_events', 'id,row_id,at,estimated', [{ col: 'kind', op: 'eq', value: 'added' }, { col: 'id', op: 'gt', value: last }], [{ col: 'id', ascending: true }], PAGE);
  if (!events.length) return;
  const firstSeen = new Map();
  for (const e of events) if (!e.estimated && !firstSeen.has(String(e.row_id))) firstSeen.set(String(e.row_id), Date.parse(e.at));
  const refs = new Map();
  for (const part of chunks([...firstSeen.keys()], 1000)) {
    for (const r of await select('ats', 'id,References', [{ col: 'id', op: 'in', value: part }], undefined, PAGE)) refs.set(String(r.id), r.References);
  }
  const rows = [];
  for (const [id, atMs] of firstSeen) {
    if (!refs.has(id)) continue; // the lead was deleted again
    const { owner, pool } = assignNewLead({ reference: refs.get(id), atMs });
    // created_at is the moment the lead arrived (not when someone opened the screen), so the first-touch time counts from the real arrival.
    const held = holdSalesArrival(atMs, holdDay);
    rows.push({ lead_id: Number(id), owner: held ? '' : owner, pool, state: held ? 'held' : 'active', due_date: held || pool === 'nurses' ? null : firstDueDay(atMs, holidays), step: 0, created_at: istIso(atMs) });
  }
  for (const part of chunks(rows)) {
    const made = await run({ op: 'upsert', table: 'lead_tasks', values: part, onConflict: 'lead_id', ignoreDuplicates: true, columns: 'lead_id,owner,pool' });
    await logEvent(made.filter(m => m.owner).map(m => ({ lead_id: m.lead_id, person: m.owner, kind: 'created', detail: m.pool })));
  }
  await setSetting(KEY_LAST_EVENT, events[events.length - 1].id, 'Sales tasks: the last "added" lead event that was turned into a task');
}

async function adoptRecentLeads() {
  const [holidays, last, holdDay] = await Promise.all([loadHolidays(), getSetting(KEY_LAST_EVENT), getSetting(KEY_ARRIVAL_HOLD_DAY)]);
  await adoptNewLeads(holidays, last, holdDay);
  return { holidays, last };
}

// The comment log (table lead_followups): the comment saved at each step of the contact cycle, one column per step. Comments saved at the same step are joined with " | ".
export async function appendFollowup(leadId, task, comment) {
  const column = stepColumn(task.step);
  const row = (await select('lead_followups', `lead_id,${column}`, [{ col: 'lead_id', op: 'eq', value: leadId }], undefined, 1))[0];
  const value = row?.[column] ? `${row[column]} | ${comment}` : comment;
  await run({ op: 'upsert', table: 'lead_followups', values: [{ lead_id: leadId, owner: task.owner, [column]: value, updated_at: istIso() }], onConflict: 'lead_id', returning: false });
}

// A new lead that turns out to be a duplicate is merged into the older ATS row and its own row disappears, but its task was already made.
// Such a task has nothing to show, so it is hidden on every screen and, once the row has been gone for ten minutes, removed.
let lastGhostPrune = 0;
const GHOST_PRUNE_MS = 5 * 60_000;
export async function pruneGhostTasks(nowMs = Date.now()) {
  const tasks = await selectAll('lead_tasks', 'lead_id', [{ col: 'created_at', op: 'gte', value: istIso(nowMs - 14 * 86_400_000) }, { col: 'created_at', op: 'lt', value: istIso(nowMs - 10 * 60_000) }], [{ col: 'lead_id', ascending: true }]);
  let removed = 0;
  for (const part of chunks(tasks.map(t => t.lead_id), 1000)) {
    const have = new Set((await select('ats', 'id', [{ col: 'id', op: 'in', value: part }], undefined, PAGE)).map(r => r.id));
    if (!have.size) continue; // nothing came back at all: more likely a problem with the read than a whole batch of ghosts
    const ghosts = part.filter(id => !have.has(id));
    if (!ghosts.length) continue;
    await run({ op: 'delete', table: 'lead_tasks', filters: [{ col: 'lead_id', op: 'in', value: ghosts }], returning: false });
    removed += ghosts.length;
  }
  return removed;
}

// Two marks in the ATS decide where a lead goes, whenever it is set:
//  - Qualified Lead (any text of 3 or more characters, or QL): the lead goes to Harry and is kept in his Positive tab. A single letter such as "d" or "h"
//    is the team's own note of who is working the lead, not a qualification, so it never moves a lead.
//  - Top Priority (any text): the lead goes first, on its owner's Top priority tab. A lead with no task yet is given to the owner of its reference
//    (Marketing -> Vivek, Migration Leads alternate Deeksha / Harry, the rest Harry); a lead that already has an owner keeps them, and a closed or waiting one is opened again.
// Top Priority wins while it is set. When the comment changes the mark clears, and a Qualified Lead then goes to Positive.
const filled = (v) => String(v ?? '').trim() !== '';
export const isQualifiedMark = (v) => { const s = String(v ?? '').trim(); return s.length > 2 || /^ql$/i.test(s); };
export async function syncSpecialLeads(today) {
  const [qualified, priority] = await Promise.all([
    selectAll('ats', 'id,References,Qualified Lead', [{ col: 'Qualified Lead', op: 'neq', value: '' }], [{ col: 'id', ascending: true }]),
    selectAll('ats', 'id,References,Top Priority', [{ col: 'Top Priority', op: 'neq', value: '' }], [{ col: 'id', ascending: true }])
  ]);
  const hot = priority.filter(r => filled(r['Top Priority']));
  const hotIds = new Set(hot.map(r => r.id));
  const qual = qualified.filter(r => isQualifiedMark(r['Qualified Lead']) && !hotIds.has(r.id));
  const ids = [...new Set([...hot, ...qual].map(r => r.id))];
  if (!ids.length) return;
  const have = {};
  for (const part of chunks(ids, 500)) for (const t of await select('lead_tasks', 'lead_id,owner,pool,state,closed_reason', [{ col: 'lead_id', op: 'in', value: part }], undefined, PAGE)) have[t.lead_id] = t;
  // A Qualified Lead is moved to Harry once. Someone who later hands it on (or works it) is not undone on the next load.
  const moved = new Set();
  for (const part of chunks(qual.map(r => r.id), 500)) for (const e of await select('task_events', 'lead_id', [{ col: 'lead_id', op: 'in', value: part }, { col: 'kind', op: 'eq', value: 'special' }, { col: 'detail', op: 'eq', value: 'qualified' }], undefined, PAGE)) moved.add(e.lead_id);
  const make = []; const reopen = []; const toPositive = [];
  for (const r of hot) {
    const t = have[r.id];
    if (t) { if (t.pool !== 'nurses' && t.state !== 'active' && t.closed_reason !== 'converted') reopen.push(r.id); continue; } // a customer is never reopened by a mark
    const a = assignExistingLead({ reference: r.References, comment: '' }, r.id);
    if (a && a.pool !== 'nurses') make.push({ lead_id: r.id, owner: a.owner, pool: 'existing', state: 'active', due_date: today, step: 0 });
  }
  for (const r of qual) {
    if (moved.has(r.id)) continue;
    const t = have[r.id];
    if (t) { if (t.pool !== 'nurses' && t.closed_reason !== 'converted' && !(t.owner === 'Harry' && t.state === 'closed' && t.closed_reason === 'positive')) toPositive.push(r.id); continue; }
    if (!isSalesTeamReference(r.References)) make.push({ lead_id: r.id, owner: 'Harry', pool: 'existing', state: 'closed', due_date: null, step: 0, closed_reason: 'positive' });
  }
  for (const part of chunks(make)) {
    const made = await run({ op: 'upsert', table: 'lead_tasks', values: part, onConflict: 'lead_id', ignoreDuplicates: true, columns: 'lead_id,owner,pool' });
    await logEvent(made.map(m => ({ lead_id: m.lead_id, person: m.owner, kind: 'created', detail: 'special' })));
  }
  for (const part of chunks(reopen)) await run({ op: 'update', table: 'lead_tasks', values: { state: 'active', closed_reason: null, due_date: today, step: 0, updated_at: istIso() }, filters: [{ col: 'lead_id', op: 'in', value: part }, { col: 'state', op: 'neq', value: 'active' }], returning: false });
  await logEvent([...make.filter(m => m.closed_reason === 'positive'), ...toPositive.map(id => ({ lead_id: id }))].map(m => ({ lead_id: m.lead_id, person: 'Harry', kind: 'special', detail: 'qualified' })));
  for (const part of chunks(toPositive)) await run({ op: 'update', table: 'lead_tasks', values: { owner: 'Harry', state: 'closed', closed_reason: 'positive', due_date: null, updated_at: istIso() }, filters: [{ col: 'lead_id', op: 'in', value: part }, { col: 'pool', op: 'neq', value: 'nurses' }], returning: false });
}

// The Latest Comments cell, written the way every other edit is (sheet, database, edit log).
const writeComment = (member, leadId, value, expected) => writeCell(member, leadId, 'Latest Comments', value, expected);
async function writeCell(member, leadId, column, value, expected) {
  let upstream;
  try {
    upstream = await fetchAts(member, { action: 'update', table: 'ats', id: leadId, column, value, expected });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, 'Could not reach the ATS service. Please try again.');
  }
  const payload = await upstream.json().catch(() => null);
  if (upstream.status === 409) throw new HttpError(409, column === 'Latest Comments' ? 'Someone changed this comment a moment ago. Reopen the lead and try again.' : 'Someone changed this cell a moment ago. Refresh and try again.');
  if (!upstream.ok || !payload?.success) throw new HttpError(502, payload?.error || (column === 'Latest Comments' ? 'The comment could not be saved. Please try again.' : 'The change could not be saved. Please try again.'));
}

// The lead details the lists show, straight from the database (no need to load the whole ATS sheet): { [id]: { 'Full Name', PhoneNumber, References, Position, 'Latest Comments' } }.
const LEAD_COLUMNS = 'id,Full Name,PhoneNumber,References,Position,Latest Comments,Top Priority,Date';
// Every field of the ATS row, shown when a lead is opened.
const ATS_ROW_COLUMNS = 'id,Date,Full Name,Email,AlternateEmail,PhoneNumber,Region,Position,References,Status,New Comments,Latest Comments,Screening Date,Candidate Follow-up Date,Qualified Lead,Sales Qualified Lead,Lead Relevancy,Top Priority,Category,Assigned To';
async function leadsOf(ids) {
  const out = {};
  const parts = await Promise.all(chunks(ids, 1000).map(part => select('ats', LEAD_COLUMNS, [{ col: 'id', op: 'in', value: part }], undefined, PAGE)));
  for (const rows of parts) for (const r of rows) out[r.id] = r;
  return out;
}
// Nobody receives a phone number with the lead, an admin included: it is sent only on Preview number or Copy (both tracked).
const withoutPhone = (lead) => { const { PhoneNumber, ...rest } = lead || {}; return rest; };
// Their own numbers are counts only: how many, never how fast or when.
const COUNT_FIELDS = ['person', 'saves', 'leadsWorked', 'outcomes', 'assigned'];
const countsOnly = (o) => (o ? Object.fromEntries(COUNT_FIELDS.map(k => [k, o[k]])) : o);
export const taskOf = async (leadId) => (await select('lead_tasks', undefined, [{ col: 'lead_id', op: 'eq', value: leadId }], undefined, 1))[0] || null;
// ---- Emails: the template for a lead, who already got one, the mailbox -------------------------------------------------------------
const ROWS_COLUMNS = 'id,Date,Full Name,Email,AlternateEmail,Region,Position,References,Status,Latest Comments,Screening Date,Candidate Follow-up Date,Qualified Lead,Sales Qualified Lead,Lead Relevancy,Top Priority,Category,Assigned To';
const parseJson = (text) => { try { return JSON.parse(text); } catch { return {}; } };
async function getTemplates() {
  const text = await getSetting(KEY_TEMPLATES);
  if (!text) return DEFAULT_TEMPLATES;
  try { return cleanTemplates(JSON.parse(text)); } catch { return DEFAULT_TEMPLATES; }
}
// What would be sent for a lead, and whether an email already went out for the lead or to the same address (some people are in the ATS twice).
async function emailPlan(leadId) {
  const lead = (await select('ats', 'id,Full Name,Email,AlternateEmail,Position,References', [{ col: 'id', op: 'eq', value: leadId }], undefined, 1))[0];
  if (!lead) throw new HttpError(404, 'This lead was not found');
  const [templates, sentRows] = await Promise.all([getTemplates(), select('task_events', 'at,person,lead_id,detail', [{ col: 'kind', op: 'eq', value: 'emailed' }], [{ col: 'id', ascending: false }], PAGE)]);
  const template = pickTemplate(templates, { position: lead.Position, reference: lead.References });
  const to = leadEmail(lead);
  const sent = sentRows.map(r => ({ at: r.at, person: r.person, lead_id: r.lead_id, to: String(parseJson(r.detail).to || '') }));
  const forLead = sent.find(r => String(r.lead_id) === String(leadId)) || null;
  const forAddress = !forLead && to ? sent.find(r => r.to.toLowerCase() === to.toLowerCase()) || null : null;
  return { lead, template, to, forLead, forAddress };
}
const canAct = (member, person, task) => task.state !== 'held' && (member.role === 'admin' || (person && task.owner === person));
// looking at a lead (open, number): an admin may also look at a lead on hold, before assigning it
const canSee = (member, person, task) => member.role === 'admin' || canAct(member, person, task);

async function releaseHeldTask(task, { to, by, today, holidays }) {
  const pool = task.pool === 'nurses' && to === 'Deeksha' ? 'nurses' : 'new';
  const [done] = await run({
    op: 'update', table: 'lead_tasks',
    values: { owner: to, pool, state: 'active', assigned_by: by, due_date: pool === 'nurses' ? null : nextWorkingDay(today, holidays), updated_at: istIso() },
    filters: [{ col: 'lead_id', op: 'eq', value: task.lead_id }, { col: 'state', op: 'eq', value: 'held' }]
  });
  if (!done) throw new HttpError(409, 'This lead has already been assigned. Refresh to see its current owner.');
  await logEvent([{ lead_id: task.lead_id, person: to, kind: 'assigned', detail: `released by ${by}` }]);
  return done;
}

async function handOverTask(task, { to, member, me, today, holidays }) {
  const by = member.name || member.email;
  const change = (t) => {
    if (!canAct(member, me, t)) throw new HttpError(403, 'This lead belongs to someone else');
    const filters = [
      { col: 'lead_id', op: 'eq', value: t.lead_id }, { col: 'owner', op: 'eq', value: t.owner }, { col: 'state', op: 'eq', value: t.state }
    ];
    if (t.updated_at) filters.push({ col: 'updated_at', op: 'eq', value: t.updated_at });
    return run({ op: 'update', table: 'lead_tasks', values: assignValues(t, { to, by, today, holidays }), filters });
  };
  let [done] = await change(task);
  if (!done) {
    task = await taskOf(task.lead_id);
    if (!task) throw new HttpError(404, 'This lead has no task');
    if (!canAct(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
    if (task.owner === to) return { task, already: true };
    [done] = await change(task);
    if (!done) throw new HttpError(409, 'This lead just changed. Open it again and try once more');
  }
  await logEvent([{ lead_id: task.lead_id, person: to, kind: 'assigned', detail: `from ${task.owner} by ${by}` }]);
  return { task: done };
}

// An explicit admin assignment can also release a held lead or create its first Sales task.
export async function assignAdminLead(lead, to, member) {
  if (member.role !== 'admin') throw new HttpError(403, 'Only an admin can do this');
  if (!isPerson(to)) throw new HttpError(400, 'Unknown person');
  const leadId = Number(lead.id);
  const [existing, holidays] = await Promise.all([taskOf(leadId), loadHolidays()]);
  const today = salesDayOf();
  const by = member.name || member.email;
  let task = existing;
  if (!task) {
    const [arrival] = await select('ats_lead_events', 'at', [
      { col: 'row_id', op: 'eq', value: leadId }, { col: 'kind', op: 'eq', value: 'added' }, { col: 'estimated', op: 'eq', value: false }
    ], [{ col: 'at', ascending: true }], 1);
    const pool = isSalesTeamReference(lead.References) && to === 'Deeksha' ? 'nurses' : arrival ? 'new' : 'existing';
    const [created] = await run({
      op: 'upsert', table: 'lead_tasks', onConflict: 'lead_id', ignoreDuplicates: true,
      values: { lead_id: leadId, owner: to, pool, state: 'active', step: 0, assigned_by: by,
        due_date: pool === 'nurses' ? null : nextWorkingDay(today, holidays), created_at: arrival?.at || istIso() }
    });
    if (created) {
      await logEvent([{ lead_id: leadId, person: to, kind: 'assigned', detail: `new task by ${by}` }]);
      return { task: created };
    }
    task = await taskOf(leadId);
    if (!task) throw new HttpError(409, 'Could not create this Sales task. Open the lead again and retry.');
  }
  if (task.state === 'held') return { task: await releaseHeldTask(task, { to, by, today, holidays }) };
  if (task.owner === to && task.state !== 'queued') return { task, already: true };
  return handOverTask(task, { to, member, today, holidays });
}

// ---- Leave ---------------------------------------------------------------------------------------------------------------------
const readLeaves = async () => {
  try {
    const list = JSON.parse((await getSetting(KEY_LEAVES)) || '[]');
    return Array.isArray(list) ? list.filter(l => l && Object.hasOwn(LEAVE_COVER, l.person) && isDay(l.from) && isDay(l.to)) : [];
  } catch { return []; }
};
const writeLeaves = (list) => setSetting(KEY_LEAVES, JSON.stringify(list), 'Sales tasks: leave of Harry and Deeksha (the other one covers)');

// While a person is on leave, the leads of their New, Due and Existing tabs are worked by the other one; when the leave is over the ones
// that are still open go back. Top priority, Assigned, Upcoming, Nurses and closed leads (Positive, dead) stay where they are.
// Nobody is covered while the cover is on leave too.
let lastLeaveSync = 0;
const LEAVE_SYNC_MS = 30_000;
export async function syncLeaves(today, leaves) {
  const moved = [];
  for (const person of Object.keys(LEAVE_COVER)) {
    const cover = LEAVE_COVER[person];
    const back = !onLeave(leaves, person, today)
      ? await run({ op: 'update', table: 'lead_tasks', values: { owner: person, assigned_by: null, updated_at: istIso() }, filters: [{ col: 'assigned_by', op: 'eq', value: leaveMark(person) }, { col: 'state', op: 'eq', value: 'active' }, { col: 'owner', op: 'eq', value: cover }] })
      : [];
    moved.push(...back.map(r => ({ lead_id: r.lead_id, person, detail: `back from leave cover` })));
  }
  for (const person of Object.keys(LEAVE_COVER)) {
    const cover = LEAVE_COVER[person];
    if (!onLeave(leaves, person, today) || onLeave(leaves, cover, today)) continue;
    // New, Due and Existing = open, not handed over by someone (no assigned_by), not waiting for a later followup, not marked Top Priority.
    const open = (await selectAll('lead_tasks', 'lead_id,due_date', [{ col: 'owner', op: 'eq', value: person }, { col: 'state', op: 'eq', value: 'active' }, { col: 'pool', op: 'neq', value: 'nurses' }, { col: 'assigned_by', op: 'is', value: null }], [{ col: 'lead_id', ascending: true }])).filter(t => !t.due_date || t.due_date <= today);
    const ids = open.map(t => t.lead_id);
    const hot = new Set();
    for (const part of chunks(ids, 500)) for (const r of await select('ats', 'id,Top Priority', [{ col: 'id', op: 'in', value: part }, { col: 'Top Priority', op: 'neq', value: '' }], undefined, PAGE)) if (filled(r['Top Priority'])) hot.add(r.id);
    for (const part of chunks(ids.filter(id => !hot.has(id)))) {
      const out = await run({ op: 'update', table: 'lead_tasks', values: { owner: cover, assigned_by: leaveMark(person), updated_at: istIso() }, filters: [{ col: 'lead_id', op: 'in', value: part }, { col: 'owner', op: 'eq', value: person }, { col: 'state', op: 'eq', value: 'active' }, { col: 'assigned_by', op: 'is', value: null }] });
      moved.push(...out.map(r => ({ lead_id: r.lead_id, person: cover, detail: `leave cover for ${person}` })));
    }
  }
  await logEvent(moved.map(m => ({ lead_id: m.lead_id, person: m.person, kind: 'assigned', detail: m.detail })));
  return moved.length;
}

// Moves many leads to one person (someone is on leave). Each lead is handed over exactly like a single assign (src/lib/taskRules.js assignValues):
// a Positive lead stays Positive, a closed one is opened again, an open one is due the next working day. Leads that belong to someone else
// (for a sales person), that are already with the person, or that changed meanwhile are skipped and counted.
export async function assignMany(ids, { to, member, me, today, holidays, tab }) {
  const by = member.name || member.email;
  const movedIds = [];
  for (const part of chunks(ids, 500)) {
    const tasks = await select('lead_tasks', 'lead_id,owner,pool,state,closed_reason,step,due_date,updated_at', [{ col: 'lead_id', op: 'in', value: part }], undefined, PAGE);
    const groups = new Map();
    for (const t of tasks) {
      if ((!tab && t.owner === to) || !canAct(member, me, t)) continue;
      if (tab && (t.state === 'held' || (tab !== 'assigned' && t.closed_reason === 'converted'))) continue;
      const values = assignValues(t, { to, by, today, holidays });
      if (['positive', 'dead', 'closed'].includes(tab)) Object.assign(values, {
        pool: 'existing', state: 'closed', closed_reason: tab, due_date: null
      });
      else if (['first', 'followupMade', 'meeting'].includes(tab)) {
        Object.assign(values, { pool: t.pool === 'nurses' && to !== 'Deeksha' ? 'existing' : t.pool,
          state: t.state, due_date: t.due_date ?? null, closed_reason: t.closed_reason ?? null });
      }
      else if (tab && tab !== 'assigned') Object.assign(values, {
        pool: tab === 'nurses' ? 'nurses' : 'existing',
        state: 'active', closed_reason: null,
        due_date: tab === 'followups' ? today : null,
        ...(tab === 'followups' ? { step: Math.max(1, t.step || 0) } : {})
      });
      const key = JSON.stringify([t.owner, t.state, t.pool, t.closed_reason ?? null, t.updated_at, values.state ?? null, values.pool ?? null, values.step, values.due_date, values.closed_reason]);
      const g = groups.get(key) || { t, values, ids: [] };
      g.ids.push(t.lead_id);
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      const filters = [{ col: 'lead_id', op: 'in', value: g.ids }, { col: 'state', op: 'eq', value: g.t.state }, { col: 'pool', op: 'eq', value: g.t.pool }, { col: 'owner', op: 'eq', value: g.t.owner }];
      if (g.t.updated_at) filters.push({ col: 'updated_at', op: 'eq', value: g.t.updated_at });
      if (g.t.closed_reason) filters.push({ col: 'closed_reason', op: 'eq', value: g.t.closed_reason });
      const done = await run({ op: 'update', table: 'lead_tasks', values: g.values, filters });
      movedIds.push(...done.map(r => r.lead_id));
    }
  }
  await logEvent(movedIds.map(id => ({ lead_id: id, person: to, kind: 'assigned', detail: tab ? JSON.stringify({ tab, by }) : `bulk by ${by}` })));
  return { moved: movedIds.length, skipped: ids.length - movedIds.length };
}
// Who the tracker records: the owner, or 'Admin' when an admin works someone else's lead (so the owner's numbers stay their own).
const actorOf = (person, task) => (person && task.owner === person ? person : 'Admin');

export default async function handler(req, res) {
  if (req.method === 'GET' && req.query?.job === 'migration-backlog') {
    try {
      if (!hasSalesCronSecret(req)) throw new HttpError(401, 'Invalid scheduler credentials');
      return res.status(200).json({ success: true, ...await distributeMigrationBacklog(salesDayOf(), await loadHolidays()) });
    } catch (error) { return sendError(res, error); }
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req);
    rateLimit(`tasks:${member.id}`, 240, 60_000);
    const request = validateTasksRequest(req.body);
    const isAdmin = member.role === 'admin';
    const me = personOfMember(member);
    const calendarToday = todayInIst();
    const today = salesDayOf();
    if (!isAdmin && !me) throw new HttpError(403, 'Tasks are for Vivek, Deeksha and Harry');
    if (['holiday', 'settings', 'emailSettings', 'held', 'releaseHeld'].includes(request.action) && !isAdmin) throw new HttpError(403, 'Only an admin can do this');
    if (request.action === 'summary' && !isAdmin && request.person && request.person !== me) throw new HttpError(403, 'You can only see your own numbers');

    if (request.action.startsWith('marketing')) {
      if (!isAdmin) throw new HttpError(403, 'Marketing review is for admins only');
      if (request.action === 'marketingList') return res.status(200).json({ success: true, rows: await listMarketingReview() });
      const { lead, task, reason, review, due, followupOwner } = await marketingLead(request.leadId);
      if (request.action === 'marketingProfile') return res.status(200).json({ success: true, ...await marketingProfile(lead), task, reason, review, due, followupOwner });
      if (request.action === 'marketingHistory') return res.status(200).json({ success: true, ...await readLeadHistory(lead, request) });
      if (request.action === 'marketingStatus') {
        await writeCell(member, request.leadId, LEAD_STATUS_COLUMN, request.status, request.previous);
        return res.status(200).json({ success: true, status: request.status });
      }
      let values = {};
      let marketingFollowup;
      if (request.operation === 'assign') {
        values = assignValues(task, { to: request.to, by: member.name || member.email, today, holidays: await loadHolidays() });
      }
      if (request.operation === 'followup') {
        if (request.date < today) throw new HttpError(400, 'The follow-up date cannot be in the past');
        if (request.to === 'Marketing') marketingFollowup = { date: request.date, step: request.step };
        else {
          if (task.closed_reason === 'converted') throw new HttpError(409, 'Choose Marketing to schedule a follow-up for a customer.');
          values = { state: 'active', closed_reason: null, step: request.step, due_date: nextWorkingDay(request.date, await loadHolidays()),
            ...(task.pool === 'nurses' ? { pool: 'new' } : {}),
            ...(request.to ? { owner: request.to, assigned_by: member.name || member.email } : {}) };
        }
      }
      const saved = await recordMarketingReview({ task, values, member, operation: request.operation, note: request.note, marketingFollowup, reason: reason || review?.reason });
      return res.status(200).json({ success: true, task: saved });
    }

    if (request.action === 'held') {
      await adoptRecentLeads();
      const tasks = await selectAll('lead_tasks', 'lead_id,created_at', [{ col: 'state', op: 'eq', value: 'held' }], [{ col: 'created_at', ascending: true }, { col: 'lead_id', ascending: true }]);
      const leads = await leadsOf(tasks.map(t => t.lead_id));
      const rows = tasks.filter(t => leads[t.lead_id]).map(t => {
        const lead = leads[t.lead_id];
        const { owner } = assignNewLead({ reference: lead.References, atMs: Date.parse(t.created_at) });
        return { id: t.lead_id, name: lead['Full Name'] || '', reference: lead.References || '', at: t.created_at, suggested: owner, location: phoneCountry(lead.PhoneNumber) };
      });
      return res.status(200).json({ success: true, rows });
    }

    if (request.action === 'releaseHeld') {
      const task = await taskOf(request.leadId);
      if (!task || task.state !== 'held') throw new HttpError(409, 'This lead is no longer waiting for assignment.');
      await releaseHeldTask(task, { to: request.to, by: member.name || member.email, today, holidays: await loadHolidays() });
      return res.status(200).json({ success: true });
    }

    if (request.action === 'contactSearch') {
      const person = isAdmin ? (request.person || me) : me;
      if (!person) throw new HttpError(400, 'Pick a person');
      const tasks = await selectAll('lead_tasks', 'lead_id', [
        { col: 'owner', op: 'eq', value: person },
        { col: 'state', op: 'neq', value: 'queued' },
        ...(person === 'Deeksha' && request.nurses ? [] : [{ col: 'pool', op: 'neq', value: 'nurses' }])
      ], [{ col: 'lead_id', ascending: true }]);
      const matches = await Promise.all(chunks(tasks.map(task => task.lead_id), 1000).map(ids =>
        select('ats', 'id,PhoneNumber,Email,AlternateEmail', [{ col: 'id', op: 'in', value: ids }], undefined, PAGE)));
      const digits = value => String(value ?? '').replace(/\D/g, '');
      const queryPhone = digits(request.query).replace(/^00/, '');
      const ids = matches.flat().filter(lead => {
        if (request.query.includes('@')) return [lead.Email, lead.AlternateEmail].some(email => String(email ?? '').toLowerCase().includes(request.query));
        const phone = digits(lead.PhoneNumber).replace(/^00/, '');
        if (queryPhone.length < 3) return false;
        const local = queryPhone.replace(/^0/, '');
        return phone.includes(queryPhone) || (local.length >= 7 && phone.endsWith(local));
      }).map(lead => lead.id);
      return res.status(200).json({ success: true, ids });
    }

    if (request.action === 'load') {
      const person = isAdmin ? (request.person || me) : me;
      if (!person) throw new HttpError(400, 'Pick a person');
      const { holidays, last } = await adoptRecentLeads();
      if (last !== null && Date.now() - lastLeaveSync > LEAVE_SYNC_MS) {
        lastLeaveSync = Date.now();
        try { await syncLeaves(calendarToday, await readLeaves()); } catch (e) { lastLeaveSync = 0; console.error('syncLeaves failed', e?.message); }
      }
      if (last !== null && Date.now() - lastGhostPrune > GHOST_PRUNE_MS) {
        lastGhostPrune = Date.now();
        try { await pruneGhostTasks(); } catch (e) { lastGhostPrune = 0; console.error('pruneGhostTasks failed', e?.message); }
      }
      const owner = { col: 'owner', op: 'eq', value: person };
      const withNurses = person === 'Deeksha' && request.nurses;
      const [taskRows, nursesSetting, holidayRows] = await Promise.all([
        selectAll('lead_tasks', 'lead_id,owner,pool,state,due_date,step,closed_reason,created_at,updated_at,assigned_by', [owner, { col: 'state', op: 'neq', value: 'queued' }, ...(withNurses ? [] : [{ col: 'pool', op: 'neq', value: 'nurses' }])], [{ col: 'lead_id', ascending: true }]),
        getSetting(KEY_NURSES),
        isAdmin ? select('work_holidays', 'day,name', [], [{ col: 'day', ascending: true }]) : Promise.resolve(undefined)
      ]);
      const ids = taskRows.map(t => t.lead_id);
      const [allLeads, ...eventParts] = await Promise.all([
        leadsOf(ids),
        ...chunks(ids).map(part => selectAll('task_events', 'id,at,lead_id,person,kind,detail', [
          { col: 'lead_id', op: 'in', value: part },
          { col: 'kind', op: 'in', value: ['saved', 'assigned', 'reopened', 'marketing_review'] }
        ], [{ col: 'id', ascending: true }]))
      ]);
      const tasks = taskRows.filter(t => allLeads[t.lead_id]);
      const leads = Object.fromEntries(Object.entries(allLeads).map(([id, lead]) => [id, withoutPhone(lead)]));
      const locations = Object.fromEntries(Object.entries(allLeads).map(([id, lead]) => [id, phoneCountry(lead.PhoneNumber)]));
      const queueEvents = eventParts.flat().filter(e => allLeads[e.lead_id]);
      const times = isAdmin ? await timesOf(tasks) : undefined;
      return res.status(200).json({ success: true, person, today, tasks, leads, locations, queueEvents, times, holidays: [...holidays], holidayRows, nursesVisible: nursesSetting !== 'false', live: last !== null });
    }

    if (request.action === 'personLeads') {
      if (!isAdmin) throw new HttpError(403, 'Only an admin can see this');
      const who = request.person || me;
      if (!who) throw new HttpError(400, 'Pick a person');
      const tasks = await selectAll('lead_tasks', 'lead_id,state,due_date,step,closed_reason,created_at',
        [...(who === 'All' ? [] : [{ col: 'owner', op: 'eq', value: who }]), { col: 'pool', op: 'eq', value: 'new' }, { col: 'state', op: 'neq', value: 'held' }, { col: 'created_at', op: 'gte', value: salesDayStart(request.from) }, { col: 'created_at', op: 'lt', value: salesDayStart(addDays(request.to, 1)) }],
        [{ col: 'created_at', ascending: false }]);
      const ids = tasks.map(t => t.lead_id);
      const [leads, ...eventParts] = await Promise.all([leadsOf(ids), ...chunks(ids).map(part => select('task_events', 'lead_id,at', [{ col: 'kind', op: 'eq', value: 'saved' }, { col: 'lead_id', op: 'in', value: part }], [{ col: 'id', ascending: true }], PAGE))]);
      const touch = new Map();
      for (const e of eventParts.flat()) { const t = touch.get(e.lead_id) || { first: e.at, last: e.at, n: 0 }; t.last = e.at; t.n += 1; touch.set(e.lead_id, t); }
      const rows = tasks.filter(t => leads[t.lead_id] && !filled(leads[t.lead_id]['Top Priority'])).map(t => {
        const lead = leads[t.lead_id] || {}; const hit = touch.get(t.lead_id);
        return { lead_id: t.lead_id, name: lead['Full Name'] || '', reference: lead.References || '', position: lead.Position || '', comment: lead['Latest Comments'] || '',
          location: phoneCountry(lead.PhoneNumber), came: t.created_at, first: hit?.first || null, last: hit?.last || null, comments: hit?.n || 0, state: t.state, due_date: t.due_date, step: t.step, closed_reason: t.closed_reason };
      });
      return res.status(200).json({ success: true, today, from: request.from, to: request.to, person: who, rows });
    }

    if (request.action === 'leadComments') {
      if (!isAdmin) throw new HttpError(403, 'Only an admin can see this');
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      const history = await select('ats_lead_events', 'at,by_name,detail', [{ col: 'kind', op: 'eq', value: 'comment' }, { col: 'row_id', op: 'eq', value: request.leadId }], [{ col: 'at', ascending: false }], 200);
      return res.status(200).json({ success: true, history: history.map(h => ({ at: h.at, by: h.by_name || '', text: h.detail || '' })) });
    }

    if (request.action === 'open') {
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canSee(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      // a lead on hold is not anyone's task yet: looking at it is not call activity
      if (task.state !== 'held') await logEvent([{ lead_id: task.lead_id, person: actorOf(me, task), kind: 'opened' }]);
      const history = await select('ats_lead_events', 'at,by_name,detail', [{ col: 'kind', op: 'eq', value: 'comment' }, { col: 'row_id', op: 'eq', value: request.leadId }], [{ col: 'at', ascending: false }], 30);
      const lead = (await select('ats', ATS_ROW_COLUMNS, [{ col: 'id', op: 'eq', value: request.leadId }], undefined, 1))[0] || {};
      const times = isAdmin ? (await timesOf([task]))[task.lead_id] || {} : undefined;
      // local time of the lead: only the country of the number (calling code, country, time zones), never the number itself
      return res.status(200).json({ success: true, task, lead: withoutPhone(lead), phoneCountry: phoneCountry(lead.PhoneNumber), newComments: lead['New Comments'] || '', ...(isAdmin ? { times } : {}), history: history.map(h => ({ at: h.at, by: h.by_name || '', text: h.detail || '' })) });
    }

    if (request.action === 'number') {
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canSee(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      const phone = (await select('ats', 'PhoneNumber', [{ col: 'id', op: 'eq', value: request.leadId }], undefined, 1))[0]?.PhoneNumber || '';
      if (task.state !== 'held') await logEvent([{ lead_id: task.lead_id, person: actorOf(me, task), kind: request.step === 'copy' ? 'copied' : 'previewed' }]);
      return res.status(200).json({ success: true, phone: String(phone) });
    }

    if (request.action === 'tracking') {
      if (!isAdmin) throw new HttpError(403, 'Only an admin can see this');
      const range = [{ col: 'at', op: 'gte', value: salesDayStart(request.from) }, { col: 'at', op: 'lt', value: salesDayStart(addDays(request.to, 1)) }, { col: 'kind', op: 'in', value: ['opened', 'previewed', 'copied', 'saved'] }];
      const events = await selectAll('task_events', 'at,lead_id,person,kind,detail,opened_at', request.person ? [...range, { col: 'person', op: 'eq', value: request.person }] : range, [{ col: 'id', ascending: true }]);
      const visits = trackingVisits(events).slice(0, 3000);
      const leads = await leadsOf([...new Set(visits.map(v => v.lead_id))]);
      const rows = visits.map(v => ({ ...v, name: leads[v.lead_id]?.['Full Name'] || '', reference: leads[v.lead_id]?.References || '', comment: leads[v.lead_id]?.['Latest Comments'] || '' }));
      return res.status(200).json({ success: true, today, from: request.from, to: request.to, person: request.person || null, rows });
    }

    // The person's own leads with every ATS column. An admin also gets when each lead was last opened, its number previewed and copied, and its comment saved.
    if (request.action === 'rows') {
      const person = isAdmin ? (request.person || me) : me;
      if (!person) throw new HttpError(400, 'Pick a person');
      const tasks = await selectAll('lead_tasks', 'lead_id,owner,pool,state,due_date,step,closed_reason,created_at,assigned_by', [{ col: 'owner', op: 'eq', value: person }, { col: 'state', op: 'neq', value: 'queued' }, { col: 'pool', op: 'neq', value: 'nurses' }], [{ col: 'lead_id', ascending: false }]);
      const ids = tasks.map(t => t.lead_id);
      const byId = {};
      for (const rows of await Promise.all(chunks(ids, 1000).map(part => select('ats', ROWS_COLUMNS + ',PhoneNumber', [{ col: 'id', op: 'in', value: part }], undefined, PAGE)))) for (const r of rows) byId[r.id] = r;
      const track = {};
      if (isAdmin) {
        const kinds = { opened: 'opened', previewed: 'previewed', copied: 'copied', saved: 'saved', emailed: 'emailed' };
        for (const part of chunks(ids, 500)) {
          for (const e of await select('task_events', 'at,lead_id,kind', [{ col: 'lead_id', op: 'in', value: part }, { col: 'kind', op: 'in', value: Object.keys(kinds) }], [{ col: 'id', ascending: true }], PAGE)) {
            const t = track[e.lead_id] || (track[e.lead_id] = {});
            t[kinds[e.kind]] = e.at;
          }
        }
      }
      const times = isAdmin ? await timesOf(tasks) : {};
      // The comment saved at each step (table lead_followups).
      const log = {};
      for (const part of chunks(ids, 500)) for (const r of await select('lead_followups', 'lead_id,first_contact,followup1,followup2,followup3,followup4', [{ col: 'lead_id', op: 'in', value: part }], undefined, PAGE)) log[r.lead_id] = r;
      return res.status(200).json({ success: true, person, today, rows: tasks.filter(t => byId[t.lead_id]).map(t => ({ task: t, lead: withoutPhone(byId[t.lead_id]), location: phoneCountry(byId[t.lead_id].PhoneNumber), log: log[t.lead_id] || {}, ...(isAdmin ? { track: track[t.lead_id] || {}, times: times[t.lead_id] || {} } : {}) })) });
    }

    if (request.action === 'edit') {
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canAct(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      await writeCell(member, request.leadId, request.column, request.value, request.expected);
      await logEvent([{ lead_id: task.lead_id, person: actorOf(me, task), kind: 'edited', detail: request.column }]);
      return res.status(200).json({ success: true });
    }

    if (request.action === 'emailInfo') {
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canAct(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      const plan = await emailPlan(request.leadId);
      return res.status(200).json({ success: true, to: plan.to, template: { id: plan.template.id, name: plan.template.name, subject: plan.template.subject }, sent: plan.forLead, sameAddress: plan.forAddress });
    }

    if (request.action === 'emailSend') {
      rateLimit(`tasks-mail:${member.id}`, 30, 60_000);
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canAct(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      const plan = await emailPlan(request.leadId);
      if (!plan.to) throw new HttpError(400, 'This lead has no email address');
      if (plan.forLead) throw new HttpError(409, 'An email was already sent for this lead');
      if (plan.forAddress) throw new HttpError(409, `${plan.to} was already emailed by ${plan.forAddress.person} on ${istDayOf(Date.parse(plan.forAddress.at))}`);
      const smtp = parseSmtp(await getSetting(KEY_SMTP));
      const out = await sendSalesMail(smtp, { to: plan.to, ...renderEmail(plan.template) });
      const actor = actorOf(me, task);
      const at = istIso();
      try {
        await logEvent([{ at, lead_id: task.lead_id, person: actor, kind: 'emailed', detail: JSON.stringify({ to: plan.to, template: plan.template.id, name: plan.template.name, subject: plan.template.subject, body: plan.template.body, via: out.via }) }]);
      } catch (e) { console.error('The sent email could not be logged:', e?.message); }
      try {
        const mail = renderEmail(plan.template);
        await run({ op: 'insert', table: 'dk_email_messages', values: [{ thread_id: `sales-${task.lead_id}`, direction: 'outbound', folder: 'sent', sender_email: smtp.user, sender_name: smtp.fromName, recipient_email: plan.to, recipient_name: plan.lead['Full Name'] || '', subject: mail.subject, body_html: mail.html, body_text: mail.text, contact_name: plan.lead['Full Name'] || '', is_read: true, message_id: out.messageId || `sales-${task.lead_id}-${Date.now()}@orbit`, date: at }], returning: false });
      } catch (e) { console.error('The sent email could not be added to the Sent folder:', e?.message); }
      return res.status(200).json({ success: true, sent: { at, person: actor, to: plan.to, lead_id: task.lead_id } });
    }

    if (request.action === 'emails') {
      const who = isAdmin ? request.person : me;
      const filters = [{ col: 'kind', op: 'eq', value: 'emailed' }, { col: 'at', op: 'gte', value: salesDayStart(request.from) }, { col: 'at', op: 'lt', value: salesDayStart(addDays(request.to, 1)) }, ...(who ? [{ col: 'person', op: 'eq', value: who }] : [])];
      const events = await select('task_events', 'at,lead_id,person,detail', filters, [{ col: 'id', ascending: false }], 2000);
      const leads = await leadsOf([...new Set(events.map(e => e.lead_id))]);
      // The text of the message is kept with each send; sends from before that was kept show the template they used.
      const templates = await getTemplates();
      return res.status(200).json({ success: true, today, from: request.from, to: request.to, person: who || null, rows: events.map(e => { const d = parseJson(e.detail); return { at: e.at, lead_id: e.lead_id, person: e.person, to: d.to || '', template: d.name || d.template || '', subject: d.subject || '', body: d.body || templates.find(t => t.id === d.template)?.body || '', bodyIsCurrent: !d.body, name: leads[e.lead_id]?.['Full Name'] || '', reference: leads[e.lead_id]?.References || '', position: leads[e.lead_id]?.Position || '' }; }) });
    }

    if (request.action === 'emailSettings') {
      if (request.op === 'save') {
        if (request.smtp) {
          const { password, ...fields } = request.smtp;
          const merged = { ...parseSmtp(await getSetting(KEY_SMTP)), ...fields };
          if (password) merged.passEnc = encryptSecret(password);
          await setSetting(KEY_SMTP, JSON.stringify(merged), 'Sales team email mailbox (the password is stored encrypted)');
        }
        if (request.templates) await setSetting(KEY_TEMPLATES, JSON.stringify(request.templates), 'Sales team email templates');
      }
      return res.status(200).json({ success: true, smtp: publicSmtp(parseSmtp(await getSetting(KEY_SMTP))), templates: await getTemplates() });
    }

    if (request.action === 'save') {
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canAct(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      if (task.state !== 'active') throw new HttpError(409, 'This lead is not an open task');
      const holidays = await loadHolidays();
      const canSchedule = ['other', 'not_responding'].includes(request.kind) || keepsPositiveOpen(task, request.kind);
      let next;
      try { next = decide(task, { kind: request.kind, date: canSchedule ? request.date : undefined }, { today, holidays }); } catch (e) { throw new HttpError(400, e.message); }
      const actor = actorOf(me, task);
      const leadFilter = { col: 'lead_id', op: 'eq', value: request.leadId };
      const [ats, opened, previous] = await Promise.all([
        select('ats', 'Top Priority', [{ col: 'id', op: 'eq', value: request.leadId }], undefined, 1),
        select('task_events', 'at', [leadFilter, { col: 'person', op: 'eq', value: actor }, { col: 'kind', op: 'eq', value: 'opened' }], [{ col: 'id', ascending: false }], 1),
        select('task_events', 'kind,detail', [leadFilter, { col: 'kind', op: 'in', value: ['saved', 'reopened'] }], [{ col: 'id', ascending: false }], 1)
      ]);
      const comment = commentTextFor(request.kind, request.text);
      await writeComment(member, request.leadId, comment, request.current);
      const at = istIso();
      const converted = request.kind === 'converted' ? { converted_at: at, converted_by: actor === 'Admin' ? (member.name || member.email) : actor, converted_note: request.text || null } : {};
      const filters = [leadFilter, { col: 'owner', op: 'eq', value: task.owner }, { col: 'step', op: 'eq', value: task.step }, { col: 'state', op: 'eq', value: 'active' }];
      if (task.updated_at) filters.push({ col: 'updated_at', op: 'eq', value: task.updated_at });
      const saved = await run({ op: 'update', table: 'lead_tasks', values: { ...next, ...converted, updated_at: at }, filters });
      if (!saved.length) throw new HttpError(409, 'This task changed. Refresh it before saving another comment.');
      const preceding = previous[0]?.kind === 'reopened' ? { outcome: 'reopened' } : previous[0] && decodeCall(previous[0].detail);
      const call = {
        outcome: request.kind, comment, phase: preceding || task.step > 0 ? 'followup' : 'first',
        dueDay: scheduledFollowup(task, preceding)
      };
      const event = { at, lead_id: request.leadId, person: actor, kind: 'saved', detail: JSON.stringify(call), opened_at: opened[0]?.at || null };
      await logEvent([event, ...(filled(ats[0]?.['Top Priority']) ? [{ lead_id: request.leadId, person: actor, kind: 'priority', detail: 'saved' }] : [])]);
      await appendFollowup(request.leadId, task, comment).catch(e => console.error('comment log failed', e?.message));
      // The lead has been worked: its Top Priority mark ends now, even when the comment text did not change (the database clears the mark only when it does).
      await run({ op: 'update', table: 'ats', values: { 'Top Priority': '' }, filters: [{ col: 'id', op: 'eq', value: request.leadId }, { col: 'Top Priority', op: 'neq', value: '' }], returning: false }).catch(() => {});
      return res.status(200).json({ success: true, task: saved[0], event });
    }

    // The customers: leads whose task ended with Converted. A sales person sees the customers of their own side (Marketing for Vivek, Migration for Deeksha and Harry), an admin sees all.
    if (request.action === 'customers') {
      const scope = restrictedScope(member);
      const people = scope === 'marketing' ? ['Vivek'] : scope === 'migration' ? ['Deeksha', 'Harry'] : PEOPLE;
      const tasks = await selectAll('lead_tasks', 'lead_id,owner,pool,created_at,converted_at,converted_by,converted_note,updated_at', [{ col: 'closed_reason', op: 'eq', value: 'converted' }], [{ col: 'converted_at', ascending: false }]);
      const leads = await leadsOf(tasks.map(t => t.lead_id));
      const count = (filters) => callData({ op: 'query', request: { op: 'select', table: 'lead_tasks', columns: 'lead_id', filters, limit: 1, count: true } }).then(d => Number(d?.count || 0));
      const totals = await Promise.all(people.map(p => count([{ col: 'owner', op: 'eq', value: p }, { col: 'state', op: 'neq', value: 'queued' }, { col: 'pool', op: 'neq', value: 'nurses' }])));
      const rows = tasks.filter(t => leads[t.lead_id] && (!scope || scopeOfReference(leads[t.lead_id].References) === scope)).map(t => {
        const lead = leads[t.lead_id];
        // The day the lead came: a new lead's task starts at its arrival; for older leads the Date column is the best there is.
        const came = (['new', 'positive'].includes(t.pool) ? salesDayOf(Date.parse(t.created_at)) : parseLeadDate(lead.Date)) || null;
        return { lead_id: t.lead_id, name: lead['Full Name'] || '', reference: lead.References || '', position: lead.Position || '', owner: t.owner, converted_by: t.converted_by || t.owner, converted_at: t.converted_at || t.updated_at, note: t.converted_note || '', location: phoneCountry(lead.PhoneNumber), came };
      });
      return res.status(200).json({ success: true, today, scope: scope || 'all', people, leadsByPerson: Object.fromEntries(people.map((p, i) => [p, totals[i]])), rows });
    }

    // "Add more": the person finished today's older leads and asks for another batch (the same size as the daily feed).
    if (request.action === 'more') {
      const target = isAdmin ? (request.person || me) : me;
      if (!target) throw new HttpError(400, 'Pick a person');
      if (['Deeksha', 'Harry'].includes(target)) throw new HttpError(409, 'Migration backlog leads are assigned automatically, up to 10 per working day.');
      const setting = await getSetting(KEY_DRIP);
      const perDay = setting === null ? DEFAULT_DRIP_PER_DAY : Number(setting);
      const next = await select('lead_tasks', 'lead_id', [{ col: 'owner', op: 'eq', value: target }, { col: 'pool', op: 'eq', value: 'existing' }, { col: 'state', op: 'eq', value: 'queued' }], [{ col: 'lead_id', ascending: false }], perDay);
      if (next.length) {
        const ids = next.map(r => r.lead_id);
        await run({ op: 'update', table: 'lead_tasks', values: { state: 'active', due_date: today, updated_at: istIso() }, filters: [{ col: 'lead_id', op: 'in', value: ids }, { col: 'state', op: 'eq', value: 'queued' }], returning: false });
        await logEvent([{ lead_id: ids[0], person: target, kind: 'fed', detail: `${ids.length} more, asked for` }]);
      }
      return res.status(200).json({ success: true, added: next.length });
    }

    if (request.action === 'assign') {
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canAct(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      if (task.owner === request.to) throw new HttpError(400, `This lead is already with ${request.to}`);
      const result = await handOverTask(task, { to: request.to, member, me, today, holidays: await loadHolidays() });
      return res.status(200).json({ success: true, ...result });
    }

    if (request.action === 'assignMany') {
      if (request.tab && !isAdmin) throw new HttpError(403, 'Only admins can choose an assignment tab');
      const holidays = await loadHolidays();
      const result = await assignMany(request.leadIds, { to: request.to, member, me, today, holidays, tab: request.tab });
      return res.status(200).json({ success: true, ...result });
    }

    // A closed lead (Positive, dead, closed, finished) is opened again: it is an open task of its owner, due today. A lead that finished its four followups starts again from the first contact.
    if (request.action === 'reopen') {
      const task = await taskOf(request.leadId);
      if (!task) throw new HttpError(404, 'This lead has no task');
      if (!canAct(member, me, task)) throw new HttpError(403, 'This lead belongs to someone else');
      if (task.state !== 'closed') throw new HttpError(409, 'This lead is already open');
      const holidays = await loadHolidays();
      const values = { state: 'active', closed_reason: null, due_date: nextWorkingDay(today, holidays), step: task.closed_reason === 'finished' ? 0 : task.step, updated_at: istIso() };
      const done = await run({ op: 'update', table: 'lead_tasks', values, filters: [{ col: 'lead_id', op: 'eq', value: request.leadId }, { col: 'state', op: 'eq', value: 'closed' }] });
      if (!done.length) throw new HttpError(409, 'This lead just changed. Open it again and try once more');
      await logEvent([{ lead_id: request.leadId, person: actorOf(me, task), kind: 'reopened', detail: task.closed_reason || '' }]);
      return res.status(200).json({ success: true, task: done[0] });
    }

    if (request.action === 'leaves') {
      let leaves = await readLeaves();
      if (request.op !== 'list') {
        const mine = (person) => isAdmin || person === me;
        if (request.op === 'add') {
          if (!mine(request.person)) throw new HttpError(403, 'You can only add your own leave');
          leaves = [...leaves, { id: Math.random().toString(36).slice(2, 10), person: request.person, from: request.from, to: request.to, by: member.name || member.email }];
        } else {
          const hit = leaves.find(l => l.id === request.id);
          if (!hit) throw new HttpError(404, 'This leave was already removed');
          if (!mine(hit.person)) throw new HttpError(403, 'You can only remove your own leave');
          leaves = leaves.filter(l => l.id !== request.id);
        }
        leaves = leaves.filter(l => l.to >= addDays(today, -60)); // old leaves drop off
        await writeLeaves(leaves);
        await syncLeaves(calendarToday, leaves); // takes effect at once
      }
      return res.status(200).json({ success: true, today, leaves: leaves.sort((a, b) => a.from.localeCompare(b.from)) });
    }

    if (request.action === 'holiday') {
      if (request.op === 'add') await run({ op: 'upsert', table: 'work_holidays', values: [{ day: request.day, name: request.name }], onConflict: 'day', returning: false });
      else await run({ op: 'delete', table: 'work_holidays', filters: [{ col: 'day', op: 'eq', value: request.day }], returning: false });
      // A followup already set for a day that is now off moves to the next working day.
      const holidays = await loadHolidays();
      if (request.op === 'add') await run({ op: 'update', table: 'lead_tasks', values: { due_date: nextWorkingDay(request.day, holidays), updated_at: istIso() }, filters: [{ col: 'due_date', op: 'eq', value: request.day }, { col: 'state', op: 'eq', value: 'active' }], returning: false });
      return res.status(200).json({ success: true, holidayRows: await select('work_holidays', 'day,name', [], [{ col: 'day', ascending: true }]) });
    }

    if (request.action === 'settings') {
      if (request.dripPerDay !== undefined) await setSetting(KEY_DRIP, request.dripPerDay, 'Sales tasks: older leads fed in per person per working day');
      if (request.nursesVisible !== undefined) await setSetting(KEY_NURSES, request.nursesVisible ? 'true' : 'false', 'Sales tasks: show the Nurses list to Deeksha');
      return res.status(200).json({ success: true, dripPerDay: request.dripPerDay, nursesVisible: request.nursesVisible });
    }

    // summary
    const range = [{ col: 'at', op: 'gte', value: salesDayStart(request.from) }, { col: 'at', op: 'lt', value: salesDayStart(addDays(request.to, 1)) }];
    // Everyone's numbers for an admin; one person's (their own, or the one an admin picks) otherwise.
    const who = isAdmin ? request.person : me;
    const [tasks, events] = await Promise.all([
      selectAll('lead_tasks', 'lead_id,owner,pool,state,due_date,step,closed_reason,created_at,assigned_by', who ? [{ col: 'owner', op: 'eq', value: who }] : [], [{ col: 'lead_id', ascending: true }]),
      selectAll('task_events', 'at,lead_id,person,kind,detail,opened_at', who ? [...range, { col: 'person', op: 'eq', value: who }] : range, [{ col: 'id', ascending: true }])
    ]);
    const hot = new Set((await selectAll('ats', 'id,Top Priority', [{ col: 'Top Priority', op: 'neq', value: '' }], [{ col: 'id', ascending: true }])).filter(r => filled(r['Top Priority'])).map(r => String(r.id)));
    const full = summarizeTasks(tasks, events, { today, from: request.from, to: request.to, holidays: await loadHolidays(), priority: hot });
    const summary = who ? { [who]: isAdmin ? full[who] : countsOnly(full[who]), daily: full.daily.map(d => ({ day: d.day, [who]: d[who] })) } : full;
    // The leads the person saved a comment on in the period (the ones counted above), newest first: the whole row of the Leads tab, the comment log,
    // and when and what was last chosen.
    let worked;
    if (who) {
      const nurse = new Set(tasks.filter(t => t.pool === 'nurses').map(t => String(t.lead_id)));
      const saved = withoutPriority(events.filter(e => !nurse.has(String(e.lead_id))), hot).filter(e => e.kind === 'saved').reverse();
      const latest = new Map();
      for (const e of saved) if (!latest.has(e.lead_id)) latest.set(e.lead_id, { at: e.at, choice: decodeCall(e.detail).outcome, saves: 0 });
      for (const e of saved) latest.get(e.lead_id).saves += 1;
      const ids = [...latest.keys()].slice(0, 3000);
      const taskOfLead = new Map(tasks.map(t => [t.lead_id, t]));
      const byId = {};
      for (const part of chunks(ids, 1000)) for (const r of await select('ats', ROWS_COLUMNS, [{ col: 'id', op: 'in', value: part }], undefined, PAGE)) byId[r.id] = r;
      const log = {};
      for (const part of chunks(ids, 500)) for (const r of await select('lead_followups', 'lead_id,first_contact,followup1,followup2,followup3,followup4', [{ col: 'lead_id', op: 'in', value: part }], undefined, PAGE)) log[r.lead_id] = r;
      worked = ids.filter(id => byId[id] && taskOfLead.get(id)).map(id => ({ ...latest.get(id), lead_id: id, task: taskOfLead.get(id), lead: byId[id], log: log[id] || {} }));
    }
    return res.status(200).json({ success: true, today, from: request.from, to: request.to, person: who || null, summary, ...(worked ? { worked } : {}) });
  } catch (err) {
    return sendError(res, err);
  }
}
