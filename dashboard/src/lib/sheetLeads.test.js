import { describe, expect, it } from 'vitest';
import { checkMetaLeads, inDays, rowsOfPhones, templateOnlyLeads } from './sheetLeads.js';

const row = (phone9, day, kind = 'whatsapp') => ({ phone9, day, kind, campaign: '', table: 't' });

describe('checkMetaLeads', () => {
  it('holds when the lead sheet rows are the ATS leads from Meta plus the repeats', () => {
    const rows = [row('111', '2026-11-04'), row('111', '2026-11-05'), row('222', '2026-11-04', 'form')];
    const c = checkMetaLeads(rows, [{ phone9: '111' }, { phone9: '222' }]);
    expect(c).toMatchObject({ ok: true, rows: 3, ats: 2, duplicates: 1, missingFromAts: [], notInSheets: [] });
  });
  it('fails and names the people when a lead sheet person is not in the ATS count, or the other way round', () => {
    const c = checkMetaLeads([row('111', 'd'), row('222', 'd')], [{ phone9: '111' }, { phone9: '333' }]);
    expect(c.ok).toBe(false);
    expect(c.missingFromAts).toEqual(['222']);
    expect(c.notInSheets).toEqual(['333']);
  });
});

describe('helpers', () => {
  it('a person who only opened with the ad message counts once, unless a feed has them', () => {
    const feed = [row('111', '2026-11-01')];
    expect(templateOnlyLeads({ 111: '2026-11-04', 222: '2026-11-04', 333: true }, feed)).toEqual([{ phone9: '222', day: '2026-11-04', kind: 'whatsapp', campaign: '', table: 'ad message' }]);
  });
  it('keeps rows inside the days, and the rows of the people the ATS filters leave', () => {
    const rows = [row('111', '2026-11-03'), row('222', '2026-11-04'), row('333', '2026-11-09')];
    expect(inDays(rows, '2026-11-03', '2026-11-05').map(r => r.phone9)).toEqual(['111', '222']);
    expect(rowsOfPhones(rows, [{ phone9: '222' }]).map(r => r.phone9)).toEqual(['222']);
  });
});
