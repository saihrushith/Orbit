import { describe, expect, it } from 'vitest';
import { rateText, summarizeCustomers } from './customers.js';

const row = (over) => ({ lead_id: 1, name: 'Rosa', reference: 'Migration Leads', position: 'Radiographer', owner: 'Harry', converted_by: 'Harry', converted_at: '2026-11-20T10:00:00+05:30', note: '', came: '2026-11-10', ...over });

describe('summarizeCustomers', () => {
  const rows = [
    row({ lead_id: 1 }),
    row({ lead_id: 2, owner: 'Deeksha', converted_at: '2026-11-22T09:00:00+05:30', came: '2026-11-21', reference: 'Social selling', position: 'Sonographer' }),
    row({ lead_id: 3, owner: 'Harry', converted_at: '2026-10-05T09:00:00+05:30', came: null })
  ];
  const s = summarizeCustomers(rows, { Deeksha: 40, Harry: 160 }, '2026-11-23');

  it('counts customers, recent ones and the conversion rate against the leads the people worked', () => {
    expect(s.total).toBe(3);
    expect(s.last7).toBe(2);
    expect(s.last30).toBe(2);   // the October one is older than 30 days
    expect(s.leads).toBe(200);
    expect(s.rate).toBeCloseTo(0.015);
    expect(s.byPerson).toEqual([{ person: 'Deeksha', customers: 1, leads: 40, rate: 0.025 }, { person: 'Harry', customers: 2, leads: 160, rate: 0.0125 }]);
  });
  it('measures the days from arrival to conversion only where the arrival is known', () => {
    expect(s.avgDays).toBe(5.5); // 10 days and 1 day
    expect(s.medianDays).toBe(5.5);
  });
  it('groups by reference and position, per month and per day', () => {
    expect(s.byReference[0]).toEqual({ label: 'Migration Leads', n: 2 });
    expect(s.byPosition.map(p => p.label)).toEqual(['Radiographer', 'Sonographer']);
    expect(s.monthly.at(-1)).toEqual({ month: '2026-11', n: 2 });
    expect(s.monthly.find(m => m.month === '2026-10').n).toBe(1);
    expect(s.daily.at(-1)).toEqual({ day: '2026-11-23', n: 0 });
    expect(s.daily.find(d => d.day === '2026-11-22').n).toBe(1);
  });
  it('has no rate and no averages when nothing was converted', () => {
    const empty = summarizeCustomers([], { Vivek: 0 }, '2026-11-23');
    expect(empty).toMatchObject({ total: 0, rate: null, avgDays: null, medianDays: null });
    expect(rateText(0, 0)).toBe('–');
    expect(rateText(3, 200)).toBe('1.5%');
  });
});
