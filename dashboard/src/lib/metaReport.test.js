import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildMetaReport, buildMigrationReport } from './metaReport.js';
import { buildWorkbook, periodText } from './metaReportXlsx.js';

const insights = [
  { day: '2026-11-04', campaign_name: 'AHC - AD Sets', adset_name: 'OT', ad_name: 'New Leads ad', spend: 400, impressions: 1000, reach: 800, clicks: 50, chats: 10, form_leads: 4 },
  { day: '2026-11-04', campaign_name: 'AHC - AD Sets', adset_name: 'Sonographer', ad_name: 'Sonographer', spend: 100, impressions: 200, reach: 150, clicks: 10, chats: 3, form_leads: 0 },
  { day: '2026-11-04', campaign_name: 'AHPRA Registered Radiographer', adset_name: 'x', ad_name: 'y', spend: 50, impressions: 100, reach: 90, clicks: 5, chats: 2, form_leads: 0 },
  { day: '2026-11-04', campaign_name: 'Candidates AL', adset_name: 'x', ad_name: 'y', spend: 300, impressions: 500, reach: 400, clicks: 20, chats: 6, form_leads: 5 },
  { day: '2026-11-04', campaign_name: 'AUS - Visitor Visa', adset_name: 'x', ad_name: 'y', spend: 900, impressions: 9000, reach: 8000, clicks: 400, chats: 80, form_leads: 0 },   // migration: not in this report
  { day: '2026-10-01', campaign_name: 'AHC - AD Sets', adset_name: 'OT', ad_name: 'z', spend: 999, impressions: 1, reach: 1, clicks: 1, chats: 99, form_leads: 0 }               // outside the dates
];
const ats = [
  { id: 1, 'Full Name': 'Anu', PhoneNumber: '+61400000001', Date: '04/11/2026', References: 'Marketing Leads', Position: 'Occupational Therapist', Status: 'Sourced', 'New Comments': 'Lead Source: Meta/WhatsApp Ads\nCampaign: Occupational Therapist Jobs in Australia' },
  { id: 2, 'Full Name': 'Bo', PhoneNumber: '+61400000002', Date: '04/11/2026', References: 'Marketing Leads', Position: 'Sonographer', Status: 'Sourced', 'New Comments': 'x' },
  { id: 3, 'Full Name': 'Cy', PhoneNumber: '+61400000003', Date: '04/11/2026', References: 'Marketing Leads', Position: 'Dermatologist', Status: 'Sourced', 'New Comments': 'x' },
  { id: 4, 'Full Name': 'Di', PhoneNumber: '+61400000004', Date: '04/11/2026', References: 'Orbit AU Website', Position: 'Podiatrist', Status: 'Sourced', 'New Comments': 'x' },
  { id: 5, 'Full Name': 'Ed', PhoneNumber: '+61400000005', Date: '04/11/2026', References: 'Marketing Organic Leads', Position: 'Radiographer', Status: 'Sourced', 'New Comments': 'x' }
];
const adContacts = { raw: { 400000002: 'Sonographer Jobs in Australia' }, forms: { 400000003: 'Candidates AL' }, formDays: { 400000003: '2026-11-04' }, templates: {} };
const from = '2026-11-03';
const to = '2026-11-05';
const report = buildMetaReport({ insights, ats, adContacts, from, to });

describe('website leads in the Marketing report', () => {
  it('lists every Orbit AU Website and Marketing Organic Leads lead of the period, whatever its position, and leaves Website Leads to Migration', () => {
    const rows = [
      ...ats,
      { id: 6, 'Full Name': 'Fay', PhoneNumber: '+61400000006', Date: '04/11/2026', References: 'Orbit AU Website', Position: '', Status: 'Sourced', 'New Comments': 'x' },
      { id: 7, 'Full Name': 'Gus', PhoneNumber: '+61400000007', Date: '04/11/2026', References: 'Orbit AU Website', Position: 'Automotive Technician', Status: 'Sourced', 'New Comments': 'x' },
      { id: 8, 'Full Name': 'Hal', PhoneNumber: '+61400000008', Date: '04/11/2026', References: 'Website Leads', Position: 'Podiatrist', Status: 'Sourced', 'New Comments': 'x' }
    ];
    const r = buildMetaReport({ insights, ats: rows, adContacts, from, to });
    expect(r.rows.website.map(x => x[0])).toEqual(['Di', 'Ed', 'Fay', 'Gus']);   // Ed is a Marketing Organic Leads lead
    expect(r.top.organic).toBe(4);                                                // the website and organic leads are one number, and part of the Total Leads
    expect(r.top.total).toBe(r.top.metaLeads + 4);
    expect(r.layout.tiles.map(t => t.label)).toContain('Website & Organic Leads');
  });
});

