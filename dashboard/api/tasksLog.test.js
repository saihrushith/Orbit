import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ log: [], writes: [] }));
vi.mock('./_lib/orbitData.js', () => ({
  callData: vi.fn(async ({ request }) => {
    const r = request;
    if (r.op === 'select' && r.table === 'lead_followups') {
      const id = r.filters.find(f => f.col === 'lead_id').value;
      return { rows: db.log.filter(x => x.lead_id === id).map(x => ({ lead_id: x.lead_id, [r.columns.split(',')[1]]: x[r.columns.split(',')[1]] })) };
    }
    db.writes.push(r);
    return { rows: [] };
  })
}));

const { appendFollowup, validateTasksRequest } = await import('./tasks.js');
const { commentTextFor, stepColumn } = await import('../src/lib/taskRules.js');
const { commentGroupOf } = await import('../src/lib/atsInsights.js');
const { denied } = await import('./db.js');

beforeEach(() => { db.log = []; db.writes.length = 0; });
const written = () => db.writes.find(w => w.table === 'lead_followups').values[0];

describe('the comment log', () => {
  it('keeps the comment of each step in its own column', async () => {
    await appendFollowup(7, { step: 0, owner: 'Harry' }, 'Not responding');
    expect(written()).toMatchObject({ lead_id: 7, owner: 'Harry', first_contact: 'Not responding' });
    db.writes.length = 0;
    await appendFollowup(7, { step: 3, owner: 'Harry' }, 'Not responding');
    expect(written()).toMatchObject({ followup3: 'Not responding' });
    expect(written().first_contact).toBeUndefined(); // the other columns are not touched
  });
  it('joins comments saved at the same step', async () => {
    db.log = [{ lead_id: 7, followup1: 'called, will call back' }];
    await appendFollowup(7, { step: 1, owner: 'Deeksha' }, 'Not responding');
    expect(written().followup1).toBe('called, will call back | Not responding');
  });
  it('maps the steps to the five columns', () => {
    expect([0, 1, 2, 3, 4, 5, 9, undefined].map(stepColumn)).toEqual(['first_contact', 'followup1', 'followup2', 'followup3', 'followup4', 'followup4', 'followup4', 'first_contact']);
  });
  it('is only read and written by the tasks function', () => {
    expect(denied({ id: 'a', role: 'admin' }, { table: 'lead_followups', op: 'select' })).toBe('Not available');
  });
  it('opening a closed lead again needs a real lead', () => {
    expect(validateTasksRequest({ action: 'reopen', leadId: 7 })).toEqual({ action: 'reopen', leadId: 7 });
    expect(() => validateTasksRequest({ action: 'reopen', leadId: 1 })).toThrow('Invalid lead');
  });
});

describe('a dead lead needs its reason', () => {
  it('is written "Dead lead - <reason>" and still counts as a dead lead', () => {
    expect(commentTextFor('dead', 'wrong number')).toBe('Dead lead - wrong number');
    expect(commentTextFor('dead', '')).toBe('Dead lead');
    expect(commentTextFor('positive', 'wants a call')).toBe('Positive - wants a call');
    expect(commentTextFor('not_responding', 'phone off')).toBe('Followup - Not Responding - phone off');
    expect(commentTextFor('not_responding', '')).toBe('Followup - Not Responding');
    expect(commentTextFor('converted', 'paid the fee')).toBe('Converted - paid the fee');
    expect(commentTextFor('converted', '')).toBe('Converted');
    expect(commentGroupOf('Followup - Not Responding - phone off')).toBe('Not responding');
    expect(commentGroupOf('Not responding - old style')).toBe('Not responding');
    expect(commentGroupOf('Converted - paid the fee')).toBe('Converted');
    expect(commentGroupOf('Dead lead - not interested in Australia')).toBe('Dead lead - not responded');
    expect(commentGroupOf('Dead lead - no WhatsApp')).toBe('Dead lead - no WhatsApp');
    expect(commentGroupOf('dead lead - wants a call back')).toBe('Dead lead - not responded');
  });
  it('is refused without a reason', () => {
    expect(() => validateTasksRequest({ action: 'save', leadId: 7, kind: 'dead', text: '' })).toThrow('Write why');
    expect(validateTasksRequest({ action: 'save', leadId: 7, kind: 'dead', text: ' wrong number ' })).toMatchObject({ kind: 'dead', text: 'wrong number' });
  });
});
