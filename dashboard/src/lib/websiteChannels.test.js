import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildMigrationReport } from './metaReport.js';
import { buildWorkbook } from './metaReportXlsx.js';
import { CHANNEL_HEAD, OTHER_LABEL, channelCells, durationText, groupChannels, percentText } from './websiteChannels.js';

// The numbers of the Traffic acquisition report (19 Oct - 15 Nov 2026), as Google Analytics shows them.
const gaRow = (name, sessions, engagedSessions, seconds, eventCount, keyEvents, keyRate) => ({
  name, sessions, engagedSessions, engagementRate: engagedSessions / sessions, userEngagementDuration: seconds * sessions, eventsPerSession: eventCount / sessions, eventCount, keyEvents, sessionKeyEventRate: keyRate
});
const CHANNELS = [
  gaRow('Direct', 391, 127, 20, 2182, 9, 0.0205), gaRow('Organic Search', 274, 166, 47, 1907, 24, 0.073), gaRow('Organic Social', 183, 93, 50, 1221, 14, 0.0656),
  gaRow('Cross-network', 28, 10, 12, 129, 0, 0), gaRow('Paid Search', 22, 6, 14, 99, 0, 0), gaRow('Referral', 11, 5, 6, 62, 0, 0),
  gaRow('AI Assistant', 9, 4, 69, 53, 0, 0), gaRow('Unassigned', 9, 0, 10, 42, 0, 0), gaRow('Organic Video', 1, 0, 5, 5, 0, 0)
];

describe('groupChannels', () => {
  const TOTALS = { sessions: 923, engagedSessions: 411, engagementRate: 0.4453, userEngagementDuration: 34 * 923, eventsPerSession: 6.18, eventCount: 5700, keyEvents: 47, sessionKeyEventRate: 0.0433 };
  const g = groupChannels(CHANNELS, TOTALS);
  it('shows Cross-network, Referral and Unassigned as one row, last, and keeps the other channels apart', () => {
    expect(g.rows.map(r => r.name)).toEqual(['Direct', 'Organic Search', 'Organic Social', 'Paid Search', 'AI Assistant', 'Organic Video', OTHER_LABEL]);
    const other = g.rows.at(-1);
    expect(other).toMatchObject({ sessions: 28 + 11 + 9, engagedSessions: 10 + 5 + 0, eventCount: 129 + 62 + 42, keyEvents: 0 });
    expect(other.engagementRate).toBeCloseTo(15 / 48, 6);
  });
  it('the total is the same as the total of Google Analytics', () => {
    expect(g.total).toMatchObject({ sessions: 923, engagedSessions: 411, eventCount: 5700, keyEvents: 47 });
    expect(percentText(g.total.engagementRate)).toBe('44.53%');
    expect(g.total.eventsPerSession).toBeCloseTo(6.18, 2);
  });
  it('works out the rates again from the sums', () => {
    const direct = channelCells(g.rows[0]);
    expect(direct).toEqual(['Direct', 391, 127, '32.48%', '20s', '5.58', 2182, 9, '2.05%']);
  });
  it('copes with nothing', () => {
    expect(groupChannels(null).rows).toEqual([]);
    expect(groupChannels([]).total.sessions).toBe(0);
    expect(durationText(69)).toBe('1m 09s');
  });
});

describe('the Migration performance report with the website traffic', () => {
  const base = { insights: [], ats: [{ id: 2, Date: '2026-11-04', References: 'Migration Leads', Position: 'Visitor Visa' }], adContacts: {}, from: '2026-11-01', to: '2026-11-14' };
  const traffic = { channels: CHANNELS, totals: { sessions: 923, engagedSessions: 411, engagementRate: 0.4453, userEngagementDuration: 31382, eventsPerSession: 6.18, eventCount: 5700, keyEvents: 47, sessionKeyEventRate: 0.0433 } };
  it('has a table with the combined channels and a total, in the report and in the Excel file', async () => {
    const m = buildMigrationReport({ ...base, traffic });
    const block = m.layout.blocks.find(b => b.title.startsWith('Website traffic by channel'));
    expect(block.head).toEqual(CHANNEL_HEAD);
    expect(block.rows).toHaveLength(7);
    expect(block.total[0]).toBe('Total');
    const wb = buildWorkbook(ExcelJS, m);
    const cells = [];
    wb.getWorksheet('Overview').eachRow(r => cells.push(r.getCell(1).value));
    expect(cells).toEqual(expect.arrayContaining(['Website traffic by channel (Google Analytics)', OTHER_LABEL, 'Total']));
  });
  it('is left out, with the reason, when Google Analytics is not connected', () => {
    const m = buildMigrationReport({ ...base, trafficError: 'Google Analytics is not connected yet.' });
    expect(m.layout.blocks.some(b => b.title.startsWith('Website traffic'))).toBe(false);
    expect(m.layout.notes.at(-1)).toContain('not in this report: Google Analytics is not connected yet.');
  });
});
