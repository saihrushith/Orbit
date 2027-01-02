import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';
import { handleSalesforceEnquiries } from './_lib/salesforceEnquiries.js';
import { handleContent } from './_lib/contentStudio.js';
import { handleLinkedin } from './_lib/linkedin.js';
import { COUNTED_REFERENCES } from '../src/lib/salesReferences.js';
import { SALESFORCE_ONLY_ROLE, hasPortal, isCustom } from '../src/lib/portalAccess.js';
import { scopeOfReference } from '../src/lib/atsScope.js';

// Sales analytics (admins only). The events come from a database trigger on the ATS table (vps-db/data-api/ats-lead-events.sql):
// one 'added' event per new ATS row and one 'comment' event (with the new comment text) per change of Latest Comments,
// whoever or whatever made it.
//   day    one IST day, or a run of days (day .. to): its events, when the rows involved were added, every comment update of those rows and the dashboard edits
//   daily  the last days, counted per IST day
// Only leads under COUNTED_REFERENCES (src/lib/salesReferences.js) are counted.
export { COUNTED_REFERENCES };
const IST_MS = 19_800_000;
const PAGE = 5000;
const CHUNK = 1000;
const MAX_DAYS = 120;
const MAX_RANGE_DAYS = 31; // one request may cover up to a month
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

export const istDayOf = (iso) => IST_DAY.format(new Date(iso));
// [start, end) of an IST day as ISO times
export function istDayRange(day) {
  const [y, m, d] = day.split('-').map(Number);
  const start = Date.UTC(y, m - 1, d) - IST_MS;
  return { from: new Date(start).toISOString(), to: new Date(start + 86_400_000).toISOString() };
}

const isDay = (day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day; // rejects 2026-02-31

// The marketing / migration dashboards count only their own leads (by Reference, src/lib/atsScope.js); no scope counts them all.
function validScope(scope) {
  if (scope === undefined) return undefined;
  if (scope !== 'marketing' && scope !== 'migration') throw new HttpError(400, 'Invalid dashboard');
  return scope;
}

export function validateSalesRequest(body) {
  const { action } = body || {};
  if (action === 'day') {
    const { day } = body;
    if (!isDay(day)) throw new HttpError(400, 'Invalid day');
    const to = body.to === undefined ? day : body.to;
    if (!isDay(to) || to < day) throw new HttpError(400, 'Invalid day');
    if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000 >= MAX_RANGE_DAYS) throw new HttpError(400, `Pick at most ${MAX_RANGE_DAYS} days`);
    return { action, day, to, scope: validScope(body.scope) };
  }
  if (action === 'daily') {
    const days = body.days === undefined ? 30 : body.days;
    if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) throw new HttpError(400, 'Invalid number of days');
    return { action, days, scope: validScope(body.scope) };
  }
  throw new HttpError(400, 'Unknown action');
}

// Newest day first: { day, added, comments, leads (leads with a comment update) } for every IST day with activity.
export function summarizeDaily(events) {
  const byDay = new Map();
  const slot = (iso) => {
    const day = istDayOf(iso);
    if (!byDay.has(day)) byDay.set(day, { day, added: 0, comments: 0, touched: new Set() });
    return byDay.get(day);
  };
  for (const e of events) {
    const d = slot(e.at);
    if (e.kind === 'added') d.added += 1;
    else if (e.kind === 'comment') { d.comments += 1; d.touched.add(String(e.row_id)); }
  }
  return [...byDay.values()].map(({ touched, ...d }) => ({ ...d, leads: touched.size })).sort((a, b) => b.day.localeCompare(a.day));
}

const select = (table, columns, filters, order, limit = PAGE) => callData({ op: 'query', request: { op: 'select', table, columns, filters, order, limit } }).then(d => d?.rows || []);
// Ids (as strings) of the leads that count, with their Reference and Position.
const countedLeads = (scope) => select('ats', 'id,References,Position', [{ col: 'References', op: 'in', value: COUNTED_REFERENCES }], [{ col: 'id', ascending: true }])
  .then(rows => new Set(rows.filter(r => !scope || scopeOfReference(r.References) === scope).map(r => String(r.id))));
