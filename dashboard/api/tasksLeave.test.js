import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ writes: [] }));
vi.mock('./_lib/orbitData.js', () => ({
  callData: vi.fn(async ({ request }) => {
    db.writes.push(request);
    // every update answers with one lead, so the events can be counted
    return { rows: request.op === 'update' ? [{ lead_id: 7 }] : [] };
  })
}));

const { syncLeaves, validateTasksRequest } = await import('./tasks.js');

beforeEach(() => { db.writes.length = 0; });
const updates = () => db.writes.filter(w => w.op === 'update' && w.table === 'lead_tasks');
const leave = (person, from, to) => ({ id: 'abc12345', person, from, to });

describe('syncLeaves', () => {
  it('moves the open leads of a person on leave to the other one, except the Nurses list, and marks them', async () => {
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-13', '2026-11-20')]);
    const cover = updates().find(u => u.values.assigned_by === 'Harry (on leave)');
    expect(cover.values.owner).toBe('Deeksha');
    expect(cover.filters).toEqual(expect.arrayContaining([{ col: 'owner', op: 'eq', value: 'Harry' }, { col: 'state', op: 'eq', value: 'active' }, { col: 'pool', op: 'neq', value: 'nurses' }]));
  });
  it('Deeksha on leave goes to Harry', async () => {
    await syncLeaves('2026-11-14', [leave('Deeksha', '2026-11-14', '2026-11-14')]);
    expect(updates().some(u => u.values.owner === 'Harry' && u.values.assigned_by === 'Deeksha (on leave)')).toBe(true);
  });
  it('brings the open leads back when the leave is over', async () => {
    await syncLeaves('2026-11-21', [leave('Harry', '2026-11-13', '2026-11-20')]);
    const back = updates().find(u => u.values.owner === 'Harry');
    expect(back.values.assigned_by).toBeNull();
    expect(back.filters).toEqual(expect.arrayContaining([{ col: 'assigned_by', op: 'eq', value: 'Harry (on leave)' }, { col: 'owner', op: 'eq', value: 'Deeksha' }]));
    expect(updates().some(u => u.values.assigned_by === 'Harry (on leave)')).toBe(false);
  });
  it('moves nothing while both are on leave, and a leave that has not started does nothing', async () => {
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-14', '2026-11-14'), leave('Deeksha', '2026-11-14', '2026-11-14')]);
    expect(updates().some(u => u.values.assigned_by?.includes('on leave'))).toBe(false);
    db.writes.length = 0;
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-20', '2026-11-22')]);
    expect(updates().some(u => u.values.assigned_by?.includes('on leave'))).toBe(false);
  });
  it('records the moves', async () => {
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-14', '2026-11-14')]);
    const events = db.writes.filter(w => w.table === 'task_events').flatMap(w => w.values).filter(e => e.detail.startsWith('leave cover'));
    expect(events).toEqual([expect.objectContaining({ lead_id: 7, person: 'Deeksha', kind: 'assigned', detail: 'leave cover for Harry' })]);
  });
});

describe('validateTasksRequest: leaves', () => {
  it('only Harry and Deeksha take leave, with real days', () => {
    expect(validateTasksRequest({ action: 'leaves', op: 'list' })).toEqual({ action: 'leaves', op: 'list' });
    expect(validateTasksRequest({ action: 'leaves', op: 'add', person: 'Harry', from: '2026-11-14', to: '2026-11-16' })).toMatchObject({ person: 'Harry' });
    expect(() => validateTasksRequest({ action: 'leaves', op: 'add', person: 'Vivek', from: '2026-11-14', to: '2026-11-16' })).toThrow('Harry and Deeksha');
    expect(() => validateTasksRequest({ action: 'leaves', op: 'add', person: 'Harry', from: '2026-11-16', to: '2026-11-14' })).toThrow('first and the last day');
    expect(() => validateTasksRequest({ action: 'leaves', op: 'add', person: 'Harry', from: '2026-01-01', to: '2026-12-31' })).toThrow('at most');
    expect(() => validateTasksRequest({ action: 'leaves', op: 'remove', id: '../x' })).toThrow('Unknown leave');
  });
});
