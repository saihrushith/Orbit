import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildMetaReport, buildMigrationReport } from './metaReport.js';
import { buildCombinedReport } from './combinedReport.js';
import { buildWorkbook } from './metaReportXlsx.js';

const insights = [
  { day: '2026-11-04', campaign_name: 'AHC - AD Sets', adset_name: 'OT', ad_name: 'a', spend: 400, impressions: 1000, reach: 800, clicks: 50, chats: 10, form_leads: 0 },
  { day: '2026-11-04', campaign_name: 'Candidates AL', adset_name: 'x', ad_name: 'y', spend: 300, impressions: 500, reach: 400, clicks: 20, chats: 6, form_leads: 5 },
  { day: '2026-11-04', campaign_name: 'AUS - Visitor Visa', adset_name: 'x', ad_name: 'y', spend: 900, impressions: 9000, reach: 8000, clicks: 400, chats: 80, form_leads: 0 },
  { day: '2026-10-01', campaign_name: 'AHC - AD Sets', adset_name: 'OT', ad_name: 'z', spend: 999, impressions: 1, reach: 1, clicks: 1, chats: 99, form_leads: 0 }
];
const ats = [
  { id: 1, 'Full Name': 'Anu', PhoneNumber: '+61400000001', Date: '04/11/2026', References: 'Marketing Organic Leads', Position: 'Radiographer', Status: 'Sourced', 'New Comments': 'x' },
  { id: 2, 'Full Name': 'Bo', PhoneNumber: '+61400000002', Date: '04/11/2026', References: 'Website Leads', Position: 'Nurse', Status: 'Sourced', 'New Comments': 'x' },
  { id: 3, 'Full Name': 'Cy', PhoneNumber: '+61400000003', Date: '04/11/2026', References: 'Website Leads', Position: 'Nurse', Status: 'Sourced', 'New Comments': 'x' }
];
const args = { insights, ats, adContacts: {}, from: '2026-11-03', to: '2026-11-05' };
const channels = { channels: [{ name: 'Organic Search', sessions: 80, engagedSessions: 40, userEngagementDuration: 800, eventCount: 200, keyEvents: 4, sessionKeyEventRate: 0.05 }], totals: { sessions: 80, engagedSessions: 40, userEngagementDuration: 800, eventCount: 200, keyEvents: 4, sessionKeyEventRate: 0.05 } };

describe('buildCombinedReport', () => {
  const mk = buildMetaReport(args);
  const mg = buildMigrationReport(args);
  const c = buildCombinedReport({ ...args, traffic: channels });
  const block = (title) => c.layout.blocks.find(b => b.title.startsWith(title));
  const row = (label) => block('Marketing and Migration').rows.find(r => r[0] === label);

  it('adds the Marketing and Migration reports together', () => {
    expect(c.top.metaLeads).toBe(mk.top.metaLeads + mg.top.metaLeads);
    expect(c.top.organic).toBe(mk.top.organic + mg.top.organic);
    expect(c.top.total).toBe(mk.top.total + mg.top.total);
    expect(row('Meta leads')).toEqual(['Meta leads', mk.top.metaLeads, mg.top.metaLeads, mk.top.metaLeads + mg.top.metaLeads]);
  });

  it('adds the ad spend of the two teams and works the cost per lead out again from the sums', () => {
    const spend = row('Meta ad spend (₹)');
    expect(spend[1]).toEqual({ money: 700 });
    expect(spend[2]).toEqual({ money: 900 });
    expect(spend[3]).toEqual({ money: 1600 });
    expect(row('Cost per Meta lead (₹)')[3].money).toBeCloseTo(1600 / c.top.metaLeads, 5);
  });

  it('lists every campaign inside the dates with the team it belongs to, biggest spend first, and totals them', () => {
    const b = block('Meta ads by campaign');
    expect(b.rows.map(r => [r[0], r[1]])).toEqual([['Visitor Visa', 'Migration'], ['AHC - AD Sets', 'Marketing'], ['Candidates AL', 'Marketing']]);
    expect(b.total[2]).toEqual({ money: 1600 });
  });

  it('shows the website visits next to the Migration leads when Google Analytics answered, and leaves them out when it did not', () => {
    const web = block('Website traffic and leads');
    expect(web.rows.find(r => r[0] === 'Visits')[1]).toBe(80);
    expect(web.rows.find(r => r[0] === 'Migration leads per 100 visits')[1]).toBe(Math.round((mg.comments.added / 80) * 1000) / 10);
    expect(buildCombinedReport(args).layout.blocks.some(b => b.title.startsWith('Website traffic'))).toBe(false);
  });

  it('downloads as an Excel file without any lead list', () => {
    const wb = buildWorkbook(ExcelJS, c);
    const col = wb.getWorksheet('Overview').getColumn(1).values.filter(Boolean).map(String);
    expect(col).toContain('Orbit AU | Combined Performance');
    expect(col).toContain('Meta ads by campaign');
    expect(c.layout.fileName).toBe('Orbit_Combined_Performance_2026-11-03_to_2026-11-05.xlsx');
  });
});