describe('buildMetaReport', () => {
  it('counts only the named healthcare campaigns inside the dates', () => {
    expect(report.top).toEqual({ metaLeads: 13 + 2 + 5 - 0 + 0, whatsappLeads: 15, formLeads: 5, organic: 2, total: 22 });
    expect(report.spend).toMatchObject({ whatsapp: 550, form: 300, impressions: 1800, reach: 1440, clicks: 85 });
    expect(report.spend.healthcare).toBe(850);
    expect(report.spend.whatsappCostPerLead).toBeCloseTo(550 / 15);
  });
  it('puts leads on roles, with Other for what is not one of the five', () => {
    const by = Object.fromEntries(report.roles.map(r => [r.role, r]));
    expect(by.OT.metaLeads).toBe(10);
    expect(by.Sonographer.metaLeads).toBe(3);
    expect(by.Radiographer.metaLeads).toBe(2);
    expect(by['Other healthcare ads'].metaLeads).toBe(5);          // Candidates AL (a form campaign) has no role of its own
    expect(by.OT.atsLeads).toBe(1);
    expect(by.Sonographer.atsLeads).toBe(1);
    expect(by['Other healthcare ads'].atsLeads).toBe(1);           // the Dermatologist form lead
    expect(by.Radiographer.organic).toBe(1);
  });
  it('reads the typed Positions of website and organic leads loosely: Radiologic Technologist, Occupational Therapy, Speech language pathologist', () => {
    const pos = (id, Position, References = 'Marketing Organic Leads') => ({ id, 'Full Name': `L${id}`, PhoneNumber: `+6140000009${id}`, Date: '04/11/2026', References, Position, Status: 'Sourced', 'New Comments': 'x' });
    const rows = [pos(21, 'Radiologic Technologist'), pos(22, 'Radiologic Technologist'), pos(23, 'Occupational Therapy'), pos(24, 'speech langauge pathologist'), pos(25, 'Registered Nurse'), pos(26, 'Speech and Language Pathologist', 'Orbit AU Website'), pos(27, 'Radiologist')];
    const r = buildMetaReport({ insights: [], ats: rows, adContacts: {}, from, to });
    const by = Object.fromEntries(r.roles.map(x => [x.role, x.organic]));
    expect(by).toMatchObject({ Radiographer: 2, OT: 1, 'Speech Pathologist': 2, Podiatrist: 0, 'Other healthcare ads': 2 });   // the nurse and the radiologist (a doctor) are other positions
  });
  it('the role table has the website & organic leads next to the Meta numbers', () => {
    const block = report.layout.blocks.find(x => x.title === 'Leads Performance by Role');
    expect(block.head).toEqual(['Role', 'Leads (Meta)', 'ATS leads from Meta', 'Website & organic leads']);
    expect(block.rows).toContainEqual(['Radiographer', 2, 0, 1]);                          // Ed: Marketing Organic Leads, Radiographer
    expect(block.rows).toContainEqual(['Podiatrist', 0, 0, 1]);                            // Di: Orbit AU Website, Podiatrist
    expect(block.total[3]).toBe(report.top.organic);
    expect(report.layout.blocks.map(x => x.title)).not.toContain('Website & Organic Leads by role');
  });
  it('cost per ATS lead uses only the five positions', () => {
    const wa = report.cost.find(c => c.side === 'Whatsapp');
    const fm = report.cost.find(c => c.side === 'Form');
    expect([wa.ats, fm.ats]).toEqual([2, 0]);                      // the Dermatologist form lead is not a relevant position
    expect(wa.costPerAts).toBe(275);
    expect(fm.costPerAts).toBeNull();
    expect(report.rows.whatsapp).toHaveLength(2);
    expect(report.rows.website).toHaveLength(2);                    // Orbit AU Website + Marketing Organic Leads
  });
  it('a lead from Meta placed outside the dates is not counted', () => {
    const none = buildMetaReport({ insights, ats, adContacts, from: '2026-11-05', to: '2026-11-05' });
    expect([none.top.metaLeads, none.atsMetaLeads, none.top.organic]).toEqual([0, 0, 0]);
  });
});