const chunks = (list) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const salesforce = req.body?.action === 'salesforce';
    const { member } = await requireTeamMember(req, salesforce ? ['admin', SALESFORCE_ONLY_ROLE] : ['admin'], { allowCustom: true });
    const needs = salesforce ? 'salesforce' : ['content', 'linkedin'].includes(req.body?.action) ? req.body.action : null;
    if (isCustom(member) && !hasPortal(member, needs)) throw new HttpError(403, 'This is not part of your access');
    rateLimit(`sales:${member.id}`, 120, 60_000);
    // The Content studio (social posts and blogs) shares this admin-only endpoint: the API folder is at the host's limit of 12 functions.
    if (req.body?.action === 'content') return res.status(200).json(await handleContent(req.body));
    if (req.body?.action === 'linkedin') {
      if (member.role !== 'admin' || member.recruiterDemo) throw new HttpError(403, 'LinkedIn Outreach requires admin access');
      return res.status(200).json(await handleLinkedin(req.body, member));
    }
    if (salesforce) return res.status(200).json(await handleSalesforceEnquiries(req.body));
    const request = validateSalesRequest(req.body);

    const counted = await countedLeads(request.scope);
    const isCounted = (e) => counted.has(String(e.row_id));

    if (request.action === 'daily') {
      const sinceFilter = { col: 'at', op: 'gte', value: new Date(Date.now() - (request.days + 1) * 86_400_000).toISOString() };
      let truncated = false;
      const events = [];
      for (const part of chunks([...counted])) {
        const rows = await select('ats_lead_events', 'row_id,at,kind', [sinceFilter, { col: 'row_id', op: 'in', value: part }], [{ col: 'at', ascending: false }]);
        truncated ||= rows.length >= PAGE;
        events.push(...rows);
      }
      return res.status(200).json({ success: true, days: summarizeDaily(events).slice(0, request.days), truncated });
    }

    const from = istDayRange(request.day).from;
    const to = istDayRange(request.to).to;
    const range = [{ col: 'at', op: 'gte', value: from }, { col: 'at', op: 'lt', value: to }];
    const events = (await select('ats_lead_events', 'row_id,kind,at,by_name,estimated,detail', range, [{ col: 'at', ascending: true }])).filter(isCounted);
    // Every dashboard edit of the period (any column): who changed what, for the status changes per person.
    const edits = (await select('ats_edit_log', 'row_id,at,user_name,user_email,column_name', [{ col: 'table_name', op: 'eq', value: 'ats' }, { col: 'action', op: 'eq', value: 'edit' }, ...range], [{ col: 'at', ascending: true }]))
      .filter(isCounted).map(e => ({ row_id: e.row_id, at: e.at, by: e.user_name || e.user_email || '', column: e.column_name }));
    const ids = [...new Set(events.map(e => String(e.row_id)))];
    const added = {};
    const history = {}; // every comment update of the rows on the board, oldest first
    for (const part of chunks(ids)) {
      const rows = await select('ats_lead_events', 'row_id,at,estimated', [{ col: 'kind', op: 'eq', value: 'added' }, { col: 'row_id', op: 'in', value: part }], [{ col: 'at', ascending: true }]);
      for (const r of rows) if (!added[r.row_id]) added[r.row_id] = { at: r.at, estimated: Boolean(r.estimated) };
      const comments = await select('ats_lead_events', 'row_id,at,by_name,detail', [{ col: 'kind', op: 'eq', value: 'comment' }, { col: 'row_id', op: 'in', value: part }], [{ col: 'at', ascending: true }]);
      for (const c of comments) (history[c.row_id] ||= []).push({ at: c.at, by: c.by_name || '', text: c.detail || '' });
    }
    return res.status(200).json({ success: true, day: request.day, to: request.to, events, edits, added, history, truncated: events.length >= PAGE || edits.length >= PAGE });
  } catch (err) {
    return sendError(res, err);
  }
}
