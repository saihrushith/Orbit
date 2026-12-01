import { assertSameOrigin, HttpError, rateLimit, requireTeamMember, sendError } from './server.js';
import { LEAD_STATUS_COLUMN, LEAD_STATUSES } from '../../src/lib/leadStage.js';
import { PEOPLE } from '../../src/lib/taskRules.js';
import { assignAdminLead, taskOf } from '../tasks.js';
import { all, ATS_FIELDS, ATS_PROFILE_FIELDS, AUDIT_FIELDS, CHAT_FIELDS, DIGITS, eq, inList, matchLead, order, phoneRows, readLeadHistory, readLeadProfile, select, statuses } from './lead-history.js';

export { matchLead } from './lead-history.js';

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

export default async function handler(req, res, body = req.body || {}) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, ['admin']);
    rateLimit(`lead-status:${member.id}`, 100, 60_000);
    if (body.action === 'list') return res.json({ rows: await listLeads() });
    if (body.action === 'profile') {
      const { lead, latest } = await classifiedLead(body.rowId, ATS_PROFILE_FIELDS);
      return res.json(await readLeadProfile(lead, latest.new_value));
    }
    if (body.action === 'history') {
      const { lead } = await classifiedLead(body.rowId);
      return res.json(await readLeadHistory(lead, body));
    }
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
    if (body.action === 'set' && !LEAD_STATUSES.includes(body.status)) throw new HttpError(400, 'Choose a valid Lead Status.');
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
