import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { requireTeamMember, callData } = vi.hoisted(() => ({ requireTeamMember: vi.fn(), callData: vi.fn() }));
vi.mock('./_lib/server.js', async original => ({ ...await original(), requireTeamMember }));
vi.mock('./_lib/orbitData.js', () => ({ callData, getDb: vi.fn() }));

import handler from './tasks.js';
import { buildMigrationPlan, distributeMigrationBacklog } from './_lib/migration-backlog.js';
import { marketingReason } from '../src/lib/marketingReview.js';
import { marketingEntry } from './_lib/marketing-review.js';

const admin = { id: 'marketing-review-admin', role: 'admin', name: 'Admin' };
const lead = { id: 20, 'Full Name': 'Sample', 'Latest Comments': 'Dead lead - no response', References: 'Migration Leads' };
const dead = { lead_id: 20, owner: 'Deeksha', step: 0, state: 'closed', pool: 'new', closed_reason: 'dead', updated_at: '2026-12-01T04:00:00Z' };
const active = { ...dead, state: 'active', step: 4, closed_reason: null };
const event = (id, outcome, phase = 'followup') => ({ id, kind: 'saved', detail: JSON.stringify({ phase, outcome }) });

const post = async body => {
  const result = {};
  await handler({ method: 'POST', headers: {}, body }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; }
  });
  return result;
};

