import { assertSameOrigin, HttpError, rateLimit, requireTeamMember, sendError } from './server.js';
import { callData } from './orbitData.js';
import { LEAD_STATUS_COLUMN, LEAD_STATUSES } from '../../src/lib/leadStage.js';
import { PEOPLE } from '../../src/lib/taskRules.js';
import { assignAdminLead, taskOf } from '../tasks.js';

const ATS_FIELDS = 'id,Full Name,PhoneNumber,Position,References,Date';
const CHAT_FIELDS = 'id,name,phone,position,profession,ats_references,business_phone_label';
const ATS_PROFILE_FIELDS = ATS_FIELDS + ',Email,AlternateEmail,Region,Status,Assigned To,Screening Date,Candidate Follow-up Date,Category,Lead Relevancy,Qualified Lead,Sales Qualified Lead,Latest Comments,New Comments';
const CHAT_PROFILE_FIELDS = CHAT_FIELDS + ',email,alternate_email,region,current_country,current_city,qualification,experience_years,current_visa,visa_expiry,skills_assessment,registration_status,registration_eta,english_test_type,english_scores,english_eta,relocation_preference,meeting_time_melbourne,recruiter_notes,latest_comments,new_comments';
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
async function phoneRows(table, columns, column, raw, filters = [], sorting) {
  const digits = DIGITS(raw);
  if (!digits) return [];
  const filter = digits.length >= 7
    ? { col: column, op: 'like', value: `%${[...digits].join('%')}%` }
    : inList(column, [...new Set([String(raw).trim(), digits, `+${digits}`])]);
  const rows = await all(table, columns, [filter, ...filters], sorting);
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
    throw new HttpError(502, 'The ATS did not respond. Refresh the lead before trying again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) throw new HttpError(response.status === 409 ? 409 : 502, data?.error || 'The ATS could not confirm the request.');
  return data;
}

async function matchChat(conversationId) {
  if (typeof conversationId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(conversationId)) throw new HttpError(400, 'Invalid conversation.');
  const [chat] = await select('conversations', CHAT_FIELDS, [eq('id', conversationId)], [order('id')], 1);
  if (!chat) throw new HttpError(404, 'Conversation not found.');
  if (!DIGITS(chat.phone)) throw new HttpError(409, 'This conversation needs a phone number before it can be linked to the ATS.');
  const candidates = await phoneRows('ats', ATS_FIELDS, 'PhoneNumber', chat.phone);
  const lead = matchLead(candidates, chat);
  if (!lead && candidates.length > 1) throw new HttpError(409, 'Multiple ATS rows match this phone. Open the correct row in ATS.');
  return { chat, lead };
}

async function ensureChatLead(member, chat, { requireStatusColumn = false } = {}) {
  let snapshot = await ats(member, { action: 'load' });
  if (requireStatusColumn && !snapshot.columns?.includes(LEAD_STATUS_COLUMN)) throw new HttpError(503, 'The Lead Status column is still syncing from Google Sheets.');
  const candidates = (snapshot.rows || []).filter(row => DIGITS(row.PhoneNumber) === DIGITS(chat.phone));
  const existing = matchLead(candidates, chat);
  if (existing) return existing;
  if (candidates.length) throw new HttpError(409, 'Multiple ATS rows match this phone. Open the correct row in ATS.');
  await ats(member, { action: 'append', rows: [{
    Date: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date()),
    'Full Name': chat.name || '', PhoneNumber: `+${DIGITS(chat.phone)}`,
    Position: chat.position || chat.profession || '', References: chat.ats_references || 'Migration Leads'
  }] });
  snapshot = await ats(member, { action: 'load' });
  const created = matchLead(snapshot.rows || [], chat);
  if (!created) throw new HttpError(409, 'The new ATS row could not be matched. Refresh before trying again.');
  return created;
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

async function classifiedLead(rowId, columns = ATS_FIELDS) {
  if (!Number.isSafeInteger(rowId) || rowId < 2) throw new HttpError(400, 'Invalid lead.');
  const [[lead], [latest]] = await Promise.all([
    select('ats', columns, [eq('id', rowId)], [order('id')], 1),
    select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', rowId)], [order('id')], 1)
  ]);
  if (!lead || !LEAD_STATUSES.includes(latest?.new_value)) throw new HttpError(404, 'This lead has no saved Lead Status.');
  return { lead, latest };
}

async function linkedChats(lead, columns, sorting) {
  const [candidates, chats] = await Promise.all([
    phoneRows('ats', ATS_FIELDS, 'PhoneNumber', lead.PhoneNumber),
    phoneRows('conversations', columns, 'phone', lead.PhoneNumber, [], sorting)
  ]);
  return chats.filter(chat => Number(matchLead(candidates, chat)?.id) === Number(lead.id));
}

async function profile(rowId) {
  const { lead, latest } = await classifiedLead(rowId, ATS_PROFILE_FIELDS);
  const [[task], [notes], chats] = await Promise.all([
    select('lead_tasks', 'owner,due_date', [eq('lead_id', rowId)], [order('lead_id')], 1),
    select('lead_followups', 'first_contact,followup1,followup2,followup3,followup4', [eq('lead_id', rowId)], [order('lead_id')], 1),
    linkedChats(lead, CHAT_PROFILE_FIELDS, [order('updated_at'), order('id')])
  ]);
  return { lead, status: latest.new_value, task, notes, chat: chats[0] };
}

async function history({ rowId, section, offset = 0 }) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !['status', 'ats', 'activity', 'calls', 'chat', 'comments'].includes(section)) throw new HttpError(400, 'Invalid history request.');
  const { lead } = await classifiedLead(rowId);
  const size = 30;
  let rows;
  if (section === 'status') rows = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', rowId)], [order('id')], size + 1, offset);
  else if (section === 'ats') rows = await select('ats_edit_log', AUDIT_FIELDS + ',column_name,action', [eq('table_name', 'ats'), eq('row_id', rowId)], [order('id')], size + 1, offset);
  else if (section === 'comments') rows = await select('ats_lead_events', 'id,at,by_name,detail', [eq('row_id', rowId), eq('kind', 'comment')], [order('at'), order('id')], size + 1, offset);
  else if (section === 'activity') rows = await select('task_events', 'id,at,person,kind,detail', [eq('lead_id', rowId), inList('kind', ['created', 'saved', 'assigned', 'reopened', 'emailed'])], [order('id')], size + 1, offset);
  else if (section === 'calls') {
    const calls = await phoneRows('track_events', 'id,phone,person_name,kind,direction,started_at,duration_sec,missed', 'phone', lead.PhoneNumber,
      [eq('phone9', DIGITS(lead.PhoneNumber).slice(-9)), inList('kind', ['call', 'whatsapp_call'])], [order('started_at'), order('id')]);
    rows = calls.slice(offset, offset + size + 1);
  } else {
    const chats = await linkedChats(lead, CHAT_FIELDS);
    const ids = chats.map(c => c.id);
    rows = ids.length ? await select('messages', 'id,conversation_id,sender_type,sender_name,body,created_at', [inList('conversation_id', ids)], [order('created_at'), order('id')], size + 1, offset) : [];
    const label = new Map(chats.map(c => [c.id, c.business_phone_label]));
    rows = rows.map(r => ({ ...r, line: label.get(r.conversation_id) }));
  }
  return { rows: rows.slice(0, size), hasMore: rows.length > size };
}

