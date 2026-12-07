import { describe, expect, it } from 'vitest';
import { versionResults, versionVerdict } from './abResults';

const rows = (version, contacts, positive) => Array.from({ length: contacts }, (_, i) => ({
  Version: version, 'Mailing Date': '2026-12-01', Status: i < positive ? 'Responded' : 'Not Responded', Response: i < positive ? 'Warm' : ''
}));

describe('version results', () => {
  it('counts only contacts that were given a version and emailed', () => {
    const results = versionResults([...rows('A', 3, 1), { Version: '', 'Main Sent Date': 'x', Status: 'Responded' }, { Version: 'B' },
      { Version: 'B', 'Main Sent Date': 'x', Status: 'Do Not Contact', 'Lead Class': 'Cold' }]);
    expect(results).toMatchObject([{ version: 'A', contacts: 3, replies: 1, positive: 1, rate: 33.3 }, { version: 'B', contacts: 1, optOuts: 1, positive: 0 }]);
  });
  it('waits for enough contacts, then says whether the lead is real', () => {
    expect(versionVerdict(versionResults([...rows('A', 50, 20), ...rows('B', 50, 1)]))).toMatch(/Too early/);
    expect(versionVerdict(versionResults([...rows('A', 200, 6), ...rows('B', 200, 30)]))).toMatch(/Version B is ahead of version A/);
    expect(versionVerdict(versionResults([...rows('A', 200, 10), ...rows('B', 200, 12)]))).toMatch(/No clear winner/);
  });
});
