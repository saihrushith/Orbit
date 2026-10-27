import { describe, expect, it } from 'vitest';
import {
  applyColumnFilter, compareCells, distinctValues, buildPastedRows, defaultMapping, detectHeaderRow, filterRows, normalizeView, parseClipboardTable, parseSheetDate, sortRows, toClipboardTable
} from './atsGrid.js';

const COLUMNS = ['Date', 'Full Name', 'Status'];
const rows = [
  { id: 2, Date: '21/10/2026', 'Full Name': 'Asha', Status: 'Sourced' },
  { id: 3, Date: '02/01/2026, 09:15', 'Full Name': 'ben', Status: 'Interviewed' },
  { id: 4, Date: '', 'Full Name': 'Chen', Status: null },
  { id: 5, Date: '15/03/2025', 'Full Name': 'dana', Status: 'Sourced ' },
];
const empty = { filters: {}, sort: null, widths: {} };

describe('parseSheetDate', () => {
  it('reads dd/mm/yyyy with and without a time', () => {
    expect(parseSheetDate('21/10/2026')).toBe(Date.UTC(2026, 9, 21));
    expect(parseSheetDate('02/01/2026, 09:15')).toBe(Date.UTC(2026, 0, 2, 9, 15));
    expect(parseSheetDate('2026-10-21')).toBe(Date.UTC(2026, 9, 21));
    expect(parseSheetDate('next week')).toBeNull();
  });
});

describe('compareCells', () => {
  it('puts blanks last and compares numbers numerically', () => {
    expect(compareCells('', 'a')).toBeGreaterThan(0);
    expect(compareCells('9', '10')).toBeLessThan(0);
    expect(compareCells('item 2', 'item 10')).toBeLessThan(0);
  });
});

describe('filterRows', () => {
  it('keeps rows whose value is ticked, treating surrounding spaces and empty cells like Sheets', () => {
    const view = { ...empty, filters: { Status: ['Sourced', ''] } };
    expect(filterRows(rows, COLUMNS, view).map(r => r.id)).toEqual([2, 4, 5]);
  });

  it('can ignore one column so its own checklist still lists every value', () => {
    const view = { ...empty, filters: { Status: ['Interviewed'] } };
    expect(filterRows(rows, COLUMNS, view, '', 'Status')).toHaveLength(4);
  });

  it('applies the quick search across all columns, case-insensitively', () => {
    expect(filterRows(rows, COLUMNS, empty, 'DANA').map(r => r.id)).toEqual([5]);
  });
});

describe('sortRows', () => {
  it('keeps sheet order when nothing is sorted', () => {
    expect(sortRows([rows[2], rows[0]], null, 'id').map(r => r.id)).toEqual([2, 4]);
  });

  it('sorts date columns by date, newest first, with blanks at the bottom', () => {
    const sorted = sortRows(rows, { column: 'Date', direction: 'desc' }, 'id');
    expect(sorted.map(r => r.id)).toEqual([2, 3, 5, 4]);
  });

  it('sorts text without case sensitivity', () => {
    const sorted = sortRows(rows, { column: 'Full Name', direction: 'asc' }, 'id');
    expect(sorted.map(r => r['Full Name'])).toEqual(['Asha', 'ben', 'Chen', 'dana']);
  });
});

describe('distinctValues', () => {
  it('lists each value once with its count, blanks labelled', () => {
    expect(distinctValues(rows, 'Status')).toEqual([
      { value: 'Interviewed', label: 'Interviewed', count: 1 },
      { value: 'Sourced', label: 'Sourced', count: 2 },
      { value: '', label: '(Blanks)', count: 1 },
    ]);
  });
});

