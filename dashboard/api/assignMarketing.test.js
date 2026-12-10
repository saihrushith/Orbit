import { describe, expect, it, vi } from 'vitest';

vi.mock('./_lib/orbitData.js', () => ({ callData: vi.fn(async () => ({ rows: [] })), getDb: vi.fn() }));
const { validateTasksRequest } = await import('./tasks.js');
const { marketingEntry } = await import('./_lib/marketing-review.js');

describe('Assign to Marketing', () => {
  it('is accepted by every Assign request, but not with an assignment tab', () => {
    expect(validateTasksRequest({ action: 'assign', leadId: 5, to: 'Marketing' })).toMatchObject({ to: 'Marketing' });
    expect(validateTasksRequest({ action: 'assignMany', leadIds: [5, 6], to: 'Marketing' })).toMatchObject({ to: 'Marketing' });
    expect(validateTasksRequest({ action: 'releaseHeld', leadId: 5, to: 'Marketing' })).toMatchObject({ to: 'Marketing' });
    expect(() => validateTasksRequest({ action: 'assignMany', leadIds: [5], to: 'Marketing', tab: 'assigned' })).toThrow('no tabs');
    expect(() => validateTasksRequest({ action: 'assign', leadId: 5, to: 'Sales' })).toThrow('Marketing');
  });

  it('puts a Marketing-owned lead of any Reference in the Marketing follow-ups until it is verified', () => {
    const task = { owner: 'Marketing', state: 'active', step: 0, due_date: '2026-12-11', updated_at: '2026-12-10T10:00:00+05:30' };
    const lead = { References: 'Marketing Leads', 'Latest Comments': '' };
    expect(marketingEntry(task, lead, [])).toMatchObject({ bucket: 'followups', reason: 'Assigned to Marketing', due: '2026-12-11', followupOwner: 'Marketing' });
    const verify = { kind: 'marketing_review', at: '2026-12-10T10:00:00+05:30', person: 'Admin', detail: JSON.stringify({ operation: 'verify' }) };
    expect(marketingEntry(task, lead, [verify])).toMatchObject({ bucket: 'reviewed', due: null });
    expect(marketingEntry({ ...task, owner: 'Vivek' }, lead, [])).toBeNull();
  });
});
