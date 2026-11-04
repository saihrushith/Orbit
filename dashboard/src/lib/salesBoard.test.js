import { describe, expect, it } from 'vitest';
import { averageCopyToComment, buildBoard } from './salesBoard.js';

const day = {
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
  5: { 'Full Name': 'Anu', PhoneNumber: '+919', Position: 'Skilled Migration Nurses', Status: 'Sourced', 'Latest Comments': 'called' },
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
  it('totals and per-person counts; changes without a name get their own line', () => {
    expect(b.totals).toEqual({ added: 1, comments: 3, rowsUpdated: 2, copies: 1 });
    expect(b.people).toEqual([{ name: 'Asha', comments: 2, copies: 1 }, { name: 'Sheet or workflow', comments: 1, copies: 0 }]);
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
