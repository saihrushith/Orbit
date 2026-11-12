// "Our leads" as the lead tabs hold them, counted per day, so the Analytics tab can set them next to what Meta reports.
// A tab is a chat tab (the bot writes a row when someone messages us) or a form tab (a Meta instant form row). Each belongs to one side:
// Recruitment (healthcare, Scania, Toyota) or Migration; the Raw data tab belongs to either, by the phone line it was written on.
import { CHAT_LOG_START } from './atsInsights.js';

const FORM = { day: 'created_time', campaign: 'campaign_name', kind: 'form', organic: 'is_organic' };
const BOT = { day: 'Timestamp', campaign: 'Campaign', source: 'Lead_Source', kind: 'chat' };
export const TAB_FEEDS = [
  { ...BOT, table: 'leads', side: 'Recruitment', label: 'Whatsapp_Automation - Leads' },
  { ...BOT, table: 'radiographer', side: 'Recruitment', label: 'Whatsapp_Automation - Radiographer' },
  { ...BOT, table: 'scania_technician', side: 'Recruitment', label: 'Whatsapp_Automation - Scania Technician' },
  { ...BOT, table: 'toyota_technician', side: 'Recruitment', label: 'Whatsapp_Automation - Toyota Technician' },
  { table: 'raw_data', day: 'First_Contact', campaign: 'Campaign', source: 'Lead_Source', kind: 'chat', line: 'Line', label: 'Whatsapp_Automation - Raw data' },
  { ...FORM, table: 'meta_leads', side: 'Recruitment', label: 'AU Candidates Form for AI - Sheet1' },
  { ...FORM, table: 'au_candidates_form', side: 'Recruitment', label: 'Candidate Leads | Healthcare - AU Candidates Form' },
  { ...FORM, table: 'poss_copy', side: 'Recruitment', label: 'Candidate Leads | Healthcare - POSS-copy' },
  { ...BOT, table: 'visa_189', side: 'Migration', label: '189 visa - 189 visa' },
  { ...BOT, table: 'visitor_visa', side: 'Migration', label: '189 visa - Visitor Visa' },
  { ...BOT, table: 'working_holiday_visa', side: 'Migration', label: '189 visa - Working Holiday Visa' },
  { ...BOT, table: 'visa_485', side: 'Migration', label: '485 Visa Leads - 485 visa' },
  { ...BOT, table: 'family_visa', side: 'Migration', label: 'Family Visa Leads - Family Visa' },
  { ...FORM, table: 'working_holiday_417', side: 'Migration', label: 'Meta Automated Lead Delivery - Australia Visa 417' },
  { ...FORM, table: 'skilled_migration', side: 'Migration', label: 'Meta Automated Lead Delivery - Skilled Migration' },
  { ...FORM, table: 'visa_417_form', side: 'Migration', label: 'Meta Automated Lead Delivery - 417 Visa' },
  { ...FORM, table: 'rn_eoi', side: 'Migration', label: 'Meta Automated Lead Delivery - RN - EOI' }
];

const IST = 19800000;
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

// The IST day of a cell: a timestamp with an offset is moved to IST, a plain date is taken as written (day/month/year, or year-month-day).
export function dayOfCell(value) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?/);
  if (m) {
    if (m[4] && m[5]) {
      const t = Date.parse(s.replace(' ', 'T'));
      if (!Number.isNaN(t)) return new Date(t + IST).toISOString().slice(0, 10);
    }
    return iso(+m[1], +m[2], +m[3]);
  }
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/);
  if (m) return +m[2] <= 12 ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
  return null;
}

// Raw rows of one table -> { side, kind, day, label, campaign, source }. Organic form rows are not Meta leads.
export function tabRowsOf(feed, rows) {
  const out = [];
  for (const r of rows || []) {
    if (feed.organic && /^true$/i.test(String(r[feed.organic] ?? ''))) continue;
    const day = dayOfCell(r[feed.day]);
    if (!day) continue;
    const side = feed.line ? (/^student/i.test(String(r[feed.line] ?? '')) ? 'Migration' : 'Recruitment') : feed.side;
    out.push({ side, kind: feed.kind, day, label: feed.label, campaign: String(r[feed.campaign] ?? '').trim(), source: feed.source ? String(r[feed.source] ?? '').trim() : '' });
  }
  return out;
}

const SIDE_OF_META = { Healthcare: 'Recruitment', Technicians: 'Recruitment', Migration: 'Migration' };
export const SIDES = ['Recruitment', 'Migration'];
const addDays = (isoDay, n) => { const [y, m, d] = isoDay.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };

// What Meta reports against what the tabs hold, per side and per day. metaRecords are atsInsights.toMetaRecords rows; Boost posts have no side and are left out.
export function reconcile(metaRecords, tabRows, { from, to }, sides = SIDES) {
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return sides.map((side) => {
    const perDay = new Map(days.map(d => [d, { day: d, metaChats: 0, metaForms: 0, tabChats: 0, tabForms: 0 }]));
    for (const r of metaRecords) {
      if (SIDE_OF_META[r.side] !== side || !perDay.has(r.date)) continue;
      const x = perDay.get(r.date);
      x.metaChats += r.chats;
      x.metaForms += r.formLeads;
    }
    for (const r of tabRows) {
      if (r.side !== side || !perDay.has(r.day)) continue;
      perDay.get(r.day)[r.kind === 'chat' ? 'tabChats' : 'tabForms'] += 1;
    }
    const rows = [...perDay.values()].map(x => ({ ...x, metaTotal: x.metaChats + x.metaForms, tabTotal: x.tabChats + x.tabForms, gap: x.metaChats + x.metaForms - x.tabChats - x.tabForms }));
    const sum = (k) => rows.reduce((t, x) => t + x[k], 0);
    const metaChats = sum('metaChats'); const metaForms = sum('metaForms'); const tabChats = sum('tabChats'); const tabForms = sum('tabForms');
    // The two reasons that can be told from the numbers alone.
    const beforeLog = rows.filter(x => x.day < CHAT_LOG_START).reduce((t, x) => t + x.metaChats, 0);
    const noFormDays = rows.filter(x => x.metaForms > 0 && x.tabForms === 0 && x.day >= CHAT_LOG_START);
    return {
      side, rows, metaChats, metaForms, metaTotal: metaChats + metaForms, tabChats, tabForms, tabTotal: tabChats + tabForms, gap: metaChats + metaForms - tabChats - tabForms,
      chatsBeforeLog: beforeLog, formDaysWithNone: noFormDays.length, formsOnThoseDays: noFormDays.reduce((t, x) => t + x.metaForms, 0)
    };
  });
}
