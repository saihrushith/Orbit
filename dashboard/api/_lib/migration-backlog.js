import { timingSafeEqual } from 'node:crypto';
import { eq, inList, order, select } from './lead-history.js';
import { callData } from './orbitData.js';
import { parseLeadDate } from '../../src/lib/leadAnalytics.js';
import { scopeOfReference } from '../../src/lib/atsScope.js';
import { isExistingTaskComment, isSalesTeamReference, isWorkingDay, istIso } from '../../src/lib/taskRules.js';

const FIRST_SALES_DAY = '2026-11-13';
const OWNERS = ['Deeksha', 'Harry'];
const DAILY_PER_PERSON = 10;
const run = request => callData({ op: 'query', request }).then(data => data?.rows || []);

export function hasSalesCronSecret(req) {
  const expected = Buffer.from(process.env.CRON_SECRET || '');
  const header = String(req.headers.authorization || '');
  const given = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
  return expected.length > 0 && given.length === expected.length && timingSafeEqual(expected, given);
}

async function list(table, columns, sorting) {
  const total = [];
  for (let offset = 0; ; offset += 2500) {
    const rows = await select(table, columns, [], sorting, 2500, offset);
    total.push(...rows);
    if (rows.length < 2500) return total;
  }
}

export function buildMigrationPlan(leads, tasks) {
  const existing = new Map(tasks.map(task => [Number(task.lead_id), task]));
  return leads.map(lead => ({ lead, day: parseLeadDate(lead.Date) }))
    .filter(({ lead, day }) => {
      if (!day || day >= FIRST_SALES_DAY || scopeOfReference(lead.References) !== 'migration' || isSalesTeamReference(lead.References)) return false;
      if (/\b(?:do not (?:call|contact)|unsubscribed|opted out)\b/i.test(lead['Latest Comments'] || '')) return false;
      if (!isExistingTaskComment(lead['Latest Comments'])) return false;
      const task = existing.get(Number(lead.id));
      return !task || (task.state === 'queued' && task.pool === 'existing');
    })
    .sort((a, b) => a.day.localeCompare(b.day) || Number(a.lead.id) - Number(b.lead.id))
    .slice(0, OWNERS.length * DAILY_PER_PERSON)
    .map(({ lead }, index) => ({ lead_id: Number(lead.id), owner: OWNERS[index % OWNERS.length] }));
}

export async function distributeMigrationBacklog(day, holidays) {
  if (!isWorkingDay(day, holidays)) return { assigned: 0, skipped: 'day off' };
  const key = `migration_backlog:${day}`;
  const filter = [eq('key', key)];
  const getPlan = async () => {
    const [row] = await select('app_settings', 'value', filter, [], 1);
    return row ? JSON.parse(row.value) : null;
  };
  let plan = await getPlan();
  if (!plan) {
    const [leads, tasks] = await Promise.all([
      list('ats', 'id,Date,References,Latest Comments', [order('id', true)]),
      list('lead_tasks', 'lead_id,pool,state', [order('lead_id', true)])
    ]);
    plan = { assignments: buildMigrationPlan(leads, tasks), complete: false };
    const [saved] = await run({ op: 'upsert', table: 'app_settings', values: {
      key, value: JSON.stringify(plan), description: 'Daily Migration backlog allocation'
    }, onConflict: 'key', ignoreDuplicates: true });
    if (!saved) plan = await getPlan();
  }
  if (plan.complete) return { assigned: 0, skipped: 'already allocated' };
  const at = istIso();
  const base = { pool: 'new', state: 'active', due_date: day, step: 0, assigned_by: null, closed_reason: null, created_at: at, updated_at: at };
  const ids = plan.assignments.map(row => row.lead_id);
  const current = ids.length ? await select('lead_tasks', 'lead_id,state', [inList('lead_id', ids)], [order('lead_id')], ids.length) : [];
  const taskById = new Map(current.map(row => [Number(row.lead_id), row]));
  const missing = plan.assignments.filter(row => !taskById.has(row.lead_id));
  const changes = await Promise.all([
    ...(missing.length ? [run({ op: 'upsert', table: 'lead_tasks', values: missing.map(row => ({ ...base, ...row })), onConflict: 'lead_id', ignoreDuplicates: true })] : []),
    ...OWNERS.flatMap(owner => {
      const queued = plan.assignments.filter(row => row.owner === owner && taskById.get(row.lead_id)?.state === 'queued').map(row => row.lead_id);
      return queued.length ? [run({ op: 'update', table: 'lead_tasks', values: { ...base, owner },
        filters: [inList('lead_id', queued), eq('state', 'queued'), eq('pool', 'existing')] })] : [];
    })
  ]);
  const assigned = changes.flat();
  if (assigned.length) await run({ op: 'insert', table: 'task_events', returning: false,
    values: assigned.map(task => ({ lead_id: task.lead_id, person: task.owner, kind: 'recycled', detail: `Migration backlog · ${day}` })) });
  await run({ op: 'update', table: 'app_settings', values: { value: JSON.stringify({ ...plan, complete: true }) }, filters: filter, returning: false });
  return { assigned: assigned.length };
}
