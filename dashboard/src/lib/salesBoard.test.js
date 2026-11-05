import { describe, expect, it } from 'vitest';
import { averageCopyToComment, buildBoard } from './salesBoard.js';

const day = {
  day: '2026-11-04',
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
  copies: [{ row_id: 5, at: '2026-11-04T04:30:00.000Z', user_name: 'Asha', user_email: 'a@x.com' }],
  added: { 5: { at: '2026-11-04T04:00:00.000Z', estimated: false }, 9: { at: '2026-10-20T04:00:00.000Z', estimated: true } },
  history: {
    5: [{ at: '2026-11-04T05:00:00.000Z', by: 'Asha', text: 'called, no answer' }, { at: '2026-11-04T07:00:00.000Z', by: '', text: 'spoke, interested' }],
    9: [{ at: '2026-10-21T04:00:00.000Z', by: 'Ravi', text: 'first call' }, { at: '2026-11-04T06:00:00.000Z', by: 'Asha', text: 'follow-up' }]
  }
};
const ats = {
  5: { 'Full Name': 'Anu', PhoneNumber: '+919', References: 'Migration Leads', Position: 'Skilled Migration Nurses', Status: 'Sourced', 'Latest Comments': 'called' },
  9: { 'Full Name': 'Ravi' }
};

describe('buildBoard', () => {
  const b = buildBoard(day, ats);
  it('lists leads added or updated that day, newest activity first', () => {
    expect(b.rows.map(r => r.id)).toEqual([5, 9]); // the last update of row 5 (07:00) is newer than row 9 (06:00)
    expect(b.rows[0]).toMatchObject({ name: 'Anu', updates: 2, addedToday: true, lastCommentAt: '2026-11-04T07:00:00.000Z', copies: 1 });
    expect(b.rows[1]).toMatchObject({ id: 9, addedToday: false, addedEstimated: true, updates: 1 });
  });
  it('keeps every comment update of the row and the time from added to the first one', () => {
    expect(b.rows[0].history).toHaveLength(2);
    expect(b.rows[0].addedToFirstMs).toBe(3_600_000);              // added 04:00, first comment 05:00
    expect(b.rows[0].addedToLastMs).toBe(3 * 3_600_000);            // latest of the day 07:00
    expect(b.rows[1].addedToFirstMs).toBe(86_400_000);              // estimated added time, first comment a day later
    expect(buildBoard({ events: [{ row_id: 1, kind: 'added', at: '2026-11-04T04:00:00.000Z' }], added: {} }, {}).rows[0].addedToFirstMs).toBeNull();
  });
  it('totals; changes without a name get their own line', () => {
    expect(b.totals).toMatchObject({ added: 1, comments: 3, rowsUpdated: 2, copies: 1, waiting: 0, copiedNoComment: 0, edits: 2 });
    expect(b.people.map(p => p.name)).toEqual(['Asha', 'Sheet or workflow']);
  });
  it('per person: leads worked, edits, status changes, first and last activity, first-call and copy-to-comment averages', () => {
    const asha = b.people.find(p => p.name === 'Asha');
    expect(asha).toMatchObject({ comments: 2, leads: 2, copies: 1, edits: 2, statusChanges: 1, firstAt: '2026-11-04T04:30:00.000Z', lastAt: '2026-11-04T06:00:00.000Z' });
    expect(asha.avgFirstResponseMs).toBe(3_600_000);   // she made the first comment of row 5 an hour after it was added (row 9's first comment was on an earlier day by Ravi)
    expect(asha.avgCopyToCommentMs).toBe(30 * 60_000); // copied 04:30, next comment 05:00
  });
  it('lists the leads nobody has called and the copied numbers without a comment', () => {
    const w = buildBoard({ day: '2026-11-04', events: [{ row_id: 1, kind: 'added', at: '2026-11-04T04:00:00.000Z' }, { row_id: 2, kind: 'added', at: '2026-11-04T03:00:00.000Z' }],
      copies: [{ row_id: 2, at: '2026-11-04T05:00:00.000Z', user_name: 'Asha' }], added: { 1: { at: '2026-11-04T04:00:00.000Z' }, 2: { at: '2026-11-04T03:00:00.000Z' } }, history: {} }, {});
    expect(w.waiting.map(r => r.id)).toEqual([2, 1]); // oldest wait first
    expect(w.copiedNoComment.map(r => r.id)).toEqual([2]);
    expect(w.totals.waiting).toBe(2);
  });
  it('counts activity per IST hour and groups by reference and position', () => {
    expect(b.hours[10]).toEqual({ hour: 10, comments: 1, copies: 1 }); // comment 05:00 UTC and copy 04:30 UTC = 10:30 and 10:00 IST
    expect(b.hours[11].comments).toBe(1);                              // 06:00 UTC
    expect(b.hours[12].comments).toBe(1);                              // 07:00 UTC
    expect(b.byReference.find(g => g.name === 'Migration Leads')).toEqual({ name: 'Migration Leads', added: 1, touched: 1, comments: 2 });
    expect(b.byReference.find(g => g.name === '(blank)')).toMatchObject({ added: 0, touched: 1, comments: 1 });
  });
});

describe('averageCopyToComment', () => {
  it('averages the copy-to-comment gaps that ended on the day', () => {
    const info = {
      1: { at: '2026-11-04T10:00:00.000Z', commentAt: '2026-11-04T10:04:00.000Z' },
      2: { at: '2026-11-04T09:00:00.000Z', commentAt: '2026-11-04T09:08:00.000Z' },
      3: { at: '2026-11-03T09:00:00.000Z', commentAt: '2026-11-03T09:30:00.000Z' },
      4: { at: '2026-11-04T09:00:00.000Z', commentAt: null }
    };
    expect(averageCopyToComment(info, '2026-11-04')).toBe(6 * 60_000);
    expect(averageCopyToComment({}, '2026-11-04')).toBeNull();
  });
});
