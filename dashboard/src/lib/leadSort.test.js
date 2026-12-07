import { describe, expect, it } from 'vitest';
import { CALLING_HOURS_FIRST, sortLeads } from './leadSort';

const lead = (name, date, ...zones) => ({ name, date, location: { zones: zones.map(tz => ({ tz })) } });
const rows = [
  lead('Unknown', '2026-12-05'),
  lead('New York', '2026-12-06', 'America/New_York'),
  lead('Auckland', '2026-12-04', 'Pacific/Auckland'),
  lead('Multiple zones', '2026-12-03', 'America/New_York', 'Europe/London')
];
const fields = { nameOf: row => row.name, dateOf: row => row.date, locationOf: row => row.location };
const names = (sort, time, options) => sortLeads(rows, sort, { ...fields, now: new Date(time), ...options }).map(row => row.name);

describe('lead sorting', () => {
  it('prioritizes any open local zone, then closed zones, then unknown', () => {
    expect(names(CALLING_HOURS_FIRST, '2026-12-07T08:00:00Z')).toEqual(['Multiple zones', 'New York', 'Auckland', 'Unknown']);
    expect(names(CALLING_HOURS_FIRST, '2026-12-07T07:59:00Z')).toEqual(['Auckland', 'New York', 'Multiple zones', 'Unknown']);
  });

  it('preserves the queue order within a calling-hours group', () => {
    expect(names(CALLING_HOURS_FIRST, '2026-12-07T13:00:00Z', { fallback: (a, b) => a.date.localeCompare(b.date) }))
      .toEqual(['Multiple zones', 'New York', 'Auckland', 'Unknown']);
  });

  it('supports both date directions and alphabetical order independently of the clock', () => {
    expect(names('newest')).toEqual(['New York', 'Unknown', 'Auckland', 'Multiple zones']);
    expect(names('oldest')).toEqual(['Multiple zones', 'Auckland', 'Unknown', 'New York']);
    expect(names('name')).toEqual(['Auckland', 'Multiple zones', 'New York', 'Unknown']);
  });
});