describe('applyColumnFilter', () => {
  it('stores ticked values and the sort, and clears both on reset', () => {
    let view = applyColumnFilter(empty, 'Status', new Set(['Sourced']), 'asc');
    expect(view.filters.Status).toEqual(['Sourced']);
    expect(view.sort).toEqual({ column: 'Status', direction: 'asc' });
    view = applyColumnFilter(view, 'Status', null, null);
    expect(view.filters).toEqual({});
    expect(view.sort).toBeNull();
  });
});

describe('normalizeView', () => {
  it('drops columns that no longer exist and clamps widths', () => {
    const view = normalizeView({
      filters: { Status: ['Sourced'], Gone: ['x'] },
      sort: { column: 'Gone', direction: 'asc' },
      widths: { 'Full Name': 5000, Date: 'wide' },
    }, COLUMNS);
    expect(view).toEqual({ filters: { Status: ['Sourced'] }, sort: null, widths: { 'Full Name': 800 } });
  });
});

describe('parseClipboardTable', () => {
  it('splits tab-separated rows and keeps quoted line breaks, tabs and quotes', () => {
    const text = 'Asha\t"Line 1\nLine 2"\t"She said ""hi"""\r\nBen\t\t"a\tb"\r\n';
    expect(parseClipboardTable(text)).toEqual([
      ['Asha', 'Line 1\nLine 2', 'She said "hi"'],
      ['Ben', '', 'a\tb'],
    ]);
  });

  it('keeps a quote that is not at the start of a cell as text', () => {
    expect(parseClipboardTable('5" screen\tx')).toEqual([['5" screen', 'x']]);
  });
});

describe('pasted rows', () => {
  const cols = ['Date', 'Full Name', 'Email', 'Status'];

  it('matches a header row by name in any order, ignoring case and spacing', () => {
    const table = [['status', 'FULL NAME '], ['Sourced', 'Asha'], ['', '']];
    expect(detectHeaderRow(table, cols)).toBe(true);
    const mapping = defaultMapping(table, cols, true);
    expect(mapping).toEqual(['Status', 'Full Name']);
    expect(buildPastedRows(table, mapping, true)).toEqual({ rows: [{ Status: 'Sourced', 'Full Name': 'Asha' }], skippedEmpty: 1, unplacedCells: 0 });
  });

  it('treats data as data, placing columns by position from the chosen start column', () => {
    const table = [['Asha', 'a@x.com'], ['Ben', '']];
    expect(detectHeaderRow(table, cols)).toBe(false);
    const mapping = defaultMapping(table, cols, false, 'Full Name');
    expect(buildPastedRows(table, mapping, false).rows).toEqual([{ 'Full Name': 'Asha', Email: 'a@x.com' }, { 'Full Name': 'Ben' }]);
  });

  it('counts filled cells that would not be imported', () => {
    const table = [['Full Name', 'Salary'], ['Asha', '100']];
    expect(detectHeaderRow(table, cols)).toBe(true);
    const mapping = defaultMapping(table, cols, true);
    expect(mapping).toEqual(['Full Name', null]);
    expect(buildPastedRows(table, mapping, true).unplacedCells).toBe(1);
    expect(buildPastedRows([['x', 'y', 'z']], defaultMapping([['x', 'y', 'z']], cols, false, 'Email'), false).unplacedCells).toBe(1);
  });
});

describe('toClipboardTable', () => {
  it('keeps cells apart for Sheets: tabs between cells, quotes around cells with line breaks or quotes, and an HTML table', () => {
    const { text, html } = toClipboardTable([['a', 'line1\nline2', 'say "hi"'], ['b', '', 'x<y']]);
    expect(text).toBe('a\t"line1\nline2"\t"say ""hi"""\nb\t\tx<y');
    expect(parseClipboardTable(text)).toEqual([['a', 'line1\nline2', 'say "hi"'], ['b', '', 'x<y']]);
    expect(html).toBe('<table><tr><td>a</td><td>line1<br>line2</td><td>say "hi"</td></tr><tr><td>b</td><td></td><td>x&lt;y</td></tr></table>');
  });
});
