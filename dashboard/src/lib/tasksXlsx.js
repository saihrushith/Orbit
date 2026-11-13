// Excel downloads of the Sales team screens: every sheet is the table or chart of the screen, with the same headings and the same values.
// All times are India time.
import { downloadBlob } from './download.js';
import { formatDuration } from './phoneCopy.js';
import { PEOPLE, daysOverdue, stepLabel } from './taskRules.js';

const istDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short' });
const dayText = (day) => (day ? istDay.format(new Date(`${day}T12:00:00+05:30`)) : '–');
const secs = (s) => (s === null || s === undefined ? '–' : formatDuration(Math.round(s) * 1000));
const hh = (h) => `${String(h % 24).padStart(2, '0')}:00`;
const TITLE_NOTE = 'India time';

// The sheets of the admin Overview: the numbers at the top, the daily chart, "Workload right now" and "Activity in the period".
export function overviewSheets(summary, from, to) {
  const title = `Team overview · ${from} to ${to} · ${TITLE_NOTE}`;
  const people = [...PEOPLE, 'All'].map(p => summary[p]);
  const name = (o) => (o.person === 'All' ? 'Everyone' : o.person);
  const all = summary.All;
  return [
    { name: 'Summary', title, header: ['Measure', 'Value', 'Note'], rows: [
      ['Comments saved', all.saves, `${from} to ${to}`],
      ['Due today', all.today, ''],
      ['Overdue', all.overdue, 'stay until updated'],
      ['Upcoming followups', all.upcoming, ''],
      ['Older leads waiting', all.queued, 'fed in a few a day']
    ] },
    { name: 'Comments each day', title, header: ['Day', ...PEOPLE], rows: summary.daily.map(d => [d.day, ...PEOPLE.map(p => d[p] || 0)]) },
    { name: 'Workload right now', title: `${title} · the Nurses list is not counted`, header: ['Person', 'Leads owned', 'Due today', 'Overdue', 'Late 1–2 working days', 'Late 3–6 working days', 'Late 7+ working days', 'Upcoming', 'Older leads waiting', 'Positive', 'Dead', 'Closed', 'Finished'],
      rows: people.map(o => [name(o), o.total, o.today, o.overdue, o.aging.d1, o.aging.d3, o.aging.d7, o.upcoming, o.queued, o.positive, o.dead, o.closed || 0, o.finished]) },
    { name: 'Activity', title: `${title} · from ${from} to ${to}`, header: ['Person', 'Comments saved', 'Dead lead', 'Not responding', 'Positive', 'Other', 'Closed lead', 'Opened', 'Not saved', 'Avg time to save', 'Median', 'First touch (h)'],
      rows: people.map(o => [name(o), o.saves, o.outcomes.dead, o.outcomes.not_responding, o.outcomes.positive, o.outcomes.other, o.outcomes.closed || 0, o.opened, o.openedNoSave, secs(o.avgSecondsToSave), secs(o.medianSecondsToSave), o.avgFirstTouchHours === null ? '–' : Number(o.avgFirstTouchHours.toFixed(1))]) }
  ];
}

// The sheets of one person's Numbers page.
export function numbersSheets(o, daily, person, from, to) {
  const title = `${person} · numbers · ${from} to ${to} · ${TITLE_NOTE}`;
  const chosen = o.outcomes.dead + o.outcomes.not_responding + o.outcomes.positive + o.outcomes.other + (o.outcomes.closed || 0);
  const share = (n) => (chosen ? `${Math.round((n / chosen) * 100)}%` : '–');
  const rate = o.saves ? `${Math.round((o.outcomes.positive / o.saves) * 100)}%` : '–';
  const choices = [['Dead lead', o.outcomes.dead], ['Not responding', o.outcomes.not_responding], ['Positive', o.outcomes.positive], ['Other', o.outcomes.other], ['Closed lead', o.outcomes.closed || 0]];
  return [
    { name: 'Summary', title, header: ['Measure', 'Value', 'Note'], rows: [
      ['Comments saved', o.saves, `${from} to ${to}`],
      ['Leads worked', o.leadsWorked, ''],
      ['Positive rate', rate, `${o.outcomes.positive} positive`],
      ['Average time to save', secs(o.avgSecondsToSave), `median ${secs(o.medianSecondsToSave)}`],
      ['Overdue now', o.overdue, 'stay until updated']
    ] },
    { name: 'Comments each day', title, header: ['Day', person], rows: daily.map(d => [d.day, d[person] || 0]) },
    { name: 'What was chosen', title, header: ['Choice', 'Comments', 'Share'], rows: choices.map(([label, n]) => [label, n, share(n)]) },
    { name: 'When comments get saved', title: `${title} · by hour of the day`, header: ['Hour (India time)', 'Comments'], rows: o.hours.map((n, h) => [`${hh(h)}-${hh(h + 1)}`, n]) },
    { name: 'Right now', title: `${person} · right now · the Nurses list is not counted`, header: ['Measure', 'Value'], rows: [
      ['Due today', o.today],
      ['Overdue', o.overdue],
      ['Overdue 1–2 working days late', o.aging.d1],
      ['Overdue 3–6 working days late', o.aging.d3],
      ['Overdue 7+ working days late', o.aging.d7],
      ['Upcoming followups', o.upcoming],
      ['Older leads waiting', o.queued],
      ['Positive', o.positive],
      ['Dead', o.dead],
      ['Closed by hand', o.closed || 0],
      ['Finished followups', o.finished],
      ['Opened, not saved', o.openedNoSave],
      ['First touch on new leads (h)', o.avgFirstTouchHours === null ? '–' : Number(o.avgFirstTouchHours.toFixed(1))]
    ] }
  ];
}

