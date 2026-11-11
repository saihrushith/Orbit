import { describe, expect, it } from 'vitest';
import { COUNTED_REFERENCES, istDayOf, istDayRange, summarizeDaily, validateSalesRequest } from './sales-board.js';

describe('IST days', () => {
  it('cuts the day at midnight in India', () => {
    expect(istDayRange('2026-11-04')).toEqual({ from: '2026-11-03T18:30:00.000Z', to: '2026-11-04T18:30:00.000Z' });
    expect(istDayOf('2026-11-03T18:29:59.000Z')).toBe('2026-11-03');
    expect(istDayOf('2026-11-03T18:30:00.000Z')).toBe('2026-11-04');
  });
});

describe('validateSalesRequest', () => {
  it('accepts a day, a run of days or a number of days only', () => {
    expect(validateSalesRequest({ action: 'day', day: '2026-11-04', x: 1 })).toEqual({ action: 'day', day: '2026-11-04', to: '2026-11-04' });
    expect(validateSalesRequest({ action: 'day', day: '2026-11-01', to: '2026-11-04' })).toEqual({ action: 'day', day: '2026-11-01', to: '2026-11-04' });
    expect(validateSalesRequest({ action: 'daily' })).toEqual({ action: 'daily', days: 30 });
    expect(() => validateSalesRequest({ action: 'day', day: '04/11/2026' })).toThrow(/Invalid day/);
    expect(() => validateSalesRequest({ action: 'day', day: '2026-02-31' })).toThrow(/Invalid day/);
    expect(() => validateSalesRequest({ action: 'day', day: '2026-11-04', to: '2026-11-01' })).toThrow(/Invalid day/);
    expect(() => validateSalesRequest({ action: 'day', day: '2026-09-01', to: '2026-11-04' })).toThrow(/at most 31 days/);
    expect(() => validateSalesRequest({ action: 'daily', days: 500 })).toThrow(/Invalid number/);
    expect(() => validateSalesRequest({ action: 'purge' })).toThrow(/Unknown action/);
  });
  it('takes an optional marketing / migration dashboard and refuses any other', () => {
    expect(validateSalesRequest({ action: 'day', day: '2026-11-04', scope: 'marketing' }).scope).toBe('marketing');
    expect(validateSalesRequest({ action: 'daily', scope: 'migration' }).scope).toBe('migration');
    expect(() => validateSalesRequest({ action: 'daily', scope: 'ats' })).toThrow(/Invalid dashboard/);
  });
  it('counts the same References as the shared list', () => {
    expect(COUNTED_REFERENCES).toContain('Migration Leads');
    expect(COUNTED_REFERENCES).not.toContain('Sales team');
  });
});

describe('summarizeDaily', () => {
  it('counts added leads and comment updates per IST day, newest first', () => {
    const events = [
      { kind: 'added', at: '2026-11-03T18:40:00.000Z' }, // 4 Nov 00:10 IST
      { row_id: 1, kind: 'comment', at: '2026-11-04T05:00:00.000Z' },
      { row_id: 2, kind: 'comment', at: '2026-11-04T06:00:00.000Z' },
      { row_id: 2, kind: 'comment', at: '2026-11-04T07:00:00.000Z' },
      { kind: 'added', at: '2026-11-03T10:00:00.000Z' }  // 3 Nov IST
    ];
    expect(summarizeDaily(events)).toEqual([{ day: '2026-11-04', added: 1, comments: 3, leads: 2 }, { day: '2026-11-03', added: 1, comments: 0, leads: 0 }]);
  });
});
