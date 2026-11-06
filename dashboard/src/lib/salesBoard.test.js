import { describe, expect, it } from 'vitest';
import { MAX_SPAN_DAYS, buildBoard, categoryCounts, priorityLeads, salesRange } from './salesBoard.js';

const data = {
  day: '2026-11-04', to: '2026-11-04',
  edits: [
    { row_id: 5, at: '2026-11-04T05:30:00.000Z', by: 'Asha', column: 'Status' },
    { row_id: 9, at: '2026-11-04T05:40:00.000Z', by: 'Asha', column: 'Latest Comments' }
  ],
  events: [
    { row_id: 5, kind: 'added', at: '2026-11-04T04:00:00.000Z', by_name: null },
    { row_id: 5, kind: 'comment', at: '2026-11-04T05:00:00.000Z', by_name: 'Asha' },
    { row_id: 5, kind: 'comment', at: '2026-11-04T07:00:00.000Z', by_name: null },
    { row_id: 9, kind: 'comment', at: '2026-11-04T06:00:00.000Z', by_name: 'Asha' }
  ],
  added: { 5: { at: '2026-11-04T04:00:00.000Z', estimated: false }, 9: { at: '2026-10-20T04:00:00.000Z', estimated: true } },
  history: {
    5: [{ at: '2026-11-04T05:00:00.000Z', by: 'Asha', text: 'called, no answer' }, { at: '2026-11-04T07:00:00.000Z', by: '', text: 'spoke, interested' }],
    9: [{ at: '2026-10-21T04:00:00.000Z', by: 'Ravi', text: 'first call' }, { at: '2026-11-04T06:00:00.000Z', by: 'Asha', text: 'follow-up' }]
  }
};
const ats = {
  5: { 'Full Name': 'Anu', PhoneNumber: '+919', References: 'Migration Leads', Position: 'Skilled Migration Nurses', Status: 'Sourced', 'Latest Comments': 'called', Category: 'Hot', 'Top Priority': 'Yes' },
  9: { 'Full Name': 'Ravi' }
};

describe('buildBoard', () => {
  const b = buildBoard(data, ats);
  it('lists leads added or updated in the period, newest activity first', () => {
    expect(b.rows.map(r => r.id)).toEqual([5, 9]); // the last update of row 5 (07:00) is newer than row 9 (06:00)
    expect(b.rows[0]).toMatchObject({ name: 'Anu', updates: 2, added: true, lastCommentAt: '2026-11-04T07:00:00.000Z', category: 'Hot', topPriority: true });
    expect(b.rows[1]).toMatchObject({ id: 9, added: false, addedEstimated: true, updates: 1, topPriority: false, category: '' });
  });
  it('keeps every comment update of the row and the time from added to the first one', () => {
    expect(b.rows[0].history).toHaveLength(2);
    expect(b.rows[0].addedToFirstMs).toBe(3_600_000);              // added 04:00, first comment 05:00
    expect(b.rows[0].addedToLastMs).toBe(3 * 3_600_000);            // latest of the period 07:00
    expect(b.rows[1].addedToFirstMs).toBe(86_400_000);              // estimated added time, first comment a day later
    expect(buildBoard({ day: '2026-11-04', events: [{ row_id: 1, kind: 'added', at: '2026-11-04T04:00:00.000Z' }], added: {} }, {}).rows[0].addedToFirstMs).toBeNull();
  });
  it('totals; changes without a name get their own line', () => {
    expect(b.totals).toEqual({ added: 1, comments: 3, rowsUpdated: 2, waiting: 0 });
    expect(b.people.map(p => p.name)).toEqual(['Asha', 'Sheet or workflow']);
  });
  it('per person: comments, leads worked, status changes, first and last activity', () => {
    const asha = b.people.find(p => p.name === 'Asha');
    expect(asha).toMatchObject({ comments: 2, leads: 2, statusChanges: 1, firstAt: '2026-11-04T05:00:00.000Z', lastAt: '2026-11-04T06:00:00.000Z' });
  });
  it('lists the leads nobody has called yet, oldest wait first', () => {
    const w = buildBoard({ day: '2026-11-04', events: [{ row_id: 1, kind: 'added', at: '2026-11-04T04:00:00.000Z' }, { row_id: 2, kind: 'added', at: '2026-11-04T03:00:00.000Z' }],
      added: { 1: { at: '2026-11-04T04:00:00.000Z' }, 2: { at: '2026-11-04T03:00:00.000Z' } }, history: {} }, {});
    expect(w.waiting.map(r => r.id)).toEqual([2, 1]);
    expect(w.totals.waiting).toBe(2);
  });
  it('counts comment updates per IST hour and groups by reference and position', () => {
    expect(b.hours[10]).toEqual({ hour: 10, comments: 1 }); // 05:00 UTC = 10:30 IST
    expect(b.hours[11].comments).toBe(1);                   // 06:00 UTC
    expect(b.hours[12].comments).toBe(1);                   // 07:00 UTC
    expect(b.byReference.find(g => g.name === 'Migration Leads')).toEqual({ name: 'Migration Leads', added: 1, touched: 1, comments: 2 });
    expect(b.byReference.find(g => g.name === '(blank)')).toMatchObject({ added: 0, touched: 1, comments: 1 });
  });
  it('works over several days: the period decides what counts as added', () => {
    const two = buildBoard({ ...data, day: '2026-11-03', to: '2026-11-04' }, ats);
    expect(two.totals.comments).toBe(3);
    expect(two.rows.find(r => r.id === 5).added).toBe(true);
  });
});

