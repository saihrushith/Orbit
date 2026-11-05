import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';

// Sales analytics (admins only). The events come from a database trigger on the ATS table (vps-db/data-api/ats-lead-events.sql):
// one 'added' event per new ATS row and one 'comment' event (with the new comment text) per change of Latest Comments,
// whoever or whatever made it.
//   day    one IST day: its events, when the rows involved were added, every comment update of those rows, and the copies of that day
//   daily  the last days, counted per IST day
// Only leads under these References are counted: the ones a Leads -> ATS feed writes. Hand-entered or old References
// (Sales team, Orbit AU Website, AU University, LinkedIn, Naukri ...) stay out of the sales analytics.
export const COUNTED_REFERENCES = ['Migration Leads', 'Marketing Leads', 'Website Leads', 'Scania Leads', 'Toyota Leads', 'Organic Leads Migration'];
const IST_MS = 19_800_000;
const PAGE = 5000;
const CHUNK = 1000;
const MAX_DAYS = 120;
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

export const istDayOf = (iso) => IST_DAY.format(new Date(iso));
// [start, end) of an IST day as ISO times
export function istDayRange(day) {
  const [y, m, d] = day.split('-').map(Number);
  const start = Date.UTC(y, m - 1, d) - IST_MS;
  return { from: new Date(start).toISOString(), to: new Date(start + 86_400_000).toISOString() };
}

export function validateSalesRequest(body) {
  const { action } = body || {};
  if (action === 'day') {
    const day = body.day;
    const ok = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day; // rejects 2026-02-31
    if (!ok) throw new HttpError(400, 'Invalid day');
    return { action, day };
  }
  if (action === 'daily') {
    const days = body.days === undefined ? 30 : body.days;
    if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) throw new HttpError(400, 'Invalid number of days');
    return { action, days };
  }
  throw new HttpError(400, 'Unknown action');
}

// Newest day first: { day, added, comments, leads (leads with a comment update), copies } for every IST day with activity.
export function summarizeDaily(events, copies = []) {
  const byDay = new Map();
  const slot = (iso) => {
    const day = istDayOf(iso);
    if (!byDay.has(day)) byDay.set(day, { day, added: 0, comments: 0, touched: new Set(), copies: 0 });
    return byDay.get(day);
  };
  for (const e of events) {
    const d = slot(e.at);
    if (e.kind === 'added') d.added += 1;
    else if (e.kind === 'comment') { d.comments += 1; d.touched.add(String(e.row_id)); }
  }
  for (const c of copies) slot(c.at).copies += 1;
  return [...byDay.values()].map(({ touched, ...d }) => ({ ...d, leads: touched.size })).sort((a, b) => b.day.localeCompare(a.day));
}

const select = (table, columns, filters, order, limit = PAGE) => callData({ op: 'query', request: { op: 'select', table, columns, filters, order, limit } }).then(d => d?.rows || []);
// Ids (as strings) of the leads that count, with their Reference and Position.
const countedLeads = () => select('ats', 'id,References,Position', [{ col: 'References', op: 'in', value: COUNTED_REFERENCES }], [{ col: 'id', ascending: true }])
  .then(rows => new Set(rows.map(r => String(r.id))));
const chunks = (list) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req);
    if (member.role !== 'admin') throw new HttpError(403, 'Only an admin can see this');
    rateLimit(`sales:${member.id}`, 120, 60_000);
    const request = validateSalesRequest(req.body);

    const counted = await countedLeads();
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
      const copies = (await select('ats_phone_copies', 'row_id,at', [{ col: 'table_name', op: 'eq', value: 'ats' }, sinceFilter], [{ col: 'at', ascending: false }])).filter(isCounted);
      return res.status(200).json({ success: true, days: summarizeDaily(events, copies).slice(0, request.days), truncated });
    }

    const { from, to } = istDayRange(request.day);
    const range = [{ col: 'at', op: 'gte', value: from }, { col: 'at', op: 'lt', value: to }];
    const events = (await select('ats_lead_events', 'row_id,kind,at,by_name,estimated,detail', range, [{ col: 'at', ascending: true }])).filter(isCounted);
    const copies = (await select('ats_phone_copies', 'row_id,at,user_name,user_email', [{ col: 'table_name', op: 'eq', value: 'ats' }, ...range], [{ col: 'at', ascending: true }])).filter(isCounted);
    // Every dashboard edit of the day (any column): who changed what, for the per-person monitoring.
    const edits = (await select('ats_edit_log', 'row_id,at,user_name,user_email,column_name', [{ col: 'table_name', op: 'eq', value: 'ats' }, { col: 'action', op: 'eq', value: 'edit' }, ...range], [{ col: 'at', ascending: true }]))
      .filter(isCounted).map(e => ({ row_id: e.row_id, at: e.at, by: e.user_name || e.user_email || '', column: e.column_name }));
    const ids = [...new Set([...events, ...copies].map(e => String(e.row_id)))];
    const added = {};
    const history = {}; // every comment update of the rows on the board, oldest first
    for (const part of chunks(ids)) {
      const rows = await select('ats_lead_events', 'row_id,at,estimated', [{ col: 'kind', op: 'eq', value: 'added' }, { col: 'row_id', op: 'in', value: part }], [{ col: 'at', ascending: true }]);
      for (const r of rows) if (!added[r.row_id]) added[r.row_id] = { at: r.at, estimated: Boolean(r.estimated) };
      const comments = await select('ats_lead_events', 'row_id,at,by_name,detail', [{ col: 'kind', op: 'eq', value: 'comment' }, { col: 'row_id', op: 'in', value: part }], [{ col: 'at', ascending: true }]);
      for (const c of comments) (history[c.row_id] ||= []).push({ at: c.at, by: c.by_name || '', text: c.detail || '' });
    }
    return res.status(200).json({ success: true, day: request.day, events, copies, edits, added, history, truncated: events.length >= PAGE || copies.length >= PAGE || edits.length >= PAGE });
  } catch (err) {
    return sendError(res, err);
  }
}