describe('sales (Vivek)', () => {
  it('counts the relevant leads added in the period and those with a latest comment', () => {
    const rows = [
      { id: 1, 'Full Name': 'a', Date: '04/11/2026', Position: 'Sonographer', 'Latest Comments': 'called' },
      { id: 2, 'Full Name': 'b', Date: '04/11/2026', Position: 'Sonographer', 'Latest Comments': '' },
      { id: 3, 'Full Name': 'c', Date: '04/11/2026', Position: 'Dermatologist', 'Latest Comments': 'called' },
      { id: 4, 'Full Name': 'd', Date: '01/10/2026', Position: 'OT', 'Latest Comments': 'called' }
    ];
    expect(buildMetaReport({ insights: [], ats: rows, adContacts: {}, from, to }).sales).toEqual({ person: 'Vivek', added: 2, worked: 1 });
  });
});

describe('lead rows are the ATS rows', () => {
  it('lists every sheet column of the row, in the sheet order', () => {
    const cols = ['id', 'Date', 'Full Name', 'PhoneNumber', 'Position', 'References', 'Status', 'Latest Comments', 'Top Priority'];
    const r = buildMetaReport({ insights, ats: ats.map(a => ({ ...a, 'Latest Comments': 'ok', 'Top Priority': '' })), adContacts, from, to, columns: cols });
    expect(r.rowHeader).toEqual(cols.slice(1));
    expect(r.rows.whatsapp[0]).toEqual(['04/11/2026', 'Anu', '+61400000001', 'Occupational Therapist', 'Marketing Leads', 'Sourced', 'ok', '']);
  });
});

describe('Excel file', () => {
  it('has one Overview sheet: coloured totals first, the lead rows last', async () => {
    const wb = buildWorkbook(ExcelJS, report);
    expect(wb.worksheets.map(w => w.name)).toEqual(['Overview']);
    const col = wb.getWorksheet('Overview').getColumn(1).values.filter(Boolean).map(String);
    expect(col[0]).toBe('Orbit AU | Marketing Performance');
    expect(col.indexOf('Meta Leads')).toBeLessThan(col.indexOf('Ad spend (₹)'));            // the lead totals come first
    expect(col.indexOf('Total Leads')).toBeLessThan(col.indexOf('Leads Performance by Role'));
    expect(col).toContain('Vivek');
    expect(col.indexOf('Total Leads')).toBeLessThan(col.indexOf('Metric'));                 // the coloured totals sit above everything
    expect(col.indexOf('Form leads (0)')).toBeGreaterThan(col.indexOf('Sales Analytics'));   // the lead rows are at the bottom, Form then Whatsapp then Website
    expect(col.indexOf('Whatsapp leads (2)')).toBeGreaterThan(col.indexOf('Form leads (0)'));
    expect(col.indexOf('Website leads (2)')).toBeGreaterThan(col.indexOf('Whatsapp leads (2)'));
    expect((await wb.xlsx.writeBuffer()).byteLength).toBeGreaterThan(1000);
    expect(report.layout.fileName).toBe('Orbit_Marketing_Performance_2026-11-03_to_2026-11-05.xlsx');
    expect(periodText('2026-10-30', '2026-11-05')).toBe('30 October 2026 – 5 November 2026');
  });
});

describe('Meta leads with no recorded campaign', () => {
  it('still count for a healthcare position (the 75 chats the bot saved without a campaign)', () => {
    const rows = [{ id: 7, 'Full Name': 'Fi', PhoneNumber: '+61400000007', Date: '04/11/2026', References: 'Marketing Leads', Position: 'Sonographer', Status: 'Sourced', 'New Comments': 'Lead Source: Organic/Direct' }];
    const r = buildMetaReport({ insights, ats: rows, adContacts: { templates: { 400000007: true } }, from, to });
    expect(r.atsMetaLeads).toBe(1);
    expect(r.cost.find(c => c.side === 'Whatsapp').ats).toBe(1);
  });
});

