import { describe, expect, it } from 'vitest';
import { applyRowFilters, columnOptions, filterSummary } from './RowFilters.jsx';

const header = ['Name', 'Position', 'Region'];
const rows = [['Ana', 'OT', 'Australia'], ['Ben', 'Sonographer', 'Australia'], ['Cai', 'OT', ''], ['Dee', 'Radiographer', 'NZ']];

describe('row filters', () => {
  it('filters like the sheet: values per column, blanks as (Blanks), plus a search over every column', () => {
    expect(applyRowFilters(rows, { 1: ['OT'] }).map(r => r[0])).toEqual(['Ana', 'Cai']);
    expect(applyRowFilters(rows, { 1: ['OT'], 2: ['(Blanks)'] }).map(r => r[0])).toEqual(['Cai']);
    expect(applyRowFilters(rows, {}, 'nz').map(r => r[0])).toEqual(['Dee']);
    expect(applyRowFilters(rows, { 1: [] })).toBe(rows);
  });
  it('offers the values a column still has under the other filters, most common first', () => {
    expect(columnOptions(rows, { 2: ['Australia'] }, '', 1)).toEqual([{ value: 'OT', count: 1 }, { value: 'Sonographer', count: 1 }]);
    expect(columnOptions(rows, {}, '', 1)[0]).toEqual({ value: 'OT', count: 2 });
  });
  it('writes the filters in words for the downloaded file', () => {
    expect(filterSummary(header, { 1: ['OT', 'Sonographer'] }, 'ana')).toBe('Position: OT, Sonographer | Search: ana');
  });
});
