import { toCsv } from './leadAnalytics.js';

// Hands any Blob to the browser as a download.
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked later: some browsers have not started reading the file yet when the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function save(filename, text) {
  const name = String(filename || 'analytics').replace(/[^a-z0-9._-]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'analytics';
  downloadBlob(name.endsWith('.csv') ? name : `${name}.csv`, new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }));
}

// Saves a table as a CSV file the browser downloads (UTF-8 with a byte order mark so Excel reads names and symbols right).
export function downloadCsv(filename, header, rows) {
  save(filename, toCsv(header, rows));
}

// Saves several tables in ONE CSV file: a title line, the header and the rows of each table, with a blank line between tables.
export function downloadSections(filename, sections) {
  const lines = sections.flatMap(s => [[s.title], s.header, ...s.rows, []]);
  save(filename, toCsv(lines[0], lines.slice(1)));
}