beforeEach(() => {
  requireTeamMember.mockResolvedValue({ member: admin });
  callData.mockReset();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('routes Dead and Closed immediately, but waits for the fourth unanswered follow-up', () => {
  expect(marketingReason(dead, lead['Latest Comments'], [event(1, 'dead', 'first')])).toBe('Dead lead');
  expect(marketingReason(active, 'Closed', [event(1, 'closed')])).toBe('Closed');
  const unanswered = Array.from({ length: 5 }, (_, i) => event(i + 1, 'not_responding', i ? 'followup' : 'first'));
  expect(marketingReason(active, '', unanswered.slice(0, 4))).toBeNull();
  expect(marketingReason(active, '', unanswered)).toBe('Four unanswered follow-ups');
  expect(marketingReason({ ...active, state: 'closed', step: 5, closed_reason: 'finished' }, '', [])).toBe('Four unanswered follow-ups');
});

it('keeps meetings, positive leads and reviewed outcomes out until a new qualifying result', () => {
  expect(marketingReason(active, 'Call scheduled with Shreya', [event(1, 'dead')])).toBeNull();
  expect(marketingReason(active, 'Positive - interested', [event(1, 'positive')])).toBeNull();
  expect(marketingReason({ ...dead, closed_reason: 'converted' }, 'Dead lead', [])).toBeNull();
  const history = [event(1, 'dead'), { id: 2, kind: 'marketing_review' }];
  expect(marketingReason(dead, lead['Latest Comments'], history)).toBeNull();
  expect(marketingReason(dead, lead['Latest Comments'], [...history, event(3, 'dead')])).toBe('Dead lead');
});

it('denies Marketing lead lists, histories and writes to a Sales login', async () => {
  requireTeamMember.mockResolvedValue({ member: { id: 'marketing-review-sales', role: 'ats', name: 'Vivek' } });
  for (const body of [{ action: 'marketingList' }, { action: 'marketingHistory', leadId: 20, section: 'chat' },
    { action: 'marketingStatus', leadId: 20, status: 'Not Qualified', previous: '' },
    { action: 'marketingReview', leadId: 20, operation: 'assign', to: 'Harry' }]) {
    expect((await post(body)).status).toBe(403);
  }
  expect(callData).not.toHaveBeenCalled();
});

it('limits every Marketing queue and direct lead access to the Migration Leads reference', async () => {
  const atsRows = [
    { ...lead, PhoneNumber: '+880 0000 000000' },
    { ...lead, id: 21, References: 'Website Leads' },
    { ...lead, id: 22, References: ' migration leads ' },
    { ...lead, id: 23, References: 'Organic Leads Migration' },
    { ...lead, id: 24 },
    { ...lead, id: 25, References: '' }
  ];
  const reviewEvents = [22, 23, 24, 25].map((id, index) => ({
    id: index + 1, lead_id: id, kind: 'marketing_review', person: 'Admin', at: dead.updated_at,
    detail: JSON.stringify(id < 24 ? { operation: 'verify' } : { operation: 'followup', owner: 'Marketing', dueDay: '2026-12-03' })
  }));
  callData.mockImplementation(async ({ request }) => {
    const exactId = request.filters.find(filter => filter.op === 'eq' && ['id', 'lead_id'].includes(filter.col))?.value;
    const matching = exactId ? atsRows.filter(row => row.id === exactId) : atsRows;
    if (request.table === 'ats') return { rows: matching };
    if (request.table === 'lead_tasks') return { rows: matching.map(row => ({ ...dead, lead_id: row.id })) };
    return { rows: reviewEvents.filter(event => matching.some(row => row.id === event.lead_id)) };
  });
  const result = await post({ action: 'marketingList' });
  expect(result.payload.rows.map(row => [row.id, row.bucket]).sort()).toEqual([[20, 'pending'], [22, 'reviewed'], [24, 'followups']]);
  const pending = result.payload.rows.find(row => row.id === 20);
  expect(pending.location).toMatchObject({ country: 'Bangladesh', zones: [{ place: 'Dhaka', tz: 'Asia/Dhaka' }] });
  expect(pending).not.toHaveProperty('PhoneNumber');
  expect(result.payload.rows.find(row => row.id === 22).location).toBeNull();
  expect((await post({ action: 'marketingProfile', leadId: 21 })).status).toBe(404);
  expect((await post({ action: 'marketingReview', leadId: 23, operation: 'verify', note: 'Checked' })).status).toBe(404);
  expect((await post({ action: 'marketingStatus', leadId: 21, status: 'Not Qualified', previous: '' })).status).toBe(404);
});

it('updates the shared ATS Lead Status with the current value as a conflict check', async () => {
  vi.stubEnv('ORBIT_ATS_WEBHOOK_KEY', 'marketing-test');
  const webhook = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
  vi.stubGlobal('fetch', webhook);
  callData.mockImplementation(async ({ request }) => ({
    rows: request.table === 'ats' ? [lead] : request.table === 'lead_tasks' ? [dead] : []
  }));
  const result = await post({ action: 'marketingStatus', leadId: 20, status: 'Not Qualified', previous: 'Lead' });
  expect(result.payload).toEqual({ success: true, status: 'Not Qualified' });
  expect(JSON.parse(webhook.mock.calls[0][1].body)).toMatchObject({
    action: 'update', table: 'ats', id: 20, column: 'Lead Status', value: 'Not Qualified', expected: 'Lead', user: { id: admin.id }
  });
  expect((await post({ action: 'marketingStatus', leadId: 20, status: 'Unknown', previous: 'Lead' })).status).toBe(400);
  expect(webhook).toHaveBeenCalledTimes(1);
});

it('schedules a reviewed lead at the chosen follow-up step with a new owner', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T03:00:00Z'));
  let task = dead;
  const events = [event(1, 'dead')];
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'ats') return { rows: [lead] };
    if (request.table === 'work_holidays') return { rows: [{ day: '2026-12-02' }] };
    if (request.table === 'task_events') {
      if (request.op === 'select') return { rows: events };
      events.push(...request.values.map((value, i) => ({ ...value, id: i + 2 })));
      return { rows: [] };
    }
    if (request.op === 'update') task = { ...task, ...request.values };
    return { rows: [task] };
  });
  const result = await post({ action: 'marketingReview', operation: 'followup', leadId: 20, date: '2026-12-02', step: 2, to: 'Harry', note: 'Agreed on a new call' });
  expect(result.status).toBe(200);
  expect(task).toMatchObject({ owner: 'Harry', state: 'active', due_date: '2026-12-03', step: 2 });
  expect(events.some(item => item.kind === 'assigned' && item.person === 'Harry')).toBe(true);
  expect(marketingReason(task, lead['Latest Comments'], events)).toBeNull();
});

