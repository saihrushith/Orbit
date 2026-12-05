import { expect, it } from 'vitest';
import { queueRange, taskQueues } from './taskQueues.js';
import { salesDayOf, salesDayStart } from './taskRules.js';

const incoming = (id, at, fields = {}) => ({
  task: { lead_id: id, owner: 'Deeksha', pool: 'new', state: 'active', created_at: at, due_date: '2026-12-03', step: 0, ...fields }
});
const forDay = (rows, events, day) => taskQueues(rows, events, queueRange('today', day), day, queueRange('all', day));

it('rolls over at midnight IST and counts early morning leads on their calendar date', () => {
  const before = '2026-11-30T23:59:59+05:30';
  const after = '2026-12-01T00:00:00+05:30';
  const oldDay = salesDayOf(Date.parse(before));
  const newDay = salesDayOf(Date.parse(after));
  expect(oldDay).toBe('2026-11-30');
  expect(newDay).toBe('2026-12-01');
  expect(salesDayStart(newDay)).toBe(after);
  const overnight = incoming(1, before);
  expect(forDay([overnight], [], oldDay).new).toHaveLength(1);
  expect(forDay([overnight], [], oldDay).due).toHaveLength(0);
  const arrivals = [incoming(2, after), incoming(3, '2026-12-01T01:04:39+05:30'), incoming(4, '2026-12-01T08:42:00+05:30')];
  const newDayQueues = forDay([overnight, ...arrivals], [], newDay);
  expect(newDayQueues.due.map(r => [r.task.lead_id, r.queueDay])).toEqual([[1, '2026-12-01']]);
  expect(newDayQueues.new.map(r => r.task.lead_id)).toEqual([2, 3, 4]);
});

it('preserves earlier outcomes and call activity when a lead is reopened', () => {
  const row = incoming(1, '2026-11-30T23:59:00+05:30');
  const events = [
    { lead_id: 1, kind: 'saved', at: '2026-12-01T06:01:00+05:30', detail: 'dead' },
    { lead_id: 1, kind: 'reopened', at: '2026-12-02T10:00:00+05:30' }
  ];
  expect(forDay([row], events, '2026-11-30').new).toHaveLength(1);
  const called = forDay([row], events, '2026-12-01');
  expect(called.dead).toHaveLength(1);
  expect(called.first).toHaveLength(1);
  expect(called.due).toHaveLength(0);
});

it('keeps overdue follow-ups in Due Leads until resolved or rescheduled', () => {
  const row = incoming(12092, '2026-11-30T17:16:00+05:30', { step: 1, due_date: '2026-12-02' });
  const events = [{ lead_id: 12092, kind: 'saved', at: '2026-12-01T08:45:00+05:30',
    detail: JSON.stringify({ outcome: 'not_responding', phase: 'first', dueDay: null }) }];
  const scheduled = forDay([row], events, '2026-12-02');
  expect(scheduled.followups).toHaveLength(1);
  expect(scheduled.due).toHaveLength(0);
  const missed = forDay([row], events, '2026-12-04');
  expect(missed.due.map(r => [r.task.lead_id, r.queueDay])).toEqual([[12092, '2026-12-02']]);
  expect(missed.followups).toHaveLength(0);
  const today = queueRange('today', '2026-12-04');
  expect(taskQueues([row], events, today, '2026-12-04', today).due).toHaveLength(0);
  for (const changes of [{ state: 'closed' }, { due_date: '2026-12-05' }]) {
    expect(forDay([{ task: { ...row.task, ...changes } }], events, '2026-12-04').due).toHaveLength(0);
  }
});

it('routes admin assignments to the chosen actionable queue without creating a call', () => {
  const day = '2026-12-05';
  for (const tab of ['new', 'due', 'followups', 'assigned', 'nurses']) {
    const row = incoming(8, '2026-11-01T10:00:00+05:30', {
      pool: tab === 'nurses' ? 'nurses' : 'existing',
      due_date: tab === 'followups' ? day : null, step: tab === 'followups' ? 2 : 0
    });
    const event = { lead_id: 8, kind: 'assigned', person: 'Deeksha', at: day + 'T11:00:00+05:30', detail: JSON.stringify({ tab }) };
    const result = forDay([row], [event], day);
    expect(result[tab].map(r => r.task.lead_id)).toEqual([8]);
    expect(result.first).toEqual([]);
    expect(result.followupMade).toEqual([]);
  }
});

it('shows manually routed outcomes and history queues without synthesizing calls', () => {
  const day = '2026-12-05';
  for (const tab of ['first', 'followupMade', 'positive', 'dead', 'closed', 'meeting']) {
    const row = incoming(8, '2026-11-01T10:00:00+05:30', { pool: 'existing' });
    const event = { lead_id: 8, kind: 'assigned', person: 'Deeksha', at: day + 'T11:00:00+05:30', detail: JSON.stringify({ tab }) };
    const result = forDay([row], [event], day);
    expect(result[tab].map(r => [r.task.lead_id, r.queueCalls.length])).toEqual([[8, 0]]);
  }
});
