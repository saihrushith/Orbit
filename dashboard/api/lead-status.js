import { assertSameOrigin, HttpError, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';
import { LEAD_STATUS_COLUMN, LEAD_STATUSES } from '../src/lib/leadStage.js';

const ATS_FIELDS = 'id,Full Name,PhoneNumber,Position,References,Date';
const CHAT_FIELDS = 'id,name,phone,position,profession,ats_references,business_phone_label';
const AUDIT_FIELDS = 'id,at,row_id,user_name,old_value,new_value';
const DIGITS = value => String(value ?? '').replace(/\D/g, '');
const key = value => String(value ?? '').trim().toLowerCase();
const eq = (col, value) => ({ col, op: 'eq', value });
const inList = (col, value) => ({ col, op: 'in', value });
const order = (col, ascending = false) => ({ col, ascending });
const statuses = () => [eq('table_name', 'ats'), eq('column_name', LEAD_STATUS_COLUMN)];
const select = (table, columns, filters, sorting = [order('id')], limit = 500, offset = 0) =>
  callData({ op: 'query', request: { op: 'select', table, columns, filters, order: sorting, limit, offset } }).then(r => r.rows);
async function all(table, columns, filters, sorting) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const page = await select(table, columns, filters, sorting, 500, offset);
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
async function phoneRows(table, columns, column, raw) {
  const digits = DIGITS(raw);
  if (!digits) return [];
  const filter = digits.length >= 7
    ? { col: column, op: 'like', value: `%${[...digits].join('%')}%` }
    : inList(column, [...new Set([String(raw).trim(), digits, `+${digits}`])]);
  const rows = await all(table, columns, [filter]);
  return rows.filter(row => DIGITS(row[column]) === digits);
}

export function matchLead(rows, chat) {
  const phone = DIGITS(chat.phone);
  const candidates = rows.filter(row => phone && DIGITS(row.PhoneNumber) === phone);
  const position = key(chat.position || chat.profession);
  const source = key(chat.ats_references);
  const matches = candidates.filter(row => (!position || key(row.Position) === position) && (!source || key(row.References) === source));
  return matches.length === 1 ? matches[0] : candidates.length === 1 ? candidates[0] : null;
}

async function ats(member, request) {
  const url = (process.env.ORBIT_ATS_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-ats';
  const secret = (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();
  if (!secret) throw new HttpError(503, 'The ATS connection is not configured.');
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': secret },
      body: JSON.stringify({ ...request, table: 'ats', user: { id: member.id, email: member.email, name: member.name } }),
      signal: AbortSignal.timeout(25_000)
    });
  } catch {
    throw new HttpError(502, 'The ATS did not respond. Refresh the status before trying again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) throw new HttpError(response.status === 409 ? 409 : 502, data?.error || 'The ATS could not confirm the Lead Status.');
  return data;
}

async function matchChat(conversationId) {
  if (typeof conversationId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(conversationId)) throw new HttpError(400, 'Invalid conversation.');
  const [chat] = await select('conversations', CHAT_FIELDS, [eq('id', conversationId)], [order('id')], 1);
  if (!chat) throw new HttpError(404, 'Conversation not found.');
  if (!DIGITS(chat.phone)) throw new HttpError(409, 'This conversation needs a phone number before it can be linked to the ATS.');
  const candidates = await phoneRows('ats', ATS_FIELDS, 'PhoneNumber', chat.phone);
  const lead = matchLead(candidates, chat);
  if (!lead && candidates.length > 1) throw new HttpError(409, 'Multiple ATS rows match this phone. Open the correct row in ATS and set its Lead Status there.');
  return { chat, lead };
}

async function listLeads() {
  const changes = await all('ats_edit_log', AUDIT_FIELDS, statuses());
  const changesByLead = new Map();
  for (const change of changes) {
    const id = Number(change.row_id);
    const history = changesByLead.get(id) || [];
    history.push(change);
    changesByLead.set(id, history);
  }
  const ids = [...changesByLead].filter(([, events]) => LEAD_STATUSES.includes(events[0].new_value)).map(([id]) => id);
  const rows = [];
  for (let i = 0; i < ids.length; i += 200) {
    const batch = await select('ats', ATS_FIELDS, [inList('id', ids.slice(i, i + 200))]);
    for (const row of batch) {
      const changes = changesByLead.get(Number(row.id));
      const [change] = changes;
      rows.push({
        id: row.id, name: row['Full Name'], phone: row.PhoneNumber, position: row.Position, source: row.References,
        status: change.new_value, at: change.at, by: change.user_name,
        changes: changes.filter(e => LEAD_STATUSES.includes(e.new_value)).map(e => ({ at: e.at, status: e.new_value }))
      });
    }
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id);
}

async function history({ rowId, section, offset = 0 }) {
  if (!Number.isSafeInteger(rowId) || rowId < 2 || !Number.isSafeInteger(offset) || offset < 0 || !['status', 'ats', 'activity', 'chat'].includes(section)) throw new HttpError(400, 'Invalid history request.');
  const [lead] = await select('ats', ATS_FIELDS, [eq('id', rowId)], [order('id')], 1);
  const [latest] = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', rowId)], [order('id')], 1);
  if (!lead || !LEAD_STATUSES.includes(latest?.new_value)) throw new HttpError(404, 'This lead has no saved Lead Status.');
  const size = 30;
  let rows;
  if (section === 'status') rows = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', rowId)], [order('id')], size + 1, offset);
  else if (section === 'ats') rows = await select('ats_edit_log', AUDIT_FIELDS + ',column_name,action', [eq('table_name', 'ats'), eq('row_id', rowId)], [order('id')], size + 1, offset);
  else if (section === 'activity') rows = await select('task_events', 'id,at,person,kind,detail', [eq('lead_id', rowId), inList('kind', ['created', 'saved', 'assigned', 'reopened', 'emailed'])], [order('id')], size + 1, offset);
  else {
    const chats = await phoneRows('conversations', 'id,phone,business_phone_label', 'phone', lead.PhoneNumber);
    const ids = chats.map(c => c.id);
    rows = ids.length ? await select('messages', 'id,conversation_id,sender_type,sender_name,body,created_at', [inList('conversation_id', ids)], [order('created_at'), order('id')], size + 1, offset) : [];
    const label = new Map(chats.map(c => [c.id, c.business_phone_label]));
    rows = rows.map(r => ({ ...r, line: label.get(r.conversation_id) }));
  }
  return { rows: rows.slice(0, size), hasMore: rows.length > size };
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, ['admin']);
    rateLimit(`lead-status:${member.id}`, 100, 60_000);
    const body = req.body || {};
    if (body.action === 'list') return res.json({ rows: await listLeads() });
    if (body.action === 'history') return res.json(await history(body));
    if (!['get', 'set'].includes(body.action)) throw new HttpError(400, 'Unknown action.');
    if (body.action === 'set' && !LEAD_STATUSES.includes(body.status)) throw new HttpError(400, 'Choose Lead, Qualified Lead, or Opportunity.');
    let { chat, lead } = await matchChat(body.conversationId);
    if (body.action === 'get') {
      const [last] = lead ? await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', Number(lead.id))], [order('id')], 1) : [];
      return res.json({ status: LEAD_STATUSES.includes(last?.new_value) ? last.new_value : '' });
    }
    if (lead) {
      const expected = LEAD_STATUSES.includes(body.previous) ? body.previous : '';
      if (expected !== body.status) await ats(member, { action: 'update', id: Number(lead.id), column: LEAD_STATUS_COLUMN, value: body.status, expected });
      const [last] = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', Number(lead.id))], [order('id')], 1);
      if (last?.new_value !== body.status) throw new HttpError(409, 'The ATS could not confirm the saved status. Refresh the chat.');
      return res.json({ status: body.status, rowId: lead.id });
    }
    let snapshot = await ats(member, { action: 'load' });
    if (!snapshot.columns?.includes(LEAD_STATUS_COLUMN)) throw new HttpError(503, 'The Lead Status column is still syncing from Google Sheets.');
    if (!lead) {
      const candidates = (snapshot.rows || []).filter(r => DIGITS(r.PhoneNumber) === DIGITS(chat.phone));
      lead = matchLead(candidates, chat);
      if (!lead && candidates.length) throw new HttpError(409, 'Multiple ATS rows match this phone. Set the Lead Status on the correct ATS row.');
      if (!lead) {
        await ats(member, { action: 'append', rows: [{
          Date: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date()),
          'Full Name': chat.name || '', PhoneNumber: `+${DIGITS(chat.phone)}`,
          Position: chat.position || chat.profession || '', References: chat.ats_references || 'Migration Leads'
        }] });
        snapshot = await ats(member, { action: 'load' });
        lead = matchLead(snapshot.rows || [], chat);
        if (!lead) throw new HttpError(409, 'The new ATS row could not be matched. Refresh before trying again.');
      }
    }
    const current = (snapshot.rows || []).find(r => Number(r.id) === Number(lead.id));
    if (!current || DIGITS(current.PhoneNumber) !== DIGITS(chat.phone)) throw new HttpError(409, 'The ATS row changed. Refresh before trying again.');
    const expected = String(current[LEAD_STATUS_COLUMN] || '');
    if (expected !== body.status) {
      if (LEAD_STATUSES.includes(expected) && body.previous !== expected) throw new HttpError(409, `The ATS now shows ${expected}. Reopen the chat or update it directly in ATS.`);
      await ats(member, { action: 'update', id: Number(lead.id), column: LEAD_STATUS_COLUMN, value: body.status, expected });
    }
    const [last] = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', Number(lead.id))], [order('id')], 1);
    if (last?.new_value !== body.status) throw new HttpError(409, 'The ATS value exists without a matching saved change. Set the status from the ATS dashboard.');
    return res.json({ status: body.status, rowId: lead.id });
  } catch (error) {
    return sendError(res, error);
  }
}
