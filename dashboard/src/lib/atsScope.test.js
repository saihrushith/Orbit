import { describe, expect, it } from 'vitest';
import { marketingPhones, phoneAllowed, prepareScopedRows, scopeOfReference, scopeRows } from './atsScope.js';

const rows = [
  { References: 'Marketing Leads', PhoneNumber: '+61 400 000 111' },
  { References: 'marketing organic leads', PhoneNumber: '0400000222' },
  { References: 'Migration Leads', PhoneNumber: '0400000333' },
  { References: 'Website Leads', PhoneNumber: '0400000444' },
  { References: '', PhoneNumber: '0400000555' },
  { PhoneNumber: '0400000666' }
];

describe('ATS scope', () => {
  it('sends a Reference containing "marketing" (any case) to marketing and everything else to migration', () => {
    expect(scopeOfReference('Marketing Leads')).toBe('marketing');
    expect(scopeOfReference('Facebook MARKETING')).toBe('marketing');
    expect(scopeOfReference('Scania Leads')).toBe('marketing');
    expect(scopeOfReference('toyota leads')).toBe('marketing');
    expect(scopeOfReference(' Orbit AU Website ')).toBe('marketing');
    expect(scopeOfReference('Website Leads')).toBe('migration');
    expect(scopeOfReference('Migration Leads')).toBe('migration');
    expect(scopeOfReference('')).toBe('migration');
    expect(scopeOfReference(undefined)).toBe('migration');
  });

  it('splits the rows with no overlap and no loss', () => {
    const m = scopeRows(rows, 'marketing');
    const g = scopeRows(rows, 'migration');
    expect(m).toHaveLength(2);
    expect(g).toHaveLength(4);
    expect(m.length + g.length).toBe(rows.length);
    expect(scopeRows(rows, undefined)).toBe(rows);
  });

  it('fills a blank Reference in marketing, leaves migration blank, and refuses the other dashboard\'s Reference', () => {
    expect(prepareScopedRows([{ Name: 'a' }], 'marketing').rows[0].References).toBe('Marketing Leads');
    expect(prepareScopedRows([{ Name: 'a' }], 'migration').rows[0]).toEqual({ Name: 'a' });
    expect(prepareScopedRows([{ References: 'Migration Leads' }], 'marketing').problem).toMatch(/Row 1.*Migration dashboard/);
    expect(prepareScopedRows([{ References: 'Marketing Leads' }], 'migration').problem).toMatch(/Marketing dashboard/);
    expect(prepareScopedRows([{ References: 'Marketing Leads' }], 'marketing').rows).toHaveLength(1);
    const all = [{ a: 1 }];
    expect(prepareScopedRows(all, undefined).rows).toBe(all);
  });

  it('keeps a phone in the dashboard of its row; unknown phones are migration', () => {
    const marketing = marketingPhones(rows);
    expect(phoneAllowed('400000111', 'marketing', marketing)).toBe(true);
    expect(phoneAllowed('400000111', 'migration', marketing)).toBe(false);
    expect(phoneAllowed('400000333', 'migration', marketing)).toBe(true);
    expect(phoneAllowed('499999999', 'migration', marketing)).toBe(true);
    expect(phoneAllowed('499999999', 'marketing', marketing)).toBe(false);
    expect(phoneAllowed('400000111', undefined, marketing)).toBe(true);
  });
});
