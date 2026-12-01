import { expect, it } from 'vitest';
import { queueRange, taskQueues } from './taskQueues.js';
import { salesDayOf } from './taskRules.js';

const incoming = (id, at, fields = {}) => ({
  task: { lead_id: id, owner: 'Deeksha', pool: 'new', state: 'active', created_at: at, due_date: '2026-12-03', step: 0, ...fields }
});
const forDay = (rows, events, day) => taskQueues(rows, events, queueRange('today', day), day, queueRange('all', day));

it('moves a 5:59 am lead into the due backlog at 6 am IST, while a 6 am arrival is new', () => {
  const before = '2026-12-01T05:59:59+05:30';
  const after = '2026-12-01T06:00:00+05:30';
  const oldDay = salesDayOf(Date.parse(before));
  const newDay = salesDayOf(Date.parse(after));
  expect(oldDay).toBe('2026-11-30');
  expect(newDay).toBe('2026-12-01');
  const overnight = incoming(1, before);
  expect(forDay([overnight], [], oldDay).new).toHaveLength(1);
  expect(forDay([overnight], [], oldDay).due).toHaveLength(0);
  const newShift = forDay([overnight, incoming(2, after)], [], newDay);
  expect(newShift.due.map(r => [r.task.lead_id, r.queueDay])).toEqual([[1, '2026-12-01']]);
  expect(newShift.new.map(r => r.task.lead_id)).toEqual([2]);
});

it('preserves earlier outcomes and call activity when a lead is reopened', () => {
  const row = incoming(1, '2026-12-01T05:59:00+05:30');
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
