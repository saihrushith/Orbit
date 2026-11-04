import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';

// Sales analytics (admins only). The events come from a database trigger on the ATS table (vps-db/data-api/ats-lead-events.sql):
// one 'added' event per new ATS row and one 'comment' event (with the new comment text) per change of Latest Comments,
// whoever or whatever made it.
//   day    one IST day: its events, when the rows involved were added, every comment update of those rows, and the copies of that day
//   daily  the last days, counted per IST day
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

// Newest day first: { day, added, comments } for every IST day that has events.
export function summarizeDaily(events) {
  const byDay = new Map();
  for (const e of events) {
    const day = istDayOf(e.at);
    const d = byDay.get(day) || { day, added: 0, comments: 0 };
    if (e.kind === 'added') d.added += 1;
    else if (e.kind === 'comment') d.comments += 1;
    byDay.set(day, d);
  }
  return [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day));
}

const select = (table, columns, filters, order, limit = PAGE) => callData({ op: 'query', request: { op: 'select', table, columns, filters, order, limit } }).then(d => d?.rows || []);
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

    if (request.action === 'daily') {
      const since = new Date(Date.now() - (request.days + 1) * 86_400_000).toISOString();
      const events = await select('ats_lead_events', 'at,kind', [{ col: 'at', op: 'gte', value: since }], [{ col: 'at', ascending: false }]);
      return res.status(200).json({ success: true, days: summarizeDaily(events).slice(0, request.days), truncated: events.length >= PAGE });
    }

    const { from, to } = istDayRange(request.day);
    const range = [{ col: 'at', op: 'gte', value: from }, { col: 'at', op: 'lt', value: to }];
    const events = await select('ats_lead_events', 'row_id,kind,at,by_name,estimated,detail', range, [{ col: 'at', ascending: true }]);
    const copies = await select('ats_phone_copies', 'row_id,at,user_name,user_email', [{ col: 'table_name', op: 'eq', value: 'ats' }, ...range], [{ col: 'at', ascending: true }]);
    const ids = [...new Set([...events, ...copies].map(e => String(e.row_id)))];
    const added = {};
    const history = {}; // every comment update of the rows on the board, oldest first
    for (const part of chunks(ids)) {
      const rows = await select('ats_lead_events', 'row_id,at,estimated', [{ col: 'kind', op: 'eq', value: 'added' }, { col: 'row_id', op: 'in', value: part }], [{ col: 'at', ascending: true }]);
      for (const r of rows) if (!added[r.row_id]) added[r.row_id] = { at: r.at, estimated: Boolean(r.estimated) };
      const comments = await select('ats_lead_events', 'row_id,at,by_name,detail', [{ col: 'kind', op: 'eq', value: 'comment' }, { col: 'row_id', op: 'in', value: part }], [{ col: 'at', ascending: true }]);
      for (const c of comments) (history[c.row_id] ||= []).push({ at: c.at, by: c.by_name || '', text: c.detail || '' });
    }
    return res.status(200).json({ success: true, day: request.day, events, copies, added, history, truncated: events.length >= PAGE || copies.length >= PAGE });
  } catch (err) {
    return sendError(res, err);
  }
}
