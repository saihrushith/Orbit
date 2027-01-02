// Pure helpers for the ATS sheet grid: Excel/Sheets-style value filters, sorting and per-user views.
// A filter is the list of values a person has ticked for a column; '' stands for "(Blanks)".

export const BLANK_LABEL = '(Blanks)';
const DATE_COLUMN_RE = /date|timestamp/i;

export function cellText(value) {
  return value === null || value === undefined ? '' : String(value);
}

export function isDateColumn(column) {
  return DATE_COLUMN_RE.test(column);
}

// Sheet dates are dd/mm/yyyy, optionally followed by a time ("21/10/2026, 14:30"); ISO dates also parse.
export function parseSheetDate(text) {
  const s = cellText(text).trim();
  if (!s) return null;
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[,\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const [, d, mo, y, h = 0, mi = 0, se = 0] = m;
    const t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
    return Number.isNaN(t) ? null : t;
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const [, y, mo, d, h = 0, mi = 0, se = 0] = m;
    const t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

const NUMBER_RE = /^-?\d+(\.\d+)?$/;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Ascending comparison of two cell texts. Blanks always sort last, like Sheets.
export function compareCells(a, b, dateColumn = false) {
  const x = cellText(a).trim();
  const y = cellText(b).trim();
  if (!x || !y) return !x && !y ? 0 : !x ? 1 : -1;
  if (dateColumn) {
    const dx = parseSheetDate(x);
    const dy = parseSheetDate(y);
    if (dx !== null && dy !== null) return dx - dy;
    if (dx !== null) return -1;
    if (dy !== null) return 1;
  }
  if (NUMBER_RE.test(x) && NUMBER_RE.test(y)) return Number(x) - Number(y);
  return collator.compare(x, y);
}

// Keeps only columns that still exist and well-formed values, so a stale saved view can't break the grid.
export function normalizeView(raw, columns) {
  const known = new Set(columns);
  const view = { filters: {}, sort: null, widths: {} };
  if (!raw || typeof raw !== 'object') return view;
  for (const [col, values] of Object.entries(raw.filters || {})) {
    if (known.has(col) && Array.isArray(values)) view.filters[col] = values.map(cellText);
  }
  if (raw.sort && known.has(raw.sort.column) && (raw.sort.direction === 'asc' || raw.sort.direction === 'desc')) {
    view.sort = { column: raw.sort.column, direction: raw.sort.direction };
  }
  for (const [col, w] of Object.entries(raw.widths || {})) {
    if (known.has(col) && Number.isFinite(w)) view.widths[col] = Math.min(800, Math.max(48, Math.round(w)));
  }
  return view;
}

function matchesSearch(row, columns, needle) {
  return columns.some(c => cellText(row[c]).toLowerCase().includes(needle));
}

// Rows that pass every column filter (optionally ignoring one column) and the quick search.
export function filterRows(rows, columns, view, search = '', ignoreColumn = null) {
  const active = Object.entries(view.filters || {})
    .filter(([col]) => col !== ignoreColumn)
    .map(([col, values]) => [col, new Set(values)]);
  const needle = search.trim().toLowerCase();
  return rows.filter(row =>
    active.every(([col, allowed]) => allowed.has(cellText(row[col]).trim())) &&
    (!needle || matchesSearch(row, columns, needle))
  );
}

export function sortRows(rows, sort, pk) {
  if (!sort) return [...rows].sort((a, b) => Number(a[pk]) - Number(b[pk]));
  const dateColumn = isDateColumn(sort.column);
  const dir = sort.direction === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = cellText(a[sort.column]).trim();
    const y = cellText(b[sort.column]).trim();
    // Blanks stay at the bottom in both directions.
    if (!x || !y) return !x && !y ? Number(a[pk]) - Number(b[pk]) : !x ? 1 : -1;
    return dir * compareCells(x, y, dateColumn) || Number(a[pk]) - Number(b[pk]);
  });
}

