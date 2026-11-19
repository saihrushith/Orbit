// Draws a report layout (see lib/metaReport.js) as an Excel workbook: a title bar, three coloured total bands, dark section bars with their
// tables, then the ATS rows behind the numbers. `ExcelJS` is passed in so the library only loads when someone downloads.
const NAVY = 'FF17375E';
const LIGHT = 'FFDCE6F1';
const BAND = { blue: 'FF1D4ED8', green: 'FF047857', orange: 'FFC2410C', slate: 'FF334155' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const longDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export const periodText = (from, to) => (from === to ? longDay(from) : `${longDay(from)} – ${longDay(to)}`);

const isMoney = (c) => c !== null && typeof c === 'object' && 'money' in c;
// What goes into an Excel cell: rupee cells keep their number (a dash when empty), everything else is shown as it is.
const cellValue = (c) => (isMoney(c) ? (c.money === null || c.money === undefined ? '–' : c.money) : (c === null || c === undefined ? '–' : c));

export function buildWorkbook(ExcelJS, report) {
  const { layout } = report;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Orbit';
  const ws = wb.addWorksheet('Overview', { views: [{ showGridLines: false }] });
  const listCols = Math.max(4, report.rowHeader.length);
  ws.columns = [{ width: 64 }, { width: 22 }, { width: 22 }, { width: 22 }, ...Array.from({ length: listCols - 4 }, () => ({ width: 22 }))];
  const fill = (cell, argb) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; };

  const title = ws.addRow([layout.title]);
  ws.mergeCells(`A${title.number}:D${title.number}`);
  title.height = 28;
  title.getCell(1).font = { bold: true, size: 18, color: { argb: 'FFFFFFFF' } };
  fill(title.getCell(1), NAVY);
  const period = ws.addRow([`Reporting period: ${periodText(report.from, report.to)}`]);
  period.getCell(1).font = { italic: true, color: { argb: 'FF555555' } };
  ws.addRow([]);

  // The three totals come first, as big coloured bands.
  for (const t of layout.tiles) {
    const r = ws.addRow([t.label, t.value, t.sub]);
    r.height = 30;
    r.eachCell({ includeEmpty: true }, (c) => { fill(c, BAND[t.color]); c.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }; c.alignment = { vertical: 'middle' }; });
    r.getCell(2).numFmt = '#,##0';
    r.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
    r.getCell(3).font = { italic: true, size: 10, color: { argb: 'FFFFFFFF' } };
    ws.mergeCells(`C${r.number}:D${r.number}`);
  }
  ws.addRow([]);

  const bar = (text, span = 4) => {
    const r = ws.addRow([text]);
    for (let c = 1; c <= span; c += 1) fill(r.getCell(c), NAVY);
    r.getCell(1).font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  };
  const head = (labels) => {
    const r = ws.addRow(labels);
    labels.forEach((_, i) => { fill(r.getCell(i + 1), LIGHT); r.getCell(i + 1).font = { bold: true }; if (i) r.getCell(i + 1).alignment = { horizontal: 'right', wrapText: true }; });
  };
  const tableRow = (cells, bold = false) => {
    const r = ws.addRow(cells.map(cellValue));
    cells.forEach((c, i) => {
      const cell = r.getCell(i + 1);
      if (i) cell.alignment = { horizontal: 'right' };
      if (isMoney(c)) cell.numFmt = '#,##0.00';
      else if (typeof c === 'number') cell.numFmt = '#,##0';
      if (bold) cell.font = { bold: true };
    });
  };

  for (const block of layout.blocks) {
    bar(block.title, Math.max(4, block.head.length));
    head(block.head);
    block.rows.forEach(r => tableRow(r));
    if (block.total) tableRow(block.total, true);
    if (block.note) ws.addRow([block.note]).getCell(1).font = { italic: true, color: { argb: 'FF555555' } };
    ws.addRow([]);
  }

  ws.addRow(['How this is counted']).getCell(1).font = { bold: true };
  layout.notes.forEach(n => { ws.addRow([n]).getCell(1).font = { italic: true, color: { argb: 'FF555555' } }; });

  // The ATS rows behind the numbers, Form first, then Whatsapp, then Website, at the bottom of the same sheet.
  for (const list of layout.lists) {
    ws.addRow([]);
    bar(`${list.title} (${list.rows.length})`);
    const h = ws.addRow(report.rowHeader);
    h.eachCell(c => { fill(c, LIGHT); c.font = { bold: true }; });
    if (!list.rows.length) ws.addRow(['No leads in this period']);
    list.rows.forEach(r => ws.addRow(r));
  }
  return wb;
}
