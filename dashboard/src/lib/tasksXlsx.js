// Excel downloads of the Sales team screens: every sheet is the table or chart of the screen, with the same headings and the same values.
// All times are India time.
import { downloadBlob } from './download.js';
import { formatDuration } from './phoneCopy.js';
import { KINDS, PEOPLE, daysOverdue, stepLabel } from './taskRules.js';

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
      ['Opened, not saved', all.openedNoSave, ''],
      ['Leads worked', all.leadsWorked, '']
    ] },
    { name: 'Comments each day', title, header: ['Day', ...PEOPLE], rows: summary.daily.map(d => [d.day, ...PEOPLE.map(p => d[p] || 0)]) },
    { name: 'Activity', title: `${title} · from ${from} to ${to}`, header: ['Person', 'Comments saved', 'Dead lead', 'Followup - Not Responding', 'Positive', 'Converted', 'Other', 'Closed lead', 'Opened', 'Not saved', 'Avg time to save', 'Median', 'First touch (h)'],
      rows: people.map(o => [name(o), o.saves, o.outcomes.dead, o.outcomes.not_responding, o.outcomes.positive, o.outcomes.converted || 0, o.outcomes.other, o.outcomes.closed || 0, o.opened, o.openedNoSave, secs(o.avgSecondsToSave), secs(o.medianSecondsToSave), o.avgFirstTouchHours === null ? '–' : Number(o.avgFirstTouchHours.toFixed(1))]) }
  ];
}