// The checklist for a column's filter: values available under the other columns' filters, with counts.
export function distinctValues(rows, column) {
  const counts = new Map();
  for (const row of rows) {
    const v = cellText(row[column]).trim();
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  const dateColumn = isDateColumn(column);
  return [...counts.entries()]
    .sort(([a], [b]) => compareCells(a, b, dateColumn))
    .map(([value, count]) => ({ value, label: value || BLANK_LABEL, count }));
}

// Turns the popover's result (null = everything ticked) into the stored filter list.
export function applyColumnFilter(view, column, selected, sortDirection) {
  const filters = { ...view.filters };
  if (selected === null) delete filters[column];
  else filters[column] = [...selected];
  let sort = view.sort;
  if (sortDirection) sort = { column, direction: sortDirection };
  else if (sort?.column === column) sort = null;
  return { ...view, filters, sort };
}

// What the copied cells put on the clipboard so Google Sheets and Excel paste them into separate cells: tab-separated
// text (a cell holding a tab, line break or quote is wrapped in quotes) plus the same cells as an HTML table.
export function toClipboardTable(rows) {
  const quote = (v) => (/[\t\n\r"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const esc = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');
  return {
    text: rows.map(r => r.map(quote).join('\t')).join('\n'),
    html: '<table>' + rows.map(r => '<tr>' + r.map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</table>'
  };
}

// Parses what Excel or Google Sheets put on the clipboard: tab-separated rows, where a cell holding a
// tab, line break or quote is wrapped in quotes ("" inside means a literal quote).
export function parseClipboardTable(text, delimiter = '\t') {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let atCellStart = true;
  const s = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"' && atCellStart) { quoted = true; atCellStart = false; continue; }
    if (ch === delimiter) { row.push(cell); cell = ''; atCellStart = true; continue; }
    if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; atCellStart = true; continue; }
    cell += ch;
    atCellStart = false;
  }
  if (s.length) { row.push(cell); rows.push(row); }
  return rows;
}

const normHeader = (s) => String(s).trim().toLowerCase().replace(/[^a-z0-9]/g, '');

// Guesses whether the first pasted row is a header: at least half of its filled cells are ATS column names.
export function detectHeaderRow(table, columns) {
  const names = new Set(columns.map(normHeader));
  const filled = (table[0] || []).filter(c => c.trim());
  const matched = filled.filter(c => names.has(normHeader(c)));
  return matched.length > 0 && matched.length >= filled.length / 2;
}

// For each pasted column, the ATS column it goes into (null = not imported). With a header row, columns
// are matched by name; otherwise by position starting at startColumn. The person can change any of these.
export function defaultMapping(table, columns, hasHeader, startColumn = columns[0]) {
  const width = Math.max(0, ...table.map(r => r.length));
  // A header row that repeats a name (the email lists use "F1"/"F2" both for the first/last name and for follow-ups)
  // cannot be matched by name: its columns go in by position, the same order as the sheet's own columns.
  const names = (table[0] || []).map(normHeader).filter(Boolean);
  if (hasHeader && new Set(names).size < names.length) return Array.from({ length: width }, (_, i) => columns[i] ?? null);
  if (hasHeader) {
    const byName = new Map(columns.map(c => [normHeader(c), c]));
    const used = new Set();
    return Array.from({ length: width }, (_, i) => {
      const col = byName.get(normHeader(table[0][i] ?? ''));
      if (!col || used.has(col)) return null;
      used.add(col);
      return col;
    });
  }
  const start = Math.max(0, columns.indexOf(startColumn));
  return Array.from({ length: width }, (_, i) => columns[start + i] ?? null);
}

// Builds the rows to add. Blank rows are skipped; filled cells in a column that is not imported are counted.
export function buildPastedRows(table, mapping, hasHeader) {
  const rows = [];
  let skippedEmpty = 0;
  let unplacedCells = 0;
  for (const cells of hasHeader ? table.slice(1) : table) {
    const row = {};
    cells.forEach((value, i) => {
      if (value === '') return;
      if (mapping[i]) row[mapping[i]] = value;
      else if (value.trim()) unplacedCells++;
    });
    if (Object.values(row).some(v => v.trim())) rows.push(row);
    else skippedEmpty++;
  }
  return { rows, skippedEmpty, unplacedCells };
}
