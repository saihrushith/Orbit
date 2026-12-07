// A contact file for a new sector: which column holds the addresses, and column names the drafts can use.
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
// Columns the sender fills in itself; a file column with one of these names is kept under "File <name>".
const OWN = /^(id|_orbit_id|status|version|main sent date|follow-up \d+ sent date|responded date|reply type|reply snippet|auto reply date|bounce date|lead class|lead reason|original message id|last message id|valid\/invalid)$/i;
const USUAL = ['First Name', 'Full Name', 'Company Name'];
const MAX_COLUMNS = 60;

// A {placeholder} may hold letters, digits, spaces and _ - / . only.
const columnName = (header) => String(header ?? '').replace(/[^A-Za-z0-9 _\-/.]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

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

// table: rows of cells, the first one the headers.
export function sectorContacts(table) {
  const [headers = [], ...body] = table.filter(row => row.some(cell => String(cell ?? '').trim()));
  const text = (cell) => String(cell ?? '').trim();
  let at = headers.findIndex(h => /^e-?mail([ _-]?(id|address))?$/i.test(text(h)));
  if (at < 0) at = headers.findIndex(h => /e-?mail/i.test(text(h)) && body.some(row => EMAIL.test(text(row[headers.indexOf(h)]))));
  if (at < 0) at = headers.findIndex((_, i) => body.length && body.filter(row => EMAIL.test(text(row[i]))).length > body.length / 2);
  if (at < 0) throw new Error('No email column found. The first row must be the headers, with one called Email.');

  const taken = new Set(['email']);
  const columns = [];
  headers.forEach((header, i) => {
    if (i === at) return;
    let name = columnName(header);
    if (!name) return;
    name = USUAL.find(u => u.toLowerCase() === name.toLowerCase()) ?? (OWN.test(name) ? `File ${name}`.slice(0, 40) : name);
    let unique = name;
    for (let n = 2; taken.has(unique.toLowerCase()); n++) unique = `${name.slice(0, 37)} ${n}`;
    taken.add(unique.toLowerCase());
    if (columns.length < MAX_COLUMNS) columns.push({ name: unique, i });
  });

  const seen = new Set();
  const skipped = { noEmail: 0, duplicate: 0 };
  const rows = [];
  for (const row of body) {
    const email = text(row[at]).toLowerCase();
    if (!EMAIL.test(email)) { skipped.noEmail++; continue; }
    if (seen.has(email)) { skipped.duplicate++; continue; }
    seen.add(email);
    rows.push({ Email: email, ...Object.fromEntries(columns.map(c => [c.name, text(row[c.i])]).filter(([, value]) => value)) });
  }
  return { columns: columns.map(c => c.name), rows, skipped };
}

export async function readContactFile(file) {
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return sectorContacts(parseCsv(await file.text()));
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose an .xlsx or .csv file.');
  const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default;
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.worksheets[0];
  const table = [];
  sheet?.eachRow({ includeEmpty: false }, row => {
    table.push(Array.from({ length: sheet.columnCount }, (_, i) => row.getCell(i + 1).text));
  });
  return sectorContacts(table);
}
