import { ROW_HEADER } from './metaReport.js';

// Lays the Meta ads performance report out like the team's template: a title bar, dark section bars and tables on the "Overview"
// sheet, then one sheet per list of relevant lead rows. `ExcelJS` is passed in so the library only loads when someone downloads.
const NAVY = 'FF17375E';
const LIGHT = 'FFDCE6F1';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const longDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export const periodText = (from, to) => (from === to ? longDay(from) : `${longDay(from)} – ${longDay(to)}`);
export const reportFileName = (from, to) => `Orbit_Marketing_Performance_${from}_to_${to}.xlsx`;

export function buildWorkbook(ExcelJS, report) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Orbit';
  const ws = wb.addWorksheet('Overview', { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 64 }, { width: 20 }, { width: 22 }, { width: 22 }];
  const fill = (cell, argb) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; };
  const money = '#,##0.00';
  const num = '#,##0';
  const dash = (v) => (v === null || v === undefined ? '–' : v);

  const title = ws.addRow(['Orbit AU | Marketing Performance']);
  ws.mergeCells(`A${title.number}:D${title.number}`);
  title.height = 28;
  title.getCell(1).font = { bold: true, size: 18, color: { argb: 'FFFFFFFF' } };
  fill(title.getCell(1), NAVY);
  const period = ws.addRow([`Reporting period: ${periodText(report.from, report.to)}`]);
  period.getCell(1).font = { italic: true, color: { argb: 'FF555555' } };
  ws.addRow([]);

  const bar = (text) => {
    const r = ws.addRow([text]);
    for (let c = 1; c <= 4; c += 1) fill(r.getCell(c), NAVY);
    r.getCell(1).font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    return r;
  };
  const head = (labels) => {
    const r = ws.addRow(labels);
    labels.forEach((_, i) => { fill(r.getCell(i + 1), LIGHT); r.getCell(i + 1).font = { bold: true }; if (i) r.getCell(i + 1).alignment = { horizontal: 'right', wrapText: true }; });
    return r;
  };
  const line = (label, value, fmt = num, bold = false) => {
    const r = ws.addRow([label, dash(value)]);
    if (typeof value === 'number') r.getCell(2).numFmt = fmt;
    r.getCell(2).alignment = { horizontal: 'right' };
    if (bold) r.eachCell(c => { c.font = { bold: true }; });
    return r;
  };

  const { top, spend, roles, cost, sales } = report;
  // The three totals come first, as big coloured bands.
  const band = (label, value, argb, hint) => {
    const r = ws.addRow([label, value, hint]);
    r.height = 30;
    r.eachCell({ includeEmpty: true }, (c) => { fill(c, argb); c.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }; c.alignment = { vertical: 'middle' }; });
    r.getCell(2).numFmt = num;
    r.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
    r.getCell(3).font = { italic: true, size: 10, color: { argb: 'FFFFFFFF' } };
    ws.mergeCells(`C${r.number}:D${r.number}`);
  };
  band('Meta Leads', top.metaLeads, 'FF1D4ED8', `Whatsapp ${top.whatsappLeads} · Form ${top.formLeads}`);
  band('Orbit AU Organic Leads', top.organic, 'FF047857', 'Reference: Orbit AU Organic Leads');
  band('Total Leads', top.total, 'FFC2410C', 'Meta Leads + Organic Leads');
  ws.addRow([]);
  head(['Metric', 'Current period']);

  bar('Ad spend (₹)');
  line('Whatsapp Leads (AHC AD SETS, AHPRA Registered Radiographer)', spend.whatsapp, money);
  line('Cost per lead (₹)', spend.whatsappCostPerLead, money);
  line('Form Leads (Candidate AL)', spend.form, money);
  line('Cost per lead (₹)', spend.formCostPerLead, money);
  line('Impressions', spend.impressions);
  line('Reach (sum of ads)', spend.reach);
  line('Clicks', spend.clicks);
  line('Healthcare ad spend (₹)', spend.healthcare, money);
  ws.addRow([]);

  bar('Leads Performance by Role');
  head(['Role', 'Leads (Meta)', 'ATS leads from Meta']);
  for (const r of roles) { const row = ws.addRow([r.role, r.metaLeads, r.atsLeads]); row.getCell(2).numFmt = num; row.getCell(3).numFmt = num; }
  const tot = ws.addRow(['Total', roles.reduce((t, r) => t + r.metaLeads, 0), roles.reduce((t, r) => t + r.atsLeads, 0)]);
  tot.eachCell(c => { c.font = { bold: true }; });
  ws.addRow([]);

  bar('Cost per Qualified ATS Lead');
  head(['Side', 'Ad spend (₹)', 'ATS leads', 'Cost per ATS lead (₹)']);
  for (const c of cost) {
    const row = ws.addRow([c.side, c.spend, c.ats, dash(c.costPerAts)]);
    row.getCell(2).numFmt = money; row.getCell(3).numFmt = num;
    if (typeof c.costPerAts === 'number') row.getCell(4).numFmt = money;
    row.getCell(4).alignment = { horizontal: 'right' };
  }
  ws.addRow([]);

  bar('Orbit AU Organic Leads by role');
  head(['Role', 'Leads']);
  for (const r of roles) { const row = ws.addRow([r.role, r.organic]); row.getCell(2).numFmt = num; }
  ws.addRow([]);

  bar('Sales Analytics');
  head(['Person', 'Total Leads added', 'Leads worked']);
  if (sales && sales.rows.length) {
    for (const p of sales.rows) ws.addRow([p.name, p.added, p.worked]);
    const t = ws.addRow(['Leads added in this period (all people)', sales.totalAdded, '']);
    t.eachCell(c => { c.font = { bold: true }; });
  } else {
    ws.addRow([sales ? 'No comments on these positions in this period' : 'Not available for this login (admins only)']);
  }
  ws.addRow([]);

  const notes = [
    'How this is counted',
    'Meta leads are the numbers Meta Ads Manager reports for the named healthcare campaigns: chats for AHC AD SETS and AHPRA Registered Radiographer, form leads for Candidates AL.',
    'ATS leads from Meta are leads in the ATS that came from those campaigns (Meta form, WhatsApp ad contact, or a chat opened with the ad message), counted on the day they came from Meta.',
    'Only the positions OT, Radiographer, Sonographer, Speech Pathologist and Podiatrist are relevant in the cost table, the sales table and the lead lists.',
    'Organic leads are ATS rows with the Reference "Orbit AU Organic Leads". All days are India time (IST).'
  ];
  notes.forEach((n, i) => { const r = ws.addRow([n]); r.getCell(1).font = i === 0 ? { bold: true } : { italic: true, color: { argb: 'FF555555' } }; });

  // The ATS rows behind the numbers, Form first, then Whatsapp, then Website, at the bottom of the same sheet.
  const rowList = (name, rows) => {
    ws.addRow([]);
    bar(`${name} (${rows.length})`);
    ws.columns = [{ width: 64 }, { width: 20 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 18 }, { width: 28 }];
    const h = ws.addRow(ROW_HEADER);
    h.eachCell(c => { fill(c, LIGHT); c.font = { bold: true }; });
    if (!rows.length) ws.addRow(['No leads in this period']);
    rows.forEach(r => ws.addRow(r));
  };
  rowList('Form leads', report.rows.form);
  rowList('Whatsapp leads', report.rows.whatsapp);
  rowList('Website leads', report.rows.website);
  return wb;
}
