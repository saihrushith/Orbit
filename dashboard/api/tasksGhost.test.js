import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ tasks: [], ats: [], writes: [] }));
vi.mock('./_lib/orbitData.js', () => ({
  callData: vi.fn(async ({ request }) => {
    const r = request;
    const f = (col) => r.filters?.find(x => x.col === col);
    if (r.op === 'select' && r.table === 'lead_tasks') return { rows: db.tasks };
    if (r.op === 'select' && r.table === 'ats') return { rows: db.ats.filter(a => f('id').value.includes(a.id)) };
    db.writes.push(r);
    return { rows: [] };
  })
}));

const { pruneGhostTasks } = await import('./tasks.js');

beforeEach(() => { db.tasks = []; db.ats = []; db.writes.length = 0; });

describe('pruneGhostTasks', () => {
  it('removes the tasks whose ATS row is gone and keeps the others', async () => {
    db.tasks = [{ lead_id: 10 }, { lead_id: 11 }, { lead_id: 12 }];
    db.ats = [{ id: 10 }];
    expect(await pruneGhostTasks(Date.parse('2026-11-16T10:00:00+05:30'))).toBe(2);
    expect(db.writes).toHaveLength(1);
    expect(db.writes[0]).toMatchObject({ op: 'delete', table: 'lead_tasks' });
    expect(db.writes[0].filters[0].value).toEqual([11, 12]);
  });
  it('only looks at tasks older than ten minutes and younger than two weeks', async () => {
    const calls = [];
    const { callData } = await import('./_lib/orbitData.js');
    callData.mockImplementationOnce(async ({ request }) => { calls.push(request); return { rows: [] }; });
    await pruneGhostTasks(Date.parse('2026-11-16T10:00:00+05:30'));
    expect(calls[0].filters).toEqual([{ col: 'created_at', op: 'gte', value: '2026-11-02T10:00:00+05:30' }, { col: 'created_at', op: 'lt', value: '2026-11-16T09:50:00+05:30' }]);
  });
  it('removes nothing when the ATS read comes back empty (a read problem, not a batch of ghosts)', async () => {
    db.tasks = [{ lead_id: 10 }, { lead_id: 11 }];
    db.ats = [];
    expect(await pruneGhostTasks()).toBe(0);
    expect(db.writes).toEqual([]);
  });
});