it('keeps a saved review visible and schedules Marketing follow-ups without changing Sales ownership', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T03:00:00Z'));
  let task = dead;
  const events = [event(1, 'dead')];
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'ats') return { rows: [lead] };
    if (request.table === 'task_events') {
      if (request.op === 'select') return { rows: events };
      events.push(...request.values.map((value, i) => ({ ...value, id: events.length + i + 1 })));
      return { rows: [] };
    }
    if (request.table !== 'lead_tasks') return { rows: [] };
    if (request.op === 'update') task = { ...task, ...request.values };
    return { rows: [task] };
  });
  expect((await post({ action: 'marketingReview', operation: 'verify', leadId: 20, note: 'Checked number' })).status).toBe(200);
  const reviewed = await post({ action: 'marketingProfile', leadId: 20 });
  expect(reviewed.payload.review).toMatchObject({ comment: 'Checked number', by: 'Admin' });
  expect(marketingEntry(task, lead, events).bucket).toBe('reviewed');
  const scheduled = await post({ action: 'marketingReview', operation: 'followup', leadId: 20, date: '2026-12-06', step: 1, to: 'Marketing', note: 'Try again on Sunday' });
  expect(scheduled.status).toBe(200);
  expect(task).toMatchObject({ owner: 'Deeksha', state: 'closed', closed_reason: 'dead' });
  expect(marketingEntry(task, lead, events)).toMatchObject({ bucket: 'followups', due: '2026-12-06', followupOwner: 'Marketing' });
  expect(events.filter(entry => entry.kind === 'marketing_review')).toHaveLength(2);
  expect(events.some(entry => entry.kind === 'assigned')).toBe(false);
});

const oldLead = (id, extra) => ({ id, Date: '01/11/2026', References: 'Migration Leads', 'Latest Comments': '', ...extra });

it('selects 10 older Migration leads per person and skips current, worked, nursing and marketing leads', () => {
  const leads = [
    oldLead(1, { References: 'Marketing Leads' }), oldLead(2, { References: 'Sales Team' }),
    oldLead(3, { Date: '13/11/2026' }), oldLead(4, { 'Latest Comments': 'Positive - wants a call' }),
    oldLead(5, { 'Latest Comments': 'Dead lead - not responded. Do not call.' }),
    ...Array.from({ length: 25 }, (_, index) => oldLead(10 + index))
  ];
  const plan = buildMigrationPlan(leads, [{ lead_id: 10, state: 'active', pool: 'existing' }, { lead_id: 11, state: 'queued', pool: 'existing' }]);
  expect(plan).toHaveLength(20);
  expect(plan[0]).toEqual({ lead_id: 11, owner: 'Deeksha' });
  expect(plan.filter(row => row.owner === 'Deeksha')).toHaveLength(10);
  expect(plan.filter(row => row.owner === 'Harry')).toHaveLength(10);
});

it('makes backlog leads appear as new only once per working day', async () => {
  let stored;
  let task;
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'app_settings') {
      if (request.op !== 'select') stored = request.values;
      return { rows: stored ? [stored] : [] };
    }
    if (request.table === 'ats') return { rows: [oldLead(20)] };
    if (request.table === 'lead_tasks') {
      if (request.op !== 'select') task = request.values[0];
      return { rows: task ? [task] : [] };
    }
    return { rows: [] };
  });
  expect(await distributeMigrationBacklog('2026-12-06', new Set())).toMatchObject({ assigned: 0 });
  expect(await distributeMigrationBacklog('2026-12-01', new Set(['2026-12-01']))).toMatchObject({ assigned: 0 });
  expect(callData).not.toHaveBeenCalled();
  expect(await distributeMigrationBacklog('2026-12-01', new Set())).toEqual({ assigned: 1 });
  expect(task).toMatchObject({ lead_id: 20, owner: 'Deeksha', pool: 'new', state: 'active', due_date: '2026-12-01' });
  expect(await distributeMigrationBacklog('2026-12-01', new Set())).toMatchObject({ assigned: 0 });
  expect(callData.mock.calls.filter(([arg]) => arg.request.table === 'task_events')).toHaveLength(1);
});