describe('Migration report', () => {
  const mi = [
    { day: '2026-11-04', campaign_name: 'AUS - Visitor Visa', adset_name: 'x', ad_name: 'y', spend: 900, impressions: 9000, reach: 8000, clicks: 400, chats: 80, form_leads: 0 },
    { day: '2026-11-04', campaign_name: 'RN - EOI - Forms', adset_name: 'x', ad_name: 'y', spend: 300, impressions: 3000, reach: 2000, clicks: 100, chats: 20, form_leads: 10 },
    { day: '2026-11-04', campaign_name: '417 Visa - LF', adset_name: 'x', ad_name: 'y', spend: 200, impressions: 2000, reach: 1500, clicks: 90, chats: 0, form_leads: 6 },
    { day: '2026-11-04', campaign_name: 'AHC - AD Sets', adset_name: 'OT', ad_name: 'y', spend: 400, impressions: 1, reach: 1, clicks: 1, chats: 50, form_leads: 0 }   // healthcare: not here
  ];
  const rows = [
    { id: 1, 'Full Name': 'a', PhoneNumber: '+61400000011', Date: '04/11/2026', References: 'Migration Leads', Position: 'Visitor Visa', 'Latest Comments': 'called', 'New Comments': 'Lead Source: Meta/WhatsApp Ads\nCampaign: 50% OFF on Australia Visitor Visa Professional Fee' },
    { id: 2, 'Full Name': 'b', PhoneNumber: '+61400000012', Date: '04/11/2026', References: 'Migration Leads', Position: 'Skilled Migration Nurses', 'Latest Comments': '', 'New Comments': 'Source: RN - EOI (Meta form)' },
    { id: 3, 'Full Name': 'c', PhoneNumber: '+61400000013', Date: '04/11/2026', References: 'Website Leads', Position: 'Visitor Visa', 'Latest Comments': '', 'New Comments': 'x' },
    { id: 4, 'Full Name': 'd', PhoneNumber: '+61400000014', Date: '04/11/2026', References: 'Migration Leads', Position: 'Visitor Visa', 'Latest Comments': '', 'New Comments': 'x' },
    { id: 5, 'Full Name': 'e', PhoneNumber: '+61400000015', Date: '01/10/2026', References: 'Migration Leads', Position: '189 visa', 'Latest Comments': 'called', 'New Comments': 'x' },
    { id: 6, 'Full Name': 'f', PhoneNumber: '+61400000016', Date: '04/11/2026', References: 'Social selling', Position: 'Visitor Visa', 'Latest Comments': 'called', 'New Comments': 'x' },
    { id: 7, 'Full Name': 'g', PhoneNumber: '+61400000017', Date: '04/11/2026', References: ' Social Selling ', Position: 'Skilled Migration Nurses', 'Latest Comments': '', 'New Comments': 'x' },
    { id: 8, 'Full Name': 'h', PhoneNumber: '+61400000018', Date: '01/10/2026', References: 'Social selling', Position: '189 visa', 'Latest Comments': '', 'New Comments': 'x' }   // outside the dates
  ];
  const m = buildMigrationReport({ insights: mi, ats: rows, adContacts: {}, from, to });

  it('Meta leads: chats for the chat ads, form leads for RN EOI, 417 and Skilled Migration; healthcare is left out', () => {
    expect(m.top).toEqual({ metaLeads: 80 + 10 + 6, whatsappLeads: 80, formLeads: 16, organic: 1, social: 2, total: 99 });
    expect(m.spend).toMatchObject({ whatsapp: 900, form: 500, migration: 1400 });
  });
  it('lists the positions of the period only, with Meta, organic and all counts', () => {
    const block = m.layout.blocks.find(b => b.title.startsWith('Leads Performance by Position'));
    expect(block.rows).toContainEqual(['Visitor Visa', 1, 1, 1, 2]);           // 1 Meta lead, 1 website lead, 1 social selling lead, 2 Migration Leads rows
    expect(block.head).toEqual(['Position', 'ATS leads from Meta', 'Website leads (organic)', 'Social selling leads', 'All Migration leads']);
    expect(block.rows.map(r => r[0])).not.toContain('189 visa');               // added outside the dates
  });
  it('counts the latest comments of the migration leads added in the period', () => {
    expect(m.comments).toEqual({ added: 3, empty: 2, called: 1 });
  });
  it('counts the social selling leads and their latest comments separately, and only those of the period', () => {
    expect(m.socialComments).toEqual({ added: 2, empty: 1, called: 1 });
    expect(m.layout.tiles.map(t => [t.label, t.value])).toContainEqual(['Social Selling Leads', 2]);
    expect(m.layout.tiles.map(t => [t.label, t.value])).toContainEqual(['Total Leads', 99]);
  });
  it('lists the exact ATS rows by Form, Whatsapp, Website and Social selling', () => {
    expect([m.rows.form.length, m.rows.whatsapp.length, m.rows.website.length, m.rows.social.length]).toEqual([1, 1, 1, 2]);
    expect(m.layout.lists.map(l => l.title)).toEqual(['Form leads', 'Whatsapp leads', 'Website leads', 'Social selling leads']);
  });
  it('draws to an Excel file with a coloured top and its own file name', () => {
    const wb = buildWorkbook(ExcelJS, m);
    expect(m.layout.fileName).toBe('Orbit_Migration_Performance_2026-11-03_to_2026-11-05.xlsx');
    const col = wb.getWorksheet('Overview').getColumn(1).values.filter(Boolean).map(String);
    expect(col[0]).toBe('Orbit AU | Migration Performance');
    expect(col.indexOf('Organic Website Leads')).toBeLessThan(col.indexOf('Ad spend (₹)'));
  });
});
