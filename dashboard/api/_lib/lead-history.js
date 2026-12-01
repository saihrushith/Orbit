import { HttpError } from './server.js';
import { callData } from './orbitData.js';
import { LEAD_STATUS_COLUMN } from '../../src/lib/leadStage.js';

export const ATS_FIELDS = 'id,Full Name,PhoneNumber,Position,References,Date';
export const CHAT_FIELDS = 'id,name,phone,position,profession,ats_references,business_phone_label';
export const ATS_PROFILE_FIELDS = ATS_FIELDS + ',Email,AlternateEmail,Region,Status,Assigned To,Screening Date,Candidate Follow-up Date,Category,Lead Relevancy,Qualified Lead,Sales Qualified Lead,Latest Comments,New Comments';
const CHAT_PROFILE_FIELDS = CHAT_FIELDS + ',email,alternate_email,region,current_country,current_city,qualification,experience_years,current_visa,visa_expiry,skills_assessment,registration_status,registration_eta,english_test_type,english_scores,english_eta,relocation_preference,meeting_time_melbourne,recruiter_notes,latest_comments,new_comments';
export const AUDIT_FIELDS = 'id,at,row_id,user_name,old_value,new_value';
export const DIGITS = value => String(value ?? '').replace(/\D/g, '');
const key = value => String(value ?? '').trim().toLowerCase();
export const eq = (col, value) => ({ col, op: 'eq', value });
export const inList = (col, value) => ({ col, op: 'in', value });
export const order = (col, ascending = false) => ({ col, ascending });
export const statuses = () => [eq('table_name', 'ats'), eq('column_name', LEAD_STATUS_COLUMN)];
export const select = (table, columns, filters, sorting = [order('id')], limit = 500, offset = 0) =>
  callData({ op: 'query', request: { op: 'select', table, columns, filters, order: sorting, limit, offset } }).then(r => r.rows);
export async function all(table, columns, filters, sorting) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const page = await select(table, columns, filters, sorting, 500, offset);
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
export async function phoneRows(table, columns, column, raw, filters = [], sorting) {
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

async function linkedChats(lead, columns, sorting) {
  const [candidates, chats] = await Promise.all([
    phoneRows('ats', ATS_FIELDS, 'PhoneNumber', lead.PhoneNumber),
    phoneRows('conversations', columns, 'phone', lead.PhoneNumber, [], sorting)
  ]);
  return chats.filter(chat => Number(matchLead(candidates, chat)?.id) === Number(lead.id));
}

export async function readLeadProfile(lead, status) {
  const rowId = Number(lead.id);
  const [[task], [notes], chats] = await Promise.all([
    select('lead_tasks', 'owner,due_date', [eq('lead_id', rowId)], [order('lead_id')], 1),
    select('lead_followups', 'first_contact,followup1,followup2,followup3,followup4', [eq('lead_id', rowId)], [order('lead_id')], 1),
    linkedChats(lead, CHAT_PROFILE_FIELDS, [order('updated_at'), order('id')])
  ]);
  return { lead, status, task, notes, chat: chats[0] };
}

export async function readLeadHistory(lead, { section, offset = 0 }) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !['status', 'ats', 'activity', 'calls', 'chat', 'comments'].includes(section)) throw new HttpError(400, 'Invalid history request.');
  const rowId = Number(lead.id);
  const size = 30;
  let rows;
  if (section === 'status') rows = await select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', rowId)], [order('id')], size + 1, offset);
  else if (section === 'ats') rows = await select('ats_edit_log', AUDIT_FIELDS + ',column_name,action', [eq('table_name', 'ats'), eq('row_id', rowId)], [order('id')], size + 1, offset);
  else if (section === 'comments') rows = await select('ats_lead_events', 'id,at,by_name,detail', [eq('row_id', rowId), eq('kind', 'comment')], [order('at'), order('id')], size + 1, offset);
  else if (section === 'activity') rows = await select('task_events', 'id,at,person,kind,detail', [eq('lead_id', rowId), inList('kind', ['created', 'saved', 'assigned', 'reopened', 'emailed', 'marketing_review', 'recycled'])], [order('id')], size + 1, offset);
  else if (section === 'calls') {
    const calls = await phoneRows('track_events', 'id,phone,person_name,kind,direction,started_at,duration_sec,missed', 'phone', lead.PhoneNumber,
      [eq('phone9', DIGITS(lead.PhoneNumber).slice(-9)), inList('kind', ['call', 'whatsapp_call'])], [order('started_at'), order('id')]);
    rows = calls.slice(offset, offset + size + 1);
  } else {
    const chats = await linkedChats(lead, CHAT_FIELDS);
    const ids = chats.map(c => c.id);
    rows = ids.length ? await select('messages', 'id,conversation_id,sender_type,sender_name,body,created_at,status', [inList('conversation_id', ids)], [order('created_at'), order('id')], size + 1, offset) : [];
    const label = new Map(chats.map(c => [c.id, c.business_phone_label]));
    rows = rows.map(r => ({ ...r, line: label.get(r.conversation_id) }));
  }
  return { rows: rows.slice(0, size), hasMore: rows.length > size };
}
