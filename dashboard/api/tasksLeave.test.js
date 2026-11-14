import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ writes: [], tasks: [], hot: [] }));
vi.mock('./_lib/orbitData.js', () => ({
  callData: vi.fn(async ({ request }) => {
    const r = request;
    const f = (col) => r.filters?.find(x => x.col === col);
    if (r.op === 'select' && r.table === 'lead_tasks') {
      const owner = f('owner')?.value;
      return { rows: db.tasks.filter(t => t.owner === owner && t.state === 'active' && t.pool !== 'nurses' && !t.assigned_by) };
    }
    if (r.op === 'select' && r.table === 'ats') return { rows: db.hot.filter(h => f('id').value.includes(h.id)) };
    db.writes.push(r);
    if (r.op === 'update') {
      const ids = f('lead_id')?.value;
      return { rows: ids ? ids.map(id => ({ lead_id: id })) : [{ lead_id: 7 }] };
    }
    return { rows: [] };
  })
}));

const { syncLeaves, validateTasksRequest } = await import('./tasks.js');

beforeEach(() => { db.writes.length = 0; db.tasks = []; db.hot = []; });
const updates = () => db.writes.filter(w => w.op === 'update' && w.table === 'lead_tasks');
const leave = (person, from, to) => ({ id: 'abc12345', person, from, to });
const task = (id, extra = {}) => ({ lead_id: id, owner: 'Harry', pool: 'new', state: 'active', due_date: '2026-11-14', assigned_by: null, ...extra });
const movedIds = () => updates().filter(u => u.values.assigned_by?.includes('on leave')).flatMap(u => u.filters.find(f => f.col === 'lead_id').value);

describe('syncLeaves', () => {
  it('moves only the New, Due and Existing leads of a person on leave, and marks them', async () => {
    db.tasks = [task(1), task(2, { due_date: '2026-11-10' }), task(3, { pool: 'existing', due_date: '2026-11-14' }), task(4, { due_date: null })];
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-13', '2026-11-20')]);
    expect(movedIds().sort()).toEqual([1, 2, 3, 4]);
    const u = updates().find(x => x.values.assigned_by === 'Harry (on leave)');
    expect(u.values.owner).toBe('Deeksha');
    expect(u.filters).toEqual(expect.arrayContaining([{ col: 'owner', op: 'eq', value: 'Harry' }, { col: 'state', op: 'eq', value: 'active' }, { col: 'assigned_by', op: 'is', value: null }]));
  });
  it('leaves Top priority, Assigned, Upcoming and Nurses leads where they are', async () => {
    db.tasks = [task(1), task(2), task(3, { due_date: '2026-11-20' }), task(4, { assigned_by: 'Deeksha Divakar' }), task(5, { pool: 'nurses' })];
    db.hot = [{ id: 2, 'Top Priority': 'WhatsApp' }];
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-14', '2026-11-14')]);
    expect(movedIds()).toEqual([1]); // 2 is Top priority, 3 is Upcoming, 4 was handed over, 5 is a Nurses lead
  });
  it('Deeksha on leave goes to Harry', async () => {
    db.tasks = [task(1, { owner: 'Deeksha' })];
    await syncLeaves('2026-11-14', [leave('Deeksha', '2026-11-14', '2026-11-14')]);
    expect(updates().some(u => u.values.owner === 'Harry' && u.values.assigned_by === 'Deeksha (on leave)')).toBe(true);
  });
  it('brings the open leads back when the leave is over', async () => {
    await syncLeaves('2026-11-21', [leave('Harry', '2026-11-13', '2026-11-20')]);
    const back = updates().find(u => u.values.owner === 'Harry');
    expect(back.values.assigned_by).toBeNull();
    expect(back.filters).toEqual(expect.arrayContaining([{ col: 'assigned_by', op: 'eq', value: 'Harry (on leave)' }, { col: 'owner', op: 'eq', value: 'Deeksha' }]));
    expect(movedIds()).toEqual([]);
  });
  it('moves nothing while both are on leave, and a leave that has not started does nothing', async () => {
    db.tasks = [task(1), task(2, { owner: 'Deeksha' })];
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-14', '2026-11-14'), leave('Deeksha', '2026-11-14', '2026-11-14')]);
    expect(movedIds()).toEqual([]);
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-20', '2026-11-22')]);
    expect(movedIds()).toEqual([]);
  });
  it('records the moves', async () => {
    db.tasks = [task(1)];
    await syncLeaves('2026-11-14', [leave('Harry', '2026-11-14', '2026-11-14')]);
    const events = db.writes.filter(w => w.table === 'task_events').flatMap(w => w.values).filter(e => e.detail.startsWith('leave cover'));
    expect(events).toEqual([expect.objectContaining({ lead_id: 1, person: 'Deeksha', kind: 'assigned', detail: 'leave cover for Harry' })]);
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
