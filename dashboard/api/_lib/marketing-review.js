import { all, ATS_PROFILE_FIELDS, eq, inList, order, readLeadHistory, readLeadProfile, select, statuses } from './lead-history.js';
import { callData } from './orbitData.js';
import { HttpError } from './server.js';
import { marketingReason } from '../../src/lib/marketingReview.js';
import { istIso, MAX_FOLLOWUPS } from '../../src/lib/taskRules.js';

const taskFields = 'lead_id,owner,state,pool,step,due_date,closed_reason,updated_at';
const eventsFor = ids => all('task_events', 'id,lead_id,kind,detail,at',
  [inList('lead_id', ids), inList('kind', ['saved', 'reopened', 'marketing_review'])], [order('id', true)]);
const write = request => callData({ op: 'query', request }).then(data => data?.rows || []);

export async function listMarketingReview() {
  const [concluded, fourth, dead, closed] = await Promise.all([
    all('lead_tasks', taskFields, [inList('closed_reason', ['dead', 'closed', 'finished'])], [order('lead_id')]),
    all('lead_tasks', taskFields, [eq('state', 'active'), { col: 'step', op: 'gte', value: MAX_FOLLOWUPS }], [order('lead_id')]),
    ...['dead lead%', 'closed%'].map(value => all('ats', 'id', [{ col: 'Latest Comments', op: 'ilike', value }]))
  ]);
  const candidates = new Map([...concluded, ...fourth].map(task => [Number(task.lead_id), task]));
  const tagged = [...new Set([...dead, ...closed].map(row => Number(row.id)))].filter(id => !candidates.has(id));
  for (let i = 0; i < tagged.length; i += 200) {
    const tasks = await all('lead_tasks', taskFields, [inList('lead_id', tagged.slice(i, i + 200)), eq('state', 'active')], [order('lead_id')]);
    for (const task of tasks) candidates.set(Number(task.lead_id), task);
  }
  const ids = [...candidates.keys()];
  const rows = [];
  for (let i = 0; i < ids.length; i += 200) {
    const batch = ids.slice(i, i + 200);
    const [leads, events] = await Promise.all([
      all('ats', 'id,Full Name,Position,References,Latest Comments', [inList('id', batch)]), eventsFor(batch)
    ]);
    const byLead = new Map();
    for (const event of events) {
      const key = Number(event.lead_id);
      if (!byLead.has(key)) byLead.set(key, []);
      byLead.get(key).push(event);
    }
    for (const lead of leads) {
      const task = candidates.get(Number(lead.id));
      const history = byLead.get(Number(lead.id)) || [];
      const reason = marketingReason(task, lead['Latest Comments'], history);
      if (reason) rows.push({ id: Number(lead.id), name: lead['Full Name'], position: lead.Position, source: lead.References, owner: task.owner,
        at: history.findLast(event => event.kind === 'saved')?.at || task.updated_at, comment: lead['Latest Comments'], reason });
    }
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id);
}

export async function marketingLead(rowId) {
  const [[lead], [task], events] = await Promise.all([
    select('ats', ATS_PROFILE_FIELDS, [eq('id', rowId)], [order('id')], 1),
    select('lead_tasks', taskFields, [eq('lead_id', rowId)], [order('lead_id')], 1),
    eventsFor([rowId])
  ]);
  const reason = task && lead && marketingReason(task, lead['Latest Comments'], events);
  if (!reason) throw new HttpError(404, 'This lead is no longer in Marketing review.');
  return { lead, task, reason };
}

export async function marketingProfile(lead) {
  const [latest] = await select('ats_edit_log', 'new_value', [...statuses(), eq('row_id', Number(lead.id))], [order('id')], 1);
  return readLeadProfile(lead, latest?.new_value);
}

export { readLeadHistory };

export async function recordMarketingReview({ task, values, member, operation, note }) {
  const leadId = Number(task.lead_id);
  const at = istIso();
  const filters = [eq('lead_id', leadId), eq('updated_at', task.updated_at)];
  const [saved] = await write({ op: 'update', table: 'lead_tasks', values: { ...values, updated_at: at }, filters });
  if (!saved) throw new HttpError(409, 'This lead changed during the review. Refresh and try again.');
  await write({ op: 'insert', table: 'task_events', returning: false, values: [{
    at, lead_id: leadId, person: member.name || member.email, kind: 'marketing_review',
    detail: JSON.stringify({ operation, comment: note, owner: saved.owner, dueDay: saved.due_date })
  }, ...(values.owner ? [{ at, lead_id: leadId, person: saved.owner, kind: 'assigned', detail: `Marketing review by ${member.name || member.email}` }] : [])] });
  return saved;
}