describe('priorityLeads and categoryCounts', () => {
  const all = {
    1: { 'Full Name': 'A', References: 'Migration Leads', 'Top Priority': 'Form', Category: 'Hot', PhoneNumber: '+1' },
    2: { 'Full Name': 'B', References: 'Sales team', 'Top Priority': 'Yes', Category: 'Warm' },   // not a counted reference
    3: { 'Full Name': 'C', References: 'Marketing Leads', 'Top Priority': '', Category: 'Cold' },
    4: { 'Full Name': 'D', References: 'Marketing Leads', 'Top Priority': 'WhatsApp', Category: '' }
  };
  it('lists the counted leads marked Top Priority, newest first', () => {
    expect(priorityLeads(all).map(r => r.id)).toEqual([4, 1]);
    expect(priorityLeads(all)[1]).toMatchObject({ name: 'A', category: 'Hot', phone: '+1' });
  });
  it('splits the counted leads into Hot, Warm, Cold and not set', () => {
    expect(categoryCounts(all)).toEqual({ Hot: 1, Warm: 0, Cold: 1, 'Not set': 1 });
  });
});

describe('salesRange', () => {
  const today = '2026-11-05';
  it('gives the preset periods', () => {
    expect(salesRange('today', today)).toEqual({ from: today, to: today });
    expect(salesRange('yesterday', today)).toEqual({ from: '2026-11-04', to: '2026-11-04' });
    expect(salesRange('last7', today)).toEqual({ from: '2026-10-30', to: today });
    expect(salesRange('last30', today)).toEqual({ from: '2026-10-07', to: today });
  });
  it('puts a custom period right', () => {
    expect(salesRange('custom', today, { from: '2026-11-03', to: '2026-11-04' })).toEqual({ from: '2026-11-03', to: '2026-11-04' });
    expect(salesRange('custom', today, { from: '2026-11-04', to: '2026-11-01' })).toEqual({ from: '2026-11-01', to: '2026-11-04' });   // reversed
    expect(salesRange('custom', today, { from: '2026-11-04', to: '2027-01-01' }).to).toBe(today);                                      // future end
    expect(salesRange('custom', today, { from: '2026-08-01', to: today })).toEqual({ from: '2026-08-01', to: '2026-08-31' });          // cut to a month
    expect(MAX_SPAN_DAYS).toBe(31);
    expect(salesRange('custom', today, { from: 'nope' })).toEqual({ from: today, to: today });
  });
});
