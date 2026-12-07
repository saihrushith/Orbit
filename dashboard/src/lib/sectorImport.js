// A contact file for a new sector. Its table keeps the file's own column names and order.
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
// Columns the sender reads and writes under these exact names.
const SENDER = ['Status', 'Version', 'Main Sent Date', 'Responded Date', 'Reply Type', 'Reply Snippet', 'Auto Reply Date',
  'Bounce Date', 'Lead Class', 'Lead Reason', 'Original Message ID', 'Last Message ID', 'Valid/Invalid'];
// The team's sheet layout: these columns after "Mailing Date" hold the follow-up dates, in this order.
const TEAM_FOLLOWUPS = ['F', 'F1', 'F2', 'F3', 'Followup Cold'];
const MAX_COLUMNS = 60;

const columnName = (header) => String(header ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

export function parseCsv(text) {
  const source = String(text).replace(/^\uFEFF/, '');
  const first = source.slice(0, source.indexOf('\n') >>> 0);
  const separator = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === separator) { rows.at(-1).push(cell); cell = ''; }
    else if (char === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (char !== '\r') cell += char;
  }
  rows.at(-1).push(cell);
  return rows;
}

// A sent date has to be readable by the sender: yyyy-mm-dd. 12/5/2026 is read month first unless that is impossible.
const sentDate = (value) => {
  const m = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return value;
  const [month, day] = Number(m[1]) > 12 ? [m[2], m[1]] : [m[1], m[2]];
  return `${m[3]}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
};

// table: rows of cells, the first one the headers.
export function sectorContacts(table) {
  const [headers = [], ...body] = table.filter(row => row.some(cell => String(cell ?? '').trim()));
  const text = (cell) => String(cell ?? '').trim();
  let at = headers.findIndex(h => /^e-?mail([ _-]?(id|address))?$/i.test(text(h)));
  if (at < 0) at = headers.findIndex((h, i) => /e-?mail/i.test(text(h)) && body.some(row => EMAIL.test(text(row[i]))));
  if (at < 0) at = headers.findIndex((_, i) => body.length && body.filter(row => EMAIL.test(text(row[i]))).length > body.length / 2);
  if (at < 0) throw new Error('No email column found. The first row must be the headers, with one called Email.');

  const taken = new Set();
  const columns = [];
  headers.forEach((header, i) => {
    let name = columnName(header) || (i === at ? 'Email' : '');
    if (!name || columns.length >= MAX_COLUMNS) return;
    if (['id', '_orbit_id'].includes(name.toLowerCase())) name = `File ${name}`;
    name = SENDER.find(s => same(s, name)) ?? name;
    let unique = name;
    for (let n = 2; taken.has(unique.toLowerCase()); n++) unique = `${name.slice(0, 57)} ${n}`;
    taken.add(unique.toLowerCase());
    columns.push({ name: unique, header: name, i });
  });

  // which of the file's columns the sender uses under another name
  const emailColumn = columns.find(c => c.i === at);
  const colMap = {};
  if (emailColumn.name !== 'Email') colMap.Email = emailColumn.name;
  const mailing = columns.findIndex(c => same(c.header, 'Mailing Date'));
  if (mailing >= 0) {
    colMap['Main Sent Date'] = columns[mailing].name;
    TEAM_FOLLOWUPS.forEach((header, n) => {
      const column = columns.slice(mailing + 1).find(c => same(c.header, header));
      if (column) colMap[`Follow-up ${n + 1} Sent Date`] = column.name;
    });
  }
  const response = columns.find(c => same(c.header, 'Response'));
  if (response) colMap['Lead Class'] = response.name;
  // a second column that already has one of those names would be mixed up with it
  for (const column of columns) {
    if (colMap[column.name] && colMap[column.name] !== column.name) column.name = `${column.name} (file)`;
  }
  const sentColumns = new Set(Object.entries(colMap).filter(([key]) => /Sent Date$/.test(key)).map(([, name]) => name));
  for (const column of columns) if (/Sent Date$/.test(column.name)) sentColumns.add(column.name);

  const seen = new Set();
  const skipped = { noEmail: 0, duplicate: 0 };
  const rows = [];
  for (const row of body) {
    const email = text(row[at]).toLowerCase();
    if (!EMAIL.test(email)) { skipped.noEmail++; continue; }
    if (seen.has(email)) { skipped.duplicate++; continue; }
    seen.add(email);
    rows.push(Object.fromEntries(columns
      .map(c => [c.name, c === emailColumn ? email : sentColumns.has(c.name) ? sentDate(text(row[c.i])) : text(row[c.i])])
      .filter(([, value]) => value)));
  }
  return { columns: columns.map(c => c.name), colMap, rows, skipped };
}

// An Excel date cell as the sheet shows it (day or month first, from the cell's own format).
const cellText = (cell) => {
  if (!(cell.value instanceof Date)) return cell.text;
  const [y, m, d] = [cell.value.getUTCFullYear(), cell.value.getUTCMonth() + 1, cell.value.getUTCDate()];
  const format = String(cell.numFmt ?? '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  if (format.startsWith('y')) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return format.startsWith('d') ? `${d}/${m}/${y}` : `${m}/${d}/${y}`;
};

export async function readContactFile(file) {
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return sectorContacts(parseCsv(await file.text()));
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an .xlsx or .csv file.');
  const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default;
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.worksheets[0];
  const table = [];
  sheet?.eachRow({ includeEmpty: false }, row => {
    table.push(Array.from({ length: sheet.columnCount }, (_, i) => cellText(row.getCell(i + 1))));
  });
  return sectorContacts(table);
}
