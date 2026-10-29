import { describe, expect, it } from 'vitest';
import {
  addDays, bucketedSeries, bucketsFor, change, countBy, dataQuality, inRange, leadSourceOf, normalizePosition, normalizeReference,
  normalizeStage, parseLeadDate, previousRange, rangeFor, summarize, toChatLeadRecords, toCsv, toLeadRecords, todayInIst, topWithOther, REFERENCE_GROUPS
} from './leadAnalytics.js';

describe('parseLeadDate', () => {
  it('reads the formats the sheet really contains, day-first', () => {
    expect(parseLeadDate('29/09/2026')).toBe('2026-09-29');
    expect(parseLeadDate('5/9/2026')).toBe('2026-09-05');
    expect(parseLeadDate('2026-09-29')).toBe('2026-09-29');
    expect(parseLeadDate('2026-09-29T04:05:00.000Z')).toBe('2026-09-29');
  });
  it('rejects blanks, junk and impossible dates', () => {
    for (const v of ['', null, undefined, 'n', '31/02/2026', '2026-13-01', '12/12/1999', 'yesterday']) expect(parseLeadDate(v)).toBeNull();
  });
});

describe('dates and ranges', () => {
  it('uses the IST calendar day, which is ahead of UTC', () => {
    expect(todayInIst(new Date('2026-10-21T20:00:00Z'))).toBe('2026-10-22');
    expect(todayInIst(new Date('2026-10-22T10:00:00Z'))).toBe('2026-10-22');
  });
  it('builds the presets from today', () => {
    const t = '2026-10-22';
    expect(rangeFor('today', t)).toEqual({ from: t, to: t });
    expect(rangeFor('yesterday', t)).toEqual({ from: '2026-10-21', to: '2026-10-21' });
    expect(rangeFor('last7', t)).toEqual({ from: '2026-10-16', to: t });
    expect(rangeFor('last30', t)).toEqual({ from: '2026-09-23', to: t });
    expect(rangeFor('thisMonth', t)).toEqual({ from: '2026-10-01', to: t });
    expect(rangeFor('lastMonth', t)).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(rangeFor('lastMonth', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(rangeFor('all', t, { earliest: '2026-08-01' })).toEqual({ from: '2026-08-01', to: t });
  });
  it('accepts a custom range in either order and falls back to today', () => {
    expect(rangeFor('custom', '2026-10-22', { custom: { from: '2026-10-10', to: '2026-10-05' } })).toEqual({ from: '2026-10-05', to: '2026-10-10' });
    expect(rangeFor('custom', '2026-10-22', { custom: { from: '', to: '' } })).toEqual({ from: '2026-10-22', to: '2026-10-22' });
  });
  it('compares with the period of the same length just before', () => {
    expect(previousRange({ from: '2026-10-16', to: '2026-10-22' })).toEqual({ from: '2026-10-09', to: '2026-10-15' });
    expect(previousRange({ from: '2026-10-22', to: '2026-10-22' })).toEqual({ from: '2026-10-21', to: '2026-10-21' });
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('uses daily buckets for short ranges and weekly ones for long ranges', () => {
    expect(bucketsFor({ from: '2026-10-16', to: '2026-10-22' })).toHaveLength(7);
    const weekly = bucketsFor({ from: '2026-01-01', to: '2026-10-22' });
    expect(weekly[0].from).toBe('2026-01-01');
    expect(weekly[weekly.length - 1].to).toBe('2026-10-22');
    expect(weekly.length).toBeLessThan(50);
    // contiguous, no gaps and no overlaps
    for (let i = 1; i < weekly.length; i++) expect(weekly[i].from).toBe(addDays(weekly[i - 1].to, 1));
  });
});

describe('reading the free-text columns', () => {
  it('matches references ignoring case and spacing, and keeps the unknown ones visible', () => {
    expect(normalizeReference('Marketing leads')).toBe('Marketing Leads');
    expect(normalizeReference('  migration   leads ')).toBe('Migration Leads');
    expect(normalizeReference('Organic Leads Migration')).toBe('Organic Leads Migration');
    expect(normalizeReference('website leads')).toBe('Website Leads');
    expect(normalizeReference('Some New Campaign')).toBe('Other');
    expect(normalizeReference('')).toBe('No reference');
  });
  it('separates real stages from free text typed into Status', () => {
    expect(normalizeStage('sourced')).toBe('Sourced');
    expect(normalizeStage('Screening (Melbourne Call)')).toBe('Screening (Melbourne Call)');
    expect(normalizeStage('https://www.facebook.com/reel/2603364290095425/')).toBe('Other (free text)');
    expect(normalizeStage('whatsapp ')).toBe('Other (free text)');
    expect(normalizeStage('')).toBe('No status');
  });
  it('tidies position spelling so the same job is counted once', () => {
    expect(normalizePosition('occupational  therapist')).toBe('Occupational Therapist');
    expect(normalizePosition('OCCUPATIONAL THERAPIST')).toBe('Occupational Therapist');
    expect(normalizePosition(null)).toBe('No position');
  });
  it('reads the lead source from the comments', () => {
    expect(leadSourceOf('Lead Source: Organic/Direct\nRegistration Status: Not started')).toBe('Organic/Direct');
    expect(leadSourceOf('Lead Source: Meta/WhatsApp Ads  Qualification: x')).toBe('Meta/WhatsApp Ads');
    expect(leadSourceOf('Lead Source: Facebook Lead Ad: New Leads ad')).toBe('Facebook Lead Ad');
    expect(leadSourceOf('Lead Source: Yes')).toBe('Not recorded');
    expect(leadSourceOf('nothing here')).toBe('Not recorded');
  });
});

const rows = [
  { Date: '22/10/2026', References: 'Marketing Leads', Position: 'Nurse', Status: 'Sourced', Email: 'a@x.com', 'Screening Date': '25/10/2026' },
  { Date: '2026-10-22', References: 'Marketing leads', Position: 'nurse', Status: 'whatsapp ', 'Candidate Follow-up Date': '23/10/2026' },
  { Date: '22/10/2026', References: 'Migration Leads', Position: '485 visa', Status: 'Sourced' },
  { Date: '21/10/2026', References: 'Toyota Leads', Position: 'Technician', Status: 'Sourced' },
  { Date: '21/10/2026', References: 'Organic Leads', Position: '', Status: '' },
  { Date: '', References: 'Marketing Leads', Position: 'Nurse', Status: 'Sourced' }
];
const records = toLeadRecords(rows);

describe('counting leads', () => {
  it('counts a day, by reference, with the no-date row left out of every date range', () => {
    const today = inRange(records, { from: '2026-10-22', to: '2026-10-22' });
    expect(today).toHaveLength(3);
    expect(summarize(today)).toMatchObject({ total: 3, marketing: 2, migration: 1, organic: 0, screenings: 1, followUps: 1, withEmail: 1 });
    const both = inRange(records, { from: '2026-10-21', to: '2026-10-22' });
    expect(both).toHaveLength(5);
    expect(summarize(both)).toMatchObject({ otherSources: 1, organic: 1 });
  });
  it('builds the per-day series for the chart', () => {
    const range = { from: '2026-10-20', to: '2026-10-22' };
    const series = bucketedSeries(inRange(records, range), bucketsFor(range), r => r.group, REFERENCE_GROUPS);
    expect(series.map(s => s.total)).toEqual([0, 2, 3]);
    expect(series[2].by).toEqual({ 'Marketing Leads': 2, 'Migration Leads': 1, Organic: 0, 'Other sources': 0 });
    expect(series[1].by).toEqual({ 'Marketing Leads': 0, 'Migration Leads': 0, Organic: 1, 'Other sources': 1 });
  });
  it('sorts breakdowns and folds a long tail', () => {
    const c = countBy(records, r => r.position);
    expect(c[0]).toEqual({ key: 'Nurse', count: 3 });
    expect(topWithOther(c, 2)).toHaveLength(3);
    expect(topWithOther(c, 2)[2].count).toBe(c.slice(2).reduce((s, x) => s + x.count, 0));
    expect(topWithOther(c, 10)).toBe(c);
  });
  it('reports the gaps in the data', () => {
    expect(dataQuality(records)).toMatchObject({ total: 6, noDate: 1, noPosition: 1, noStatus: 1, freeTextStatus: 1 });
  });
  it('describes the change against the previous period', () => {
    expect(change(12, 10)).toEqual({ pct: 20, direction: 'up' });
    expect(change(5, 10)).toEqual({ pct: -50, direction: 'down' });
    expect(change(3, 0)).toEqual({ pct: null, direction: 'new' });
    expect(change(0, 0)).toEqual({ pct: null, direction: 'flat' });
  });
});

describe('toCsv', () => {
  it('quotes commas and quotes, and defuses spreadsheet formulas', () => {
    const csv = toCsv(['Day', 'Note'], [['2026-10-22', 'a, "b"'], ['2026-10-21', '=SUM(A1)'], ['2026-10-20', -3]]);
    expect(csv).toBe('Day,Note\r\n2026-10-22,"a, ""b"""\r\n2026-10-21,\'=SUM(A1)\r\n2026-10-20,-3');
  });
});

describe('chat leads', () => {
  const parse = (v) => Date.parse(v);
  it('puts a lead on the IST day of their first message, with source and position from the ATS row', () => {
    const chats = [
      { phone: '+61 400 111 222', created_at: '2026-10-25T20:00:00Z' }, // 01:30 on the 26th in IST
      { phone: '919999999999', created_at: '2026-10-25T17:00:00Z', email: 'a@b.co' } // 22:30 on the 25th in IST
    ];
    const ats = [{ PhoneNumber: '61400111222', References: 'Migration Leads', Position: '189 visa', Status: 'Sourced' }];
    const recs = toChatLeadRecords(chats, ats, parse);
    expect(recs.map(r => r.date)).toEqual(['2026-10-26', '2026-10-25']);
    expect(recs[0]).toMatchObject({ reference: 'Migration Leads', position: '189 Visa' });
    expect(recs[1]).toMatchObject({ reference: 'No reference', hasEmail: true });
    expect(todayInIst(new Date('2026-10-25T20:00:00Z'))).toBe('2026-10-26');
  });
});

describe('exact date preset', () => {
  it('is that one day, or today until a date is picked', () => {
    expect(rangeFor('date', '2026-10-27', { custom: { from: '2026-10-24' } })).toEqual({ from: '2026-10-24', to: '2026-10-24' });
    expect(rangeFor('date', '2026-10-27', { custom: { from: '' } })).toEqual({ from: '2026-10-27', to: '2026-10-27' });
  });
});
