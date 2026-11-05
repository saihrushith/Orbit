import { toCsv } from './leadAnalytics.js';

// Saves a table as a CSV file the browser downloads (UTF-8 with a byte order mark so Excel reads names and symbols right).
export function downloadCsv(filename, header, rows) {
  const name = String(filename || 'analytics').replace(/[^a-z0-9._-]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'analytics';
  const url = URL.createObjectURL(new Blob(['﻿', toCsv(header, rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name.endsWith('.csv') ? name : `${name}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
