import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildTasksWorkbook, numbersSheets, overviewSheets, queueSheet, workedSheet } from './tasksXlsx';

const person = (name, k) => ({ person: name, total: 100 * k, queued: 40 * k, today: 6 * k, overdue: 3 * k, upcoming: 14 * k, positive: 4 * k, dead: 9 * k, closed: k, finished: 2 * k, aging: { d1: k, d3: k, d7: 0 }, leadsWorked: 20 * k, hours: Array.from({ length: 24 }, (_, h) => (h === 11 ? 5 * k : 0)), saves: 30 * k, opened: 36 * k, openedNoSave: 5 * k, outcomes: { dead: 6 * k, not_responding: 17 * k, positive: 5 * k, other: 2 * k, closed: k }, avgSecondsToSave: 115, medianSecondsToSave: 80, avgFirstTouchHours: 2.44 });
const summary = { Vivek: person('Vivek', 1), Deeksha: person('Deeksha', 2), Harry: person('Harry', 3), All: person('All', 6), daily: [{ day: '2026-11-12', Vivek: 3, Deeksha: 5, Harry: 2 }, { day: '2026-11-13', Vivek: 4, Deeksha: 1, Harry: 0 }] };

describe('Excel sheets of the Sales team screens', () => {
  it('overview: comments saved, the daily chart and the activity table, one row per person and one for everyone', () => {
    const sheets = overviewSheets(summary, '2026-11-07', '2026-11-13');
    expect(sheets.map(s => s.name)).toEqual(['Summary', 'Comments each day', 'Activity']);
    expect(sheets[2].rows[0].slice(0, 7)).toEqual(['Vivek', 30, 6, 17, 5, 2, 1]);
    expect(sheets[2].rows[0].slice(9)).toEqual(['1m 55s', '1m 20s', 2.4]); // the same time wording as the screen
    expect(sheets[1].rows).toEqual([['2026-11-12', 3, 5, 2], ['2026-11-13', 4, 1, 0]]);
    expect(sheets[0].title).toContain('India time');
  });

  it('numbers: summary, per day, choices with their share and by hour', () => {
    const sheets = numbersSheets(summary.Vivek, summary.daily, 'Vivek', '2026-11-07', '2026-11-13');
    expect(sheets.map(s => s.name)).toEqual(['Summary', 'Comments each day', 'What was chosen', 'By weekday', 'When comments get saved']);
    expect(sheets[0].rows[2]).toEqual(['Positive rate', '17%', '5 positive']);
    expect(sheets[2].rows[1]).toEqual(['Not responding', 17, '55%']);
    expect(sheets[4].rows[11]).toEqual(['11:00-12:00', 5]);
  });

  it('a sales person gets counts only (no hours): the numbers still download, and the comments they saved go in too', () => {
    const { hours, avgSecondsToSave, ...counts } = summary.Harry;
    const sheets = numbersSheets(counts, summary.daily, 'Harry', '2026-11-07', '2026-11-13', true);
    expect(sheets.map(s => s.name)).toEqual(['Summary', 'Comments each day', 'What was chosen']);
    const worked = workedSheet([{ at: '2026-11-13T11:45:00+05:30', name: 'Rosa', reference: 'Marketing Leads', position: 'Nurse', choice: 'not_responding', comment: 'Not responding', log: { first_contact: 'Not responding', followup1: 'Called again' } }], 'Harry', '2026-11-13', '2026-11-13', { when: (v) => v });
    expect(worked.header).toEqual(['Saved', 'Lead', 'Reference', 'Position', 'Choice', 'Comment', 'First contact', 'Followup 1', 'Followup 2', 'Followup 3', 'Followup 4']);
    expect(worked.rows[0]).toEqual(['2026-11-13T11:45:00+05:30', 'Rosa', 'Marketing Leads', 'Nurse', 'Not responding', 'Not responding', 'Not responding', 'Called again', '', '', '']);
  });

  it('a queue: every lead with the columns of the list', () => {
    const rows = [
      { task: { pool: 'new', state: 'active', due_date: '2026-11-11', step: 2 }, lead: { 'Full Name': 'Rosa', PhoneNumber: '+61400000001', References: 'Marketing Leads', Position: 'Radiographer', 'Latest Comments': 'Not responding' } },
      { task: { pool: 'new', state: 'active', due_date: '2026-11-13', step: 0 }, lead: { 'Full Name': 'Tom' } }
    ];
    const [sheet] = queueSheet(rows, '2026-11-13', 'New leads', 'Vivek');
    expect(sheet.header).toEqual(['Lead', 'Phone', 'Reference', 'Position', 'Latest comment', 'Step', 'Due']);
    expect(sheet.rows[0]).toEqual(['Rosa', '+61400000001', 'Marketing Leads', 'Radiographer', 'Not responding', 'Followup 2 of 4', '2d late · Wed 11 Nov']);
    expect(sheet.rows[1]).toEqual(['Tom', '–', '–', '–', 'No comment yet', 'First contact', 'Today']);
  });

  it('writes a real workbook: title, heading row, the values and a frozen heading', async () => {
    const wb = buildTasksWorkbook(ExcelJS, overviewSheets(summary, '2026-11-07', '2026-11-13'));
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await wb.xlsx.writeBuffer());
    expect(back.worksheets.map(w => w.name)).toEqual(['Summary', 'Comments each day', 'Activity']);
    const ws = back.getWorksheet('Activity');
    expect(ws.getRow(1).getCell(1).value).toContain('Team overview');
    expect(ws.getRow(3).values.slice(1, 4)).toEqual(['Person', 'Comments saved', 'Dead lead']);
    expect(ws.getRow(4).values.slice(1, 4)).toEqual(['Vivek', 30, 6]);
    expect(ws.views[0].ySplit).toBe(3);
  });
});
