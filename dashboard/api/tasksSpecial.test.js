import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ ats: [], tasks: [], events: [], writes: [] }));
vi.mock('./_lib/orbitData.js', () => ({
  callData: vi.fn(async ({ request }) => {
    const r = request;
    const f = (col) => r.filters?.find(x => x.col === col);
    if (r.op === 'select' && r.table === 'ats') {
      const col = f('Qualified Lead') ? 'Qualified Lead' : 'Top Priority';
      return { rows: db.ats.filter(a => String(a[col] ?? '') !== '') };
    }
    if (r.op === 'select' && r.table === 'lead_tasks') return { rows: db.tasks.filter(t => f('lead_id').value.includes(t.lead_id)) };
    if (r.op === 'select' && r.table === 'task_events') return { rows: db.events.filter(e => f('lead_id').value.includes(e.lead_id)) };
    db.writes.push(r);
    return { rows: r.op === 'upsert' ? r.values.map(v => ({ lead_id: v.lead_id, owner: v.owner, pool: v.pool })) : [] };
  })
}));

const { syncSpecialLeads } = await import('./tasks.js');

beforeEach(() => { db.ats = []; db.tasks = []; db.events = []; db.writes.length = 0; });
const writesTo = (op) => db.writes.filter(w => w.table === 'lead_tasks' && w.op === op);

describe('syncSpecialLeads', () => {
  it('gives a Qualified Lead to Harry as a Positive lead, whoever had it', async () => {
    db.ats = [{ id: 11, References: 'Marketing Leads', 'Qualified Lead': 'QL' }, { id: 12, References: 'Migration Leads', 'Qualified Lead': 'call back' }, { id: 13, References: 'Migration Leads', 'Qualified Lead': '  ' }];
    db.tasks = [{ lead_id: 11, owner: 'Vivek', pool: 'existing', state: 'active' }];
    await syncSpecialLeads('2026-11-14');
    expect(writesTo('update')[0].values).toMatchObject({ owner: 'Harry', state: 'closed', closed_reason: 'positive' });
    expect(writesTo('update')[0].filters[0].value).toEqual([11]);
    expect(writesTo('upsert')[0].values).toEqual([expect.objectContaining({ lead_id: 12, owner: 'Harry', state: 'closed', closed_reason: 'positive' })]);
  });
  it('ignores a single letter in Qualified Lead (the team writes d or h there for who works the lead)', async () => {
    db.ats = [{ id: 41, References: 'Migration Leads', 'Qualified Lead': 'd' }, { id: 42, References: 'Migration Leads', 'Qualified Lead': 'H' }, { id: 43, References: 'Migration Leads', 'Qualified Lead': ' ql ' }];
    await syncSpecialLeads('2026-11-14');
    expect(writesTo('upsert')[0].values).toEqual([expect.objectContaining({ lead_id: 43, owner: 'Harry', closed_reason: 'positive' })]);
  });
  it('leaves a lead that is already a Positive lead of Harry, and a Nurses lead, alone', async () => {
    db.ats = [{ id: 11, References: 'Migration Leads', 'Qualified Lead': 'QL' }, { id: 12, References: 'Sales team', 'Qualified Lead': 'QL' }];
    db.tasks = [{ lead_id: 11, owner: 'Harry', pool: 'existing', state: 'closed', closed_reason: 'positive' }, { lead_id: 12, owner: 'Deeksha', pool: 'nurses', state: 'active' }];
    await syncSpecialLeads('2026-11-14');
    expect(db.writes).toEqual([]);
  });
  it('gives a Top Priority lead to the owner of its reference, and opens a closed one again', async () => {
    db.ats = [{ id: 21, References: 'Marketing Leads', 'Top Priority': 'WhatsApp' }, { id: 22, References: 'Migration Leads', 'Top Priority': 'Yes' }, { id: 23, References: 'Migration Leads', 'Top Priority': 'Yes' }, { id: 24, References: 'Sales team', 'Top Priority': 'Yes' }];
    db.tasks = [{ lead_id: 23, owner: 'Harry', pool: 'existing', state: 'closed', closed_reason: 'dead' }];
    await syncSpecialLeads('2026-11-14');
    const made = writesTo('upsert')[0].values;
    expect(made).toEqual([expect.objectContaining({ lead_id: 21, owner: 'Vivek', state: 'active', due_date: '2026-11-14' }), expect.objectContaining({ lead_id: 22, owner: expect.stringMatching(/^(Deeksha|Harry)$/), state: 'active' })]);
    expect(writesTo('update')[0].values).toMatchObject({ state: 'active', closed_reason: null, due_date: '2026-11-14' });
    expect(writesTo('update')[0].filters[0].value).toEqual([23]);
  });
  it('moves a Qualified Lead to Harry only once, so a later handover is not undone', async () => {
    db.ats = [{ id: 11, References: 'Migration Leads', 'Qualified Lead': 'QL' }];
    db.tasks = [{ lead_id: 11, owner: 'Vivek', pool: 'existing', state: 'active' }];
    db.events = [{ lead_id: 11, kind: 'special', detail: 'qualified' }];
    await syncSpecialLeads('2026-11-14');
    expect(db.writes).toEqual([]);
  });
  it('records the Qualified move so it is not repeated', async () => {
    db.ats = [{ id: 11, References: 'Migration Leads', 'Qualified Lead': 'QL' }];
    await syncSpecialLeads('2026-11-14');
    expect(db.writes.filter(w => w.table === 'task_events').flatMap(w => w.values).filter(e => e.kind === 'special')).toEqual([expect.objectContaining({ lead_id: 11, detail: 'qualified' })]);
  });
  it('Top Priority wins over Qualified Lead while it is set', async () => {
    db.ats = [{ id: 31, References: 'Migration Leads', 'Qualified Lead': 'QL', 'Top Priority': 'Yes' }];
    db.tasks = [{ lead_id: 31, owner: 'Harry', pool: 'existing', state: 'closed', closed_reason: 'positive' }];
    await syncSpecialLeads('2026-11-14');
    expect(writesTo('update')).toHaveLength(1);
    expect(writesTo('update')[0].values).toMatchObject({ state: 'active' });
  });
});