// The list of one queue as the person sees it (every row, after the search and the filter).
// The per-lead table of one person: when each new lead came, the first and latest comment, and how many comments.
export function personLeadsSheet(rows, person, from, to, text) {
  return [{ name: 'New leads', title: `${person} · new leads that came ${from} to ${to} · ${TITLE_NOTE}`,
    header: ['Lead', 'Phone', 'Reference', 'Came', 'First comment', 'First touch', 'Latest comment', 'Last updated', 'Comments', 'Status'],
    rows: rows.map(r => [r.name, r.phone, r.reference, text.when(r.came), r.first ? text.when(r.first) : 'Not contacted', r.first ? text.gap(r.first, r.came) : '–', r.comment, r.last ? text.when(r.last) : '–', r.comments, text.status(r)]) }];
}

export function queueSheet(rows, today, label, person, holidays = new Set()) {
  const dueText = (task) => {
    if (task.state === 'closed') return task.closed_reason === 'positive' ? 'Positive' : task.closed_reason === 'dead' ? 'Dead' : task.closed_reason === 'closed' ? 'Closed' : 'Finished';
    if (!task.due_date) return 'Any day';
    const late = daysOverdue(task, today, holidays);
    if (late) return `${late}d late · ${dayText(task.due_date)}`;
    return task.due_date === today ? 'Today' : dayText(task.due_date);
  };
  return [{
    name: label,
    title: `${person} · ${label} · ${today} · ${TITLE_NOTE}`,
    header: ['Lead', 'Phone', 'Reference', 'Position', 'Latest comment', 'Step', 'Due'],
    rows: rows.map(r => [r.lead?.['Full Name'] || '–', r.lead?.PhoneNumber || '–', r.lead?.References || '–', r.lead?.Position || '–', r.lead?.['Latest Comments'] || 'No comment yet', stepLabel(r.task), dueText(r.task)])
  }];
}

// Builds the workbook: a title line, a blank line, the heading row and the rows. A sheet = { name, title, header, rows }.
export function buildTasksWorkbook(ExcelJS, sheets) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Orbit AU';
  wb.created = new Date();
  for (const sh of sheets) {
    const ws = wb.addWorksheet(String(sh.name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
    ws.addRow([sh.title]).font = { bold: true, size: 13 };
    ws.addRow([]);
    const head = ws.addRow(sh.header);
    head.font = { bold: true, color: { argb: 'FF171717' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEADF' } };
    head.border = { bottom: { style: 'thin', color: { argb: 'FF8A806C' } } };
    for (const r of sh.rows) ws.addRow(r);
    sh.header.forEach((h, i) => {
      const width = Math.max(String(h).length, ...sh.rows.map(r => String(r[i] ?? '').length));
      const col = ws.getColumn(i + 1);
      col.width = Math.min(60, Math.max(10, width + 2));
      if (i > 0 && sh.rows.every(r => typeof r[i] === 'number')) col.alignment = { horizontal: 'right' };
    });
    ws.views = [{ state: 'frozen', ySplit: 3 }];
    if (sh.rows.length) ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: sh.header.length } };
  }
  return wb;
}

// Writes the sheets into one .xlsx and hands it to the browser.
export async function downloadTasksWorkbook(fileName, sheets) {
  const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default;
  const buffer = await buildTasksWorkbook(ExcelJS, sheets).xlsx.writeBuffer();
  const name = String(fileName).replace(/[^a-z0-9._ -]+/gi, '-').replace(/-+/g, '-');
  downloadBlob(name.endsWith('.xlsx') ? name : `${name}.xlsx`, new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
