import { describe, expect, it } from 'vitest';
import { personInsights, statusOf } from './personInsights';
import { summarizeTasks } from './taskRules';

const lead = (id, over = {}) => ({ lead_id: id, name: `Lead ${id}`, phone: `+614000000${id}`, reference: 'Marketing Leads', position: 'Nurse', comment: '', came: '2026-11-13T09:00:00+05:30', first: null, last: null, comments: 0, state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null, ...over });

describe('personInsights', () => {
  const rows = [
    lead(1, { first: '2026-11-13T09:10:00+05:30', last: '2026-11-13T09:10:00+05:30', comments: 1, step: 1, due_date: '2026-11-16' }),
    lead(2, { first: '2026-11-13T11:00:00+05:30', last: '2026-11-13T12:00:00+05:30', comments: 2, state: 'closed', closed_reason: 'positive', reference: 'Radiographer Leads', position: 'Radiographer' }),
    lead(3, { came: '2026-11-12T10:00:00+05:30' }),
    lead(4, { came: '2026-11-12T10:30:00+05:30', first: '2026-11-14T10:30:00+05:30', comments: 1, state: 'closed', closed_reason: 'dead' })
  ];
  const ins = personInsights(rows, Date.parse('2026-11-13T12:00:00+05:30'));
  it('counts who was reached and how fast', () => {
    expect(ins).toMatchObject({ total: 4, contacted: 3, notContacted: 1 });
    expect(ins.contactRate).toBe(0.75);
    expect(ins.fastestMs).toBe(10 * 60_000);
    expect(ins.slowestMs).toBe(48 * 3_600_000);
    expect(ins.buckets.map(b => b.n)).toEqual([1, 0, 1, 0, 1]); // 10 min, 2 h, 48 h
  });
  it('says where each lead stands', () => {
    expect(rows.map(statusOf)).toEqual(['In followups', 'Positive', 'Not contacted', 'Dead lead']);
    expect(ins.status.map(s => s.n)).toEqual([1, 1, 1, 1, 0, 0]);
  });
  it('groups by day, reference and position, and lists who waited longest', () => {
    expect(ins.byDay.map(d => [d.day, d.came, d.contacted])).toEqual([['2026-11-13', 2, 2], ['2026-11-12', 2, 1]]);
    expect(ins.byReference[0]).toMatchObject({ reference: 'Marketing Leads', leads: 3, contacted: 2 });
    expect(ins.byPosition.map(p => p.position)).toEqual(['Nurse', 'Radiographer']);
    expect(ins.waiting).toHaveLength(1);
    expect(ins.waiting[0]).toMatchObject({ lead_id: 3, waitingMs: 26 * 3_600_000 });
  });
  it('is empty and calm without leads', () => {
    expect(personInsights([])).toMatchObject({ total: 0, contacted: 0, contactRate: null, avgFirstTouchMs: null });
  });
});

describe('summarizeTasks: how a person works', () => {
  it('counts weekdays, save speed and active days', () => {
    const events = [
      { at: '2026-11-12T10:00:30+05:30', lead_id: 1, person: 'Vivek', kind: 'saved', detail: 'dead', opened_at: '2026-11-12T10:00:00+05:30' },  // Thursday, 30 s
      { at: '2026-11-12T10:05:00+05:30', lead_id: 2, person: 'Vivek', kind: 'saved', detail: 'positive', opened_at: '2026-11-12T10:00:00+05:30' }, // 5 min
      { at: '2026-11-13T10:00:00+05:30', lead_id: 3, person: 'Vivek', kind: 'saved', detail: 'other', opened_at: '2026-11-13T09:59:50+05:30' } // Friday, 10 s
    ];
    const tasks = [1, 2, 3].map(id => ({ lead_id: id, owner: 'Vivek', pool: 'new', state: 'closed', due_date: null, step: 0, closed_reason: 'dead', created_at: '2026-11-12T09:00:00+05:30' }));
    const o = summarizeTasks(tasks, events, { today: '2026-11-13', from: '2026-11-07', to: '2026-11-13' }).Vivek;
    expect(o.weekdays[4]).toBe(2);
    expect(o.weekdays[5]).toBe(1);
    expect(o.saveSpeed).toEqual([1, 1, 0, 1, 0]);
    expect(o.fastestSeconds).toBe(10);
    expect(o.slowestSeconds).toBe(300);
    expect(o.activeDays).toBe(2);
    expect(o.avgPerActiveDay).toBe(1.5);
    expect(o.medianFirstTouchHours).toBeCloseTo(1.083, 2);
  });
});
