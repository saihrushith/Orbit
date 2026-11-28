import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ tasks: [], writes: [] }));
vi.mock('./_lib/orbitData.js', () => ({
  callData: vi.fn(async ({ request }) => {
    const r = request;
    const f = (col) => r.filters?.find(x => x.col === col);
    if (r.op === 'select' && r.table === 'lead_tasks') return { rows: db.tasks.filter(t => f('lead_id').value.includes(t.lead_id)) };
    if (r.op === 'update' && r.table === 'lead_tasks') {
      db.writes.push(r);
      const hit = db.tasks.filter(t => f('lead_id').value.includes(t.lead_id) && t.state === f('state').value && t.pool === f('pool').value && t.owner !== f('owner').value);
      return { rows: hit.map(t => ({ lead_id: t.lead_id })) };
    }
    db.writes.push(r);
    return { rows: [] };
  })
}));

const { assignMany, validateTasksRequest } = await import('./tasks.js');

beforeEach(() => { db.tasks = []; db.writes.length = 0; });
const ctx = (member, me) => ({ to: 'Harry', member, me, today: '2026-11-13', holidays: new Set() });
const sales = { role: 'ats', name: 'Deeksha Divakar', accessProfile: 'Deeksha' };
const admin = { role: 'admin', name: 'Admin' };
const updates = () => db.writes.filter(w => w.op === 'update');

describe('assignMany', () => {
  it('moves the open leads of a person to someone else in one update per kind of lead', async () => {
    db.tasks = [1, 2, 3].map(id => ({ lead_id: id + 10, owner: 'Deeksha', pool: 'new', state: 'active' }));
    const r = await assignMany([11, 12, 13], ctx(sales, 'Deeksha'));
    expect(r).toEqual({ moved: 3, skipped: 0 });
    expect(updates()).toHaveLength(1);
    expect(updates()[0].values).toMatchObject({ owner: 'Harry', state: 'active', assigned_by: 'Deeksha Divakar' });
    expect(db.writes.find(w => w.table === 'task_events').values).toHaveLength(3);
  });
  it('a Positive lead stays Positive, a dead lead is opened again, and each kind is its own update', async () => {
    db.tasks = [{ lead_id: 11, owner: 'Deeksha', pool: 'new', state: 'closed', closed_reason: 'positive' }, { lead_id: 12, owner: 'Deeksha', pool: 'new', state: 'closed', closed_reason: 'dead' }];
    await assignMany([11, 12], ctx(sales, 'Deeksha'));
    const byReason = Object.fromEntries(updates().map(u => [u.filters.find(f => f.col === 'closed_reason').value, u.values]));
    expect(byReason.positive.state).toBeUndefined();
    expect(byReason.dead).toMatchObject({ state: 'active', closed_reason: null });
  });
  it('a sales person cannot move the leads of someone else, and nothing is moved to the person who already has them', async () => {
    db.tasks = [{ lead_id: 11, owner: 'Vivek', pool: 'new', state: 'active' }, { lead_id: 12, owner: 'Harry', pool: 'new', state: 'active' }, { lead_id: 13, owner: 'Deeksha', pool: 'new', state: 'active' }];
    const r = await assignMany([11, 12, 13], ctx(sales, 'Deeksha'));
    expect(r).toEqual({ moved: 1, skipped: 2 });
  });
  it('an admin can move the leads of anyone', async () => {
    db.tasks = [{ lead_id: 11, owner: 'Vivek', pool: 'new', state: 'active' }, { lead_id: 12, owner: 'Deeksha', pool: 'existing', state: 'active' }];
    const r = await assignMany([11, 12], ctx(admin, null));
    expect(r).toEqual({ moved: 2, skipped: 0 });
  });
  it('writes nothing when nothing can move', async () => {
    db.tasks = [{ lead_id: 11, owner: 'Harry', pool: 'new', state: 'active' }];
    expect(await assignMany([11, 99], ctx(admin, null))).toEqual({ moved: 0, skipped: 2 });
    expect(db.writes).toEqual([]);
  });
});

describe('validateTasksRequest: assignMany', () => {
  it('needs real lead ids, at most 2000, and a person', () => {
    expect(validateTasksRequest({ action: 'assignMany', leadIds: [5, 5, 6], to: 'Harry' })).toEqual({ action: 'assignMany', leadIds: [5, 6], to: 'Harry' });
    expect(() => validateTasksRequest({ action: 'assignMany', leadIds: [], to: 'Harry' })).toThrow('between 1 and');
    expect(() => validateTasksRequest({ action: 'assignMany', leadIds: [1], to: 'Harry' })).toThrow('between 1 and');
    expect(() => validateTasksRequest({ action: 'assignMany', leadIds: Array.from({ length: 2001 }, (_, i) => i + 2), to: 'Harry' })).toThrow('between 1 and');
    expect(() => validateTasksRequest({ action: 'assignMany', leadIds: [5], to: 'Sirisha' })).toThrow('Pick Vivek');
  });
});
