import { callData } from './orbitData.js';
import { assertSameOrigin, HttpError, rateLimit, requireTeamMember, sendError } from './server.js';
import { all, ATS_FIELDS, ATS_PROFILE_FIELDS, AUDIT_FIELDS, eq, order, readLeadHistory, readLeadProfile, select, statuses } from './lead-history.js';
import { crmStageOf, isAtsQualified, CRM_STAGES, CRM_SETTING_PREFIX as PREFIX } from '../../src/lib/crmStage.js';
import { parseLeadDate } from '../../src/lib/leadAnalytics.js';
import { ASSIGN_TO } from '../../src/lib/taskRules.js';
import { assignAdminLead } from '../tasks.js';

const COLUMNS = ATS_FIELDS + ',Email,Assigned To,Latest Comments,Qualified Lead';
const TASK = 'lead_id,owner,closed_reason,converted_note,due_date,step';
const NOTES = 'lead_id,first_contact,followup1,followup2,followup3,followup4';
const byId = (rows, field) => new Map(rows.map(row => [Number(row[field]), row]));
const settings = id => select('app_settings', 'key,value', [eq('key', PREFIX + id)], [order('key')], 1);
const settingValue = row => row ? JSON.parse(row.value) : null;

async function list() {
  const [leads, tasks, notes, statusesLog, saved] = await Promise.all([
    all('ats', COLUMNS, []),
    all('lead_tasks', TASK, [], [order('lead_id')]),
    all('lead_followups', NOTES, [], [order('lead_id')]),
    all('ats_edit_log', AUDIT_FIELDS, statuses()),
    all('app_settings', 'key,value', [{ col: 'key', op: 'like', value: PREFIX + '%' }], [order('key')])
  ]);
  const taskById = byId(tasks, 'lead_id');
  const notesById = byId(notes, 'lead_id');
  const stageById = new Map();
  for (const event of statusesLog) {
    const id = Number(event.row_id);
    if (!stageById.has(id)) stageById.set(id, event.new_value);
  }
  const savedById = new Map(saved.filter(row => row.key.startsWith(PREFIX)).map(row => [Number(row.key.slice(PREFIX.length)), settingValue(row)?.history[0]]));
  return leads.map(lead => {
    const id = Number(lead.id);
    const task = taskById.get(id);
    const manual = savedById.get(id);
    return {
      id, name: lead['Full Name'], phone: lead.PhoneNumber, email: lead.Email, position: lead.Position, source: lead.References,
      owner: task?.owner || lead['Assigned To'], date: parseLeadDate(lead.Date), due: task?.step > 0 ? task.due_date : null,
      ...crmStageOf(lead, task, notesById.get(id), stageById.get(id), manual),
      qualified: isAtsQualified(lead), revision: manual?.revision || null
    };
  }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);
}

export default async function handleCrm(req, res) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, ['admin']);
    rateLimit(`crm:${member.id}`, 100, 60_000);
    const { operation, rowId, stage, reason, revision, to } = req.body;
    if (operation === 'list') return res.json({ rows: await list() });
    if (!Number.isSafeInteger(rowId) || rowId < 2) throw new HttpError(400, 'Invalid lead.');
    const [lead] = await select('ats', operation === 'profile' ? ATS_PROFILE_FIELDS : operation === 'save' ? ATS_FIELDS + ',Qualified Lead' : ATS_FIELDS, [eq('id', rowId)], [order('id')], 1);
    if (!lead) throw new HttpError(404, 'Lead not found.');
    if (operation === 'profile') {
      const [[status], profile] = await Promise.all([
        select('ats_edit_log', AUDIT_FIELDS, [...statuses(), eq('row_id', rowId)], [order('id')], 1),
        readLeadProfile(lead)
      ]);
      return res.json({ ...profile, status: status?.new_value });
    }
    if (operation === 'history') return res.json(await readLeadHistory(lead, req.body));
    if (operation === 'changes') return res.json({ history: settingValue((await settings(rowId))[0])?.history || [] });
    if (operation === 'assign') {
      if (!ASSIGN_TO.includes(to)) throw new HttpError(400, 'Choose a valid Sales owner.');
      return res.json(await assignAdminLead(lead, to, member));
    }
    if (operation !== 'save') throw new HttpError(400, 'Unknown CRM action.');
    if (!CRM_STAGES.some(([id]) => id === stage) || typeof reason !== 'string' || !reason.trim() || reason.length > 1000) {
      throw new HttpError(400, 'Choose a stage and enter a reason of up to 1,000 characters.');
    }
    if (stage === 'qualified' && !isAtsQualified(lead)) {
      throw new HttpError(400, 'Mark the lead in the ATS Qualified Lead column first.');
    }
    const [previous] = await settings(rowId);
    const history = settingValue(previous)?.history || [];
    if ((history[0]?.revision || null) !== revision) throw new HttpError(409, 'The CRM stage changed. Refresh the lead before saving.');
    const change = { stage, reason: reason.trim(), by: member.name || member.email, at: new Date().toISOString(), revision: crypto.randomUUID() };
    const value = JSON.stringify({ history: [change, ...history] });
    const request = previous
      ? { op: 'update', filters: [eq('key', previous.key), eq('value', previous.value)], values: { value } }
      : { op: 'upsert', onConflict: 'key', ignoreDuplicates: true, values: { key: PREFIX + rowId, value, description: 'CRM stage and reason history' } };
    const result = await callData({ op: 'query', request: { table: 'app_settings', returning: false, ...request } });
    if (!result.rows.length) throw new HttpError(409, 'The CRM stage changed. Refresh the lead before saving.');
    return res.json({ change });
  } catch (error) {
    return sendError(res, error);
  }
}
