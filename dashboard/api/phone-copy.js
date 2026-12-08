import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';

// Phone-number copy tracking in the ATS sheets.
//   log    any team member: "I copied the phone number of this row" (the person comes from the session, never from the browser)
//   status admins only: for each row, who copied it last and how long it took to change its Latest Comments afterwards
const STATUS_DAYS = 60;

const tableName = (table) => {
  const t = table ?? 'ats';
  if (typeof t !== 'string' || !/^[a-z0-9_]{1,63}$/.test(t) || t.startsWith('report_')) throw new HttpError(400, 'Unknown sheet');
  return t;
};

export function validateCopyRequest(body) {
  const { action } = body || {};
  if (action === 'status') return { action, table: tableName(body.table) };
  if (action === 'log') {
    const { id, phone } = body;
    if (!Number.isInteger(id) || id < 2 || id > 10_000_000) throw new HttpError(400, 'Invalid row');
    if (typeof phone !== 'string' || phone.length > 60) throw new HttpError(400, 'Invalid phone number');
    return { action, table: tableName(body.table), id, phone: phone.trim() };
  }
  if (action === 'row') {
    const { id } = body;
    if (!Number.isInteger(id) || id < 2 || id > 10_000_000) throw new HttpError(400, 'Invalid row');
    return { action, table: tableName(body.table), id };
  }
  throw new HttpError(400, 'Unknown action');
}

// Who last updated a lead: the newest of its edits (the dashboard's edit log: person, column) and its comment changes (the lead events).
// Both lists are newest first. Result: { by, what, at } or null when nothing was recorded. A comment change nobody is named for came from the Google Sheet or a workflow.
export function summarizeActivity(edits, comments) {
  const items = [];
  if (edits[0]) items.push({ by: edits[0].user_name || edits[0].user_email || 'Someone', what: edits[0].column_name || 'the row', at: edits[0].at });
  if (comments[0]) items.push({ by: comments[0].by_name || 'Google Sheet or a workflow', what: 'Latest Comments', at: comments[0].at });
  items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return items[0] || null;
}

// copies / edits are newest first. Result: { [rowId]: { by, at, commentAt } } for the rows that were copied.
// commentAt is the first Latest Comments change by anyone after the latest copy, or null when there is none yet.
export function summarizeCopies(copies, edits) {
  const out = {};
  for (const c of copies) {
    const key = String(c.row_id);
    if (out[key]) continue; // newest copy per row
    out[key] = { by: c.user_name || c.user_email || 'Someone', at: c.at, commentAt: null };
  }
  for (const e of [...edits].reverse()) { // oldest first, so the first edit after the copy wins
    const hit = out[String(e.row_id)];
    if (hit && !hit.commentAt && Date.parse(e.at) > Date.parse(hit.at)) hit.commentAt = e.at;
  }
  return out;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, undefined, { allowCustom: true });
    rateLimit(`copy:${member.id}`, 240, 60_000);
    const request = validateCopyRequest(req.body);

    if (request.action === 'log') {
      await callData({ op: 'query', request: { op: 'insert', table: 'ats_phone_copies', returning: false, values: {
        table_name: request.table, row_id: request.id, phone: request.phone, user_id: member.id, user_email: member.email, user_name: member.name || ''
      } } });
      return res.status(200).json({ success: true });
    }

    if (member.role !== 'admin') throw new HttpError(403, 'Only an admin can see this');
    if (request.action === 'row') {
      const [editsData, commentsData] = await Promise.all([
        callData({ op: 'query', request: { op: 'select', table: 'ats_edit_log', columns: 'at,user_name,user_email,column_name',
          filters: [{ col: 'table_name', op: 'eq', value: request.table }, { col: 'row_id', op: 'eq', value: request.id }], order: [{ col: 'at', ascending: false }], limit: 1 } }),
        callData({ op: 'query', request: { op: 'select', table: 'ats_lead_events', columns: 'at,by_name',
          filters: [{ col: 'row_id', op: 'eq', value: request.id }, { col: 'kind', op: 'eq', value: 'comment' }], order: [{ col: 'at', ascending: false }], limit: 1 } })
      ]);
      return res.status(200).json({ success: true, activity: summarizeActivity(editsData?.rows || [], commentsData?.rows || []) });
    }
    const since = new Date(Date.now() - STATUS_DAYS * 86_400_000).toISOString();
    const copiesData = await callData({ op: 'query', request: { op: 'select', table: 'ats_phone_copies', columns: 'row_id,at,user_name,user_email',
      filters: [{ col: 'table_name', op: 'eq', value: request.table }, { col: 'at', op: 'gte', value: since }], order: [{ col: 'at', ascending: false }], limit: 5000 } });
    const copies = copiesData?.rows || [];
    // The comment updates come from the lead events (the database trigger sees dashboard, Google Sheet and workflow changes alike).
    const edits = [];
    const ids = [...new Set(copies.map(c => String(c.row_id)))];
    for (let i = 0; i < ids.length; i += 1000) {
      const part = ids.slice(i, i + 1000);
      const editsData = await callData({ op: 'query', request: { op: 'select', table: 'ats_lead_events', columns: 'row_id,at',
        filters: [{ col: 'kind', op: 'eq', value: 'comment' }, { col: 'row_id', op: 'in', value: part }, { col: 'at', op: 'gte', value: since }], order: [{ col: 'at', ascending: false }], limit: 5000 } });
      edits.push(...(editsData?.rows || []));
    }
    edits.sort((x, y) => String(y.at).localeCompare(String(x.at)));
    return res.status(200).json({ success: true, rows: summarizeCopies(copies, edits), serverTime: new Date().toISOString() });
  } catch (err) {
    return sendError(res, err);
  }
}
