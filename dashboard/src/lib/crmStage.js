import { CLOSED_REASONS } from './taskRules.js';

export const CRM_SETTING_PREFIX = 'crm_lead:';

export const CRM_STAGES = [
  ['new', 'New'], ['qualified', 'Qualified'], ['contacted', 'Contacted'], ['converted', 'Converted'], ['lost', 'Lost']
];

const clean = value => String(value ?? '').trim();
const checked = value => ['yes', 'true', 'qualified', 'qualified lead', 'sales qualified lead', '1'].includes(clean(value).toLowerCase());

export function crmStageOf(lead, task, notes, status, override) {
  if (override) return { stage: override.stage, reason: override.reason };
  const comment = clean(lead['Latest Comments']);
  const closure = task?.closed_reason;
  if (closure === 'converted') return { stage: 'converted', reason: clean(task.converted_note) || comment || CLOSED_REASONS.converted };
  if (['dead', 'closed', 'finished'].includes(closure)) return { stage: 'lost', reason: comment || CLOSED_REASONS[closure] };
  if (status === 'Not Qualified') return { stage: 'lost', reason: 'Lead Status marked Not Qualified' };
  if (['Qualified Lead', 'Opportunity'].includes(status)) return { stage: 'qualified', reason: `Lead Status marked ${status}` };
  if (checked(lead['Sales Qualified Lead']) || checked(lead['Qualified Lead'])) return { stage: 'qualified', reason: 'Qualification recorded in ATS' };
  const note = [notes?.followup4, notes?.followup3, notes?.followup2, notes?.followup1, notes?.first_contact].map(clean).find(Boolean);
  if (note) return { stage: 'contacted', reason: note };
  return { stage: 'new', reason: 'No sales contact or qualification recorded' };
}