// The sheets of one person's Numbers page.
// countsOnly: what a sales person gets, only how many (no times, no speeds).
export function numbersSheets(o, daily, person, from, to, countsOnly = false) {
  const everyone = person === 'All';
  const title = `${everyone ? 'Everyone' : person} · report · ${from} to ${to} · ${TITLE_NOTE}`;
  const chosen = o.outcomes.dead + o.outcomes.not_responding + o.outcomes.positive + (o.outcomes.converted || 0) + o.outcomes.other + (o.outcomes.closed || 0);
  const share = (n) => (chosen ? `${Math.round((n / chosen) * 100)}%` : '–');
  const rate = o.saves ? `${Math.round((o.outcomes.positive / o.saves) * 100)}%` : '–';
  const choices = [['Dead lead', o.outcomes.dead], ['Followup - Not Responding', o.outcomes.not_responding], ['Positive', o.outcomes.positive], ['Converted', o.outcomes.converted || 0], ['Other', o.outcomes.other], ['Closed lead', o.outcomes.closed || 0]];
  const sheets = [
    { name: 'Summary', title, header: ['Measure', 'Value', 'Note'], rows: [
      ['Comments saved', o.saves, `${from} to ${to}`],
      ['Leads worked', o.leadsWorked, ''],
      ['Positive rate', rate, `${o.outcomes.positive} positive`],
      ['Average time to save', secs(o.avgSecondsToSave), `median ${secs(o.medianSecondsToSave)}`],
      ['Fastest and slowest save', `${secs(o.fastestSeconds)} / ${secs(o.slowestSeconds)}`, ''],
      ['Active days', o.activeDays || 0, o.avgPerActiveDay == null ? '' : `${o.avgPerActiveDay.toFixed(1)} comments a day`],
      ['Opened leads', o.opened || 0, `${o.openedNoSave || 0} not saved`],
      ['Median first touch (h)', o.medianFirstTouchHours == null ? '–' : Number(o.medianFirstTouchHours.toFixed(1)), 'lead came to first comment']
    ] },
    { name: 'Comments each day', title, header: ['Day', ...(everyone ? PEOPLE : [person])], rows: daily.map(d => [d.day, ...(everyone ? PEOPLE : [person]).map(p => d[p] || 0)]) },
    { name: 'What was chosen', title, header: ['Choice', 'Comments', 'Share'], rows: choices.map(([label, n]) => [label, n, share(n)]) },
    { name: 'By weekday', title, header: ['Weekday', 'Comments'], rows: [1, 2, 3, 4, 5, 6, 0].map(i => [['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i], (o.weekdays || [])[i] || 0]) },
    { name: 'When comments get saved', title: `${title} · by hour of the day`, header: ['Hour (India time)', 'Comments'], rows: (o.hours || []).map((n, h) => [`${hh(h)}-${hh(h + 1)}`, n]) }
  ];
  if (!countsOnly) return sheets;
  const [summary, perDay, chosenSheet] = sheets;
  return [{ ...summary, rows: summary.rows.slice(0, 3) }, perDay, chosenSheet];
}

// The comments one person saved in the period: what they worked on, with the text that was written.
// columns = [{ label, get(row) }], the same columns as the table on the page.
export function workedSheet(rows, person, from, to, columns) {
  return { name: 'Comments saved', title: `${person} · comments saved ${from} to ${to} · ${TITLE_NOTE}`,
    header: columns.map(c => c.label), rows: rows.map(r => columns.map(c => c.get(r))) };
}

// The admin tracker: one row per visit to a lead.
export function trackingSheet(rows, from, to, text) {
  return [{ name: 'Tracking', title: `Lead tracking · ${from} to ${to} · ${TITLE_NOTE}`,
    header: ['Person', 'Lead', 'Reference', 'Opened', 'Number previewed', 'Number copied', 'Comment saved', 'Choice', 'Open to save'],
    rows: rows.map(r => [r.person, r.name, r.reference, text.when(r.opened), text.when(r.previewed), text.when(r.copied), text.when(r.saved), r.choice || '–', r.opened && r.saved ? text.gap(r.saved, r.opened) : '–']) }];
}

// The list of one queue as the person sees it (every row, after the search and the filter).
// The detailed numbers of one person's new leads (lib/personInsights.js), the same tables as the screen.
export function personInsightsSheets(ins, person, from, to, text) {
  const title = `${person} · new leads that came ${from} to ${to} · ${TITLE_NOTE}`;
  const pct = (n, of) => (of ? `${Math.round((n / of) * 100)}%` : '–');
  const ms = (v) => (v === null || v === undefined ? '–' : text.duration(v));
  const tallyRows = (list, key) => list.map(t => [t[key], t.leads, t.contacted, pct(t.contacted, t.leads), t.positive, t.dead, t.closed]);
  const tallyHead = (first) => [first, 'Leads', 'Contacted', 'Contact rate', 'Positive', 'Dead lead', 'Closed or finished'];
  return [
    { name: 'New leads summary', title, header: ['Measure', 'Value', 'Note'], rows: [
      ['New leads that came', ins.total, ''],
      ['Contacted', ins.contacted, pct(ins.contacted, ins.total)],
      ['Not contacted', ins.notContacted, ''],
      ['Positive', ins.status[2].n, pct(ins.status[2].n, ins.total)],
      ['Average first touch', ms(ins.avgFirstTouchMs), `median ${ms(ins.medianFirstTouchMs)}`],
      ['Fastest and slowest first touch', `${ms(ins.fastestMs)} / ${ms(ins.slowestMs)}`, ''],
      ['Comments saved on these leads', ins.commentsTotal, ins.avgCommentsPerContacted === null ? '' : `${ins.avgCommentsPerContacted.toFixed(1)} per contacted lead`]
    ] },
    { name: 'Where the leads stand', title, header: ['Status', 'Leads', 'Share'], rows: ins.status.map(s => [s.label, s.n, pct(s.n, ins.total)]) },
    { name: 'New leads by day', title, header: ['Day', 'Came', 'Contacted', 'Contact rate', 'Average first touch', 'Comments', 'Positive'], rows: ins.byDay.map(d => [d.day, d.came, d.contacted, pct(d.contacted, d.came), ms(d.avgFirstTouchMs), d.comments, d.positive]) },
    { name: 'By reference', title, header: tallyHead('Reference'), rows: tallyRows(ins.byReference, 'reference') },
    { name: 'By position', title, header: tallyHead('Position'), rows: tallyRows(ins.byPosition, 'position') },
    { name: 'Waiting longest', title: `${title} · ${ins.waitingTotal} not contacted`, header: ['Lead', 'Reference', 'Came', 'Waiting'], rows: ins.waiting.map(w => [w.name, w.reference, text.when(w.came), text.duration(w.waitingMs)]) }
  ];
}

// The per-lead table of one person: when each new lead came, the first and latest comment, and how many comments.
export function personLeadsSheet(rows, person, from, to, text) {
  return [{ name: 'New leads', title: `${person} · new leads that came ${from} to ${to} · ${TITLE_NOTE}`,
    header: ['Lead', 'Reference', 'Came', 'First comment', 'First touch', 'Latest comment', 'Last updated', 'Comments', 'Status'],
    rows: rows.map(r => [r.name, r.reference, text.when(r.came), r.first ? text.when(r.first) : 'Not contacted', r.first ? text.gap(r.first, r.came) : '–', r.comment, r.last ? text.when(r.last) : '–', r.comments, text.status(r)]) }];
}

export function queueSheet(rows, today, label, person, holidays = new Set(), range = { from: today, to: today }) {
  const dueText = (task) => {
    if (task.state === 'closed') return task.closed_reason === 'positive' ? 'Positive' : task.closed_reason === 'dead' ? 'Dead' : task.closed_reason === 'closed' ? 'Closed' : 'Finished';
    if (!task.due_date) return 'Any day';
    const late = daysOverdue(task, today, holidays);
    if (late) return `${late}d late · ${dayText(task.due_date)}`;
    return task.due_date === today ? 'Today' : dayText(task.due_date);
  };
  const withPhone = rows.some(r => r.lead?.PhoneNumber); // a sales person's lists carry no numbers
  const drop = (cells) => (withPhone ? cells : cells.filter((_, i) => i !== 1));
  return [{
    name: label,
    title: `${person} · ${label} · ${range.from ? range.from === range.to ? range.from : `${range.from} to ${range.to}` : 'All due dates'} · ${TITLE_NOTE}`,
    header: drop(['Lead', 'Phone', 'Reference', 'Position', 'Comments', 'Step', 'Scheduled for / Due']),
    rows: rows.map(r => drop([r.lead?.['Full Name'] || '–', r.lead?.PhoneNumber || '–', r.lead?.References || '–', r.lead?.Position || '–', r.queueCalls?.map(e => e.comment || KINDS[e.outcome] || 'Comment saved').join(' | ') || r.lead?.['Latest Comments'] || 'No comment yet', stepLabel(r.task), r.followupDays?.map(dayText).join(', ') || dueText(label === 'Due Leads' ? { ...r.task, due_date: r.queueDay } : r.task)]))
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
  // A page left open across an update asks for an Excel file that no longer exists; say so instead of failing silently.
  const ExcelJS = (await import('exceljs/dist/exceljs.min.js').catch(() => { throw new Error('The portal was updated while this page was open. Refresh the page (Ctrl+F5) and download again.'); })).default;
  const buffer = await buildTasksWorkbook(ExcelJS, sheets).xlsx.writeBuffer();
  const name = String(fileName).replace(/[^a-z0-9._ -]+/gi, '-').replace(/-+/g, '-');
  downloadBlob(name.endsWith('.xlsx') ? name : `${name}.xlsx`, new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