export default async function handler(req, res, body = req.body || {}) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, ['admin']);
    rateLimit(`lead-status:${member.id}`, 100, 60_000);
    if (body.action === 'list') return res.json({ rows: await listLeads() });
    if (body.action === 'profile') return res.json(await profile(body.rowId));
    if (body.action === 'history') return res.json(await history(body));
    if (body.action === 'assign') {
      if (!PEOPLE.includes(body.to)) throw new HttpError(400, 'Choose Vivek, Deeksha or Harry.');
      if (body.rowId !== undefined) {
        const { lead } = await classifiedLead(body.rowId);
        return res.json(await assignAdminLead(lead, body.to, member));
      }
      const { chat, lead } = await matchChat(body.conversationId);
      return res.json(await assignAdminLead(lead || await ensureChatLead(member, chat), body.to, member));
    }
    if (!['get', 'set'].includes(body.action)) throw new HttpError(400, 'Unknown action.');
    if (body.action === 'set' && !LEAD_STATUSES.includes(body.status)) throw new HttpError(400, 'Choose Lead, Qualified Lead, or Opportunity.');
    const { chat, lead } = await matchChat(body.conversationId);
    if (body.action === 'get') {
      if (!lead) return res.json({ status: '', salesOwner: '' });
      const [[last], task] = await Promise.all([
        select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', Number(lead.id))], [order('id')], 1),
        taskOf(Number(lead.id))
      ]);
      return res.json({ status: LEAD_STATUSES.includes(last?.new_value) ? last.new_value : '', salesOwner: task?.owner || '' });
    }
    if (lead) {
      const expected = LEAD_STATUSES.includes(body.previous) ? body.previous : '';
      if (expected !== body.status) await ats(member, { action: 'update', id: Number(lead.id), column: LEAD_STATUS_COLUMN, value: body.status, expected });
      const [last] = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', Number(lead.id))], [order('id')], 1);
      if (last?.new_value !== body.status) throw new HttpError(409, 'The ATS could not confirm the saved status. Refresh the chat.');
      return res.json({ status: body.status, rowId: lead.id });
    }
    const current = await ensureChatLead(member, chat, { requireStatusColumn: true });
    const expected = String(current[LEAD_STATUS_COLUMN] || '');
    if (expected !== body.status) {
      if (LEAD_STATUSES.includes(expected) && body.previous !== expected) throw new HttpError(409, `The ATS now shows ${expected}. Reopen the chat or update it directly in ATS.`);
      await ats(member, { action: 'update', id: Number(current.id), column: LEAD_STATUS_COLUMN, value: body.status, expected });
    }
    const [last] = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', Number(current.id))], [order('id')], 1);
    if (last?.new_value !== body.status) throw new HttpError(409, 'The ATS value exists without a matching saved change. Set the status from the ATS dashboard.');
    const task = await taskOf(Number(current.id));
    return res.json({ status: body.status, rowId: current.id, salesOwner: task?.owner || '' });
  } catch (error) {
    return sendError(res, error);
  }
}
