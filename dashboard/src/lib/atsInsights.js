// The numbers on the ATS dashboard's Analytics tab: ATS leads with the same kind of column filters the sheet has,
// Meta ad spend and results (meta_ad_insights, one row per ad per IST day), and how the two relate (cost per ATS lead).
// Email numbers come from emailAnalytics.js. Everything works on plain arrays so it can be tested without a browser.
import { addDays, leadSourceOf, normalizePosition, normalizeReference, normalizeStage, parseLeadDate, referenceGroup } from './leadAnalytics.js';

const clean = (v) => String(v === null || v === undefined ? '' : v).trim();
export const BLANK = '(Blanks)';

// ---- Latest Comments, grouped into the outcomes the team uses ---------------------------------------------------
export const COMMENT_GROUPS = [
  'Wants work visa / PR (not relevant)', 'Dead lead - not responded', 'Not responding', 'Not interested', 'Not eligible',
  'Dead lead - no WhatsApp', 'Interested - call arranged / to arrange', 'Waiting for reply', 'Repeated lead', 'No comment', 'Other'
];
export function commentGroupOf(text) {
  const s = clean(text).toLowerCase();
  if (!s) return 'No comment';
  if (/repeated/.test(s)) return 'Repeated lead';
  if (/work visa|permanent visa|not relevent|not relevant/.test(s)) return 'Wants work visa / PR (not relevant)';
  if (/no whats/.test(s)) return 'Dead lead - no WhatsApp';
  if (/not eligible|refusal|cant speak|pakistan|bangladeshi|age is/.test(s)) return 'Not eligible';
  if (/not interest/.test(s)) return 'Not interested';
  if (/interest|intersted|call/.test(s)) return 'Interested - call arranged / to arrange';
  if (/dead/.test(s) && /respond/.test(s)) return 'Dead lead - not responded';
  if (/respond/.test(s)) return 'Not responding';
  if (/texted|waiting|reached out/.test(s)) return 'Waiting for reply';
  return 'Other';
}

// ---- ATS rows -> one record per row with every filterable value worked out ----------------------------------------
// Recruitment = healthcare, Scania and Toyota leads (Marketing, Scania and Toyota references); Migration = Migration Leads (visas).
export function sideOfLead(reference) {
  if (reference === 'Marketing Leads' || reference === 'Scania Leads' || reference === 'Toyota Leads') return 'Recruitment';
  if (reference === 'Migration Leads') return 'Migration';
  return 'Other';
}

export function toAtsRecords(rows) {
  return (rows || []).map((r) => {
    const reference = normalizeReference(r.References);
    return {
      date: parseLeadDate(r.Date),
      reference,
      group: referenceGroup(reference),
      side: sideOfLead(reference),
      position: normalizePosition(r.Position),
      region: clean(r.Region) || BLANK,
      stage: normalizeStage(r.Status),
      relevancy: clean(r['Lead Relevancy']) || BLANK,
      ql: clean(r['Qualified Lead']) || BLANK,
      sql: clean(r['Sales Qualified Lead']) || BLANK,
      comment: commentGroupOf(r['Latest Comments']),
      source: leadSourceOf(r['New Comments']),
      hasScreening: clean(r['Screening Date']) !== '',
      hasFollowUp: clean(r['Candidate Follow-up Date']) !== '',
      hasEmail: clean(r.Email) !== ''
    };
  });
}

// The filters offered on the tab, in the order shown. `key` is the field on an ATS record.
export const ATS_FILTERS = [
  { key: 'reference', label: 'Source (References)' },
  { key: 'position', label: 'Position' },
  { key: 'region', label: 'Region' },
  { key: 'stage', label: 'Status' },
  { key: 'relevancy', label: 'Lead relevancy' },
  { key: 'ql', label: 'Qualified lead' },
  { key: 'sql', label: 'Sales qualified lead' },
  { key: 'comment', label: 'Latest comment' },
  { key: 'source', label: 'Found us via' }
];

// selected = { key: ['value', ...] }; no entry (or an empty list) for a key means "everything".
export function applyAtsFilters(records, selected, ignoreKey = null) {
  const active = ATS_FILTERS.filter(f => f.key !== ignoreKey && selected[f.key]?.length);
  if (!active.length) return records;
  const sets = active.map(f => [f.key, new Set(selected[f.key])]);
  return records.filter(r => sets.every(([key, set]) => set.has(r[key])));
}

// The values a filter can pick, most common first, counted over the records the other filters leave.
export function filterOptions(records, key) {
  const m = new Map();
  for (const r of records) m.set(r[key], (m.get(r[key]) || 0) + 1);
  return [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export const atsInRange = (records, { from, to }) => records.filter(r => r.date && r.date >= from && r.date <= to);

export function summarizeAts(records) {
  const n = (f) => records.reduce((s, r) => s + (f(r) ? 1 : 0), 0);
  const marked = (v) => v !== BLANK;
  return {
    total: records.length,
    recruitment: n(r => r.side === 'Recruitment'),
    migration: n(r => r.side === 'Migration'),
    qualified: n(r => marked(r.ql)),
    salesQualified: n(r => marked(r.sql)),
    interested: n(r => r.comment === 'Interested - call arranged / to arrange'),
    screenings: n(r => r.hasScreening),
    followUps: n(r => r.hasFollowUp)
  };
}

// ---- Meta ads ---------------------------------------------------------------------------------------------------
// Recruitment ads: healthcare roles, Scania and Toyota technicians, and the "Candidates ..." campaigns (their form is the healthcare
// role form). Boosted posts are shown apart. Every other campaign is a visa campaign = Migration.
const RECRUITMENT = /(^|\W)(ahc|ahpra)(\W|$)|radiograph|sonograph|podiatr|speech|occupational|health|scania|toyota|candidates/i;
export function sideOfCampaign(name) {
  const s = clean(name);
  if (/boost/i.test(s)) return 'Boost posts';
  return RECRUITMENT.test(s) ? 'Recruitment' : 'Migration';
}
// Both 417 campaigns are the Working Holiday visa; the other migration campaigns keep their own name.
const CAMPAIGN_LABEL = { '417 Visa - LF': 'Working Holiday Visa (417)', '417 Visa - Forms': 'Working Holiday Visa (417)', 'AUS - Visitor Visa': 'Visitor Visa', '189 Whatsapp': '189 Visa (Whatsapp)' };
export const campaignLabel = (name) => CAMPAIGN_LABEL[clean(name)] || clean(name) || 'Unnamed campaign';

export function recruitmentRole(r) {
  const t = `${r.campaign_name || ''} ${r.adset_name || ''} ${r.ad_name || ''}`;
  if (/scania/i.test(t)) return 'Scania technicians';
  if (/toyota/i.test(t)) return 'Toyota technicians';
  if (/radiograph|ahpra/i.test(t)) return 'Radiographer';
  if (/sonograph/i.test(t)) return 'Sonographer';
  if (/podiatr/i.test(t)) return 'Podiatrist';
  if (/speech/i.test(t)) return 'Speech Pathologist';
  if (/occupational|(^|\W)ot(\W|$)/i.test(t)) return 'OT';
  return 'Other recruitment ads';
}

const num = (v) => Number(v) || 0;
// Recruitment ads mostly reach us through WhatsApp, so their "leads" are chats started (else form leads); visa ads use form leads, else chats.
export function toMetaRecords(rows) {
  return (rows || []).map((r) => {
    const side = sideOfCampaign(r.campaign_name);
    const chats = num(r.chats);
    const formLeads = num(r.form_leads);
    return {
      date: clean(r.day).slice(0, 10), side, campaign: campaignLabel(r.campaign_name), adset: clean(r.adset_name), ad: clean(r.ad_name),
      role: side === 'Recruitment' ? recruitmentRole(r) : '',
      spend: num(r.spend), impressions: num(r.impressions), reach: num(r.reach), clicks: num(r.clicks), chats, formLeads,
      leads: side === 'Recruitment' ? (chats || formLeads) : (formLeads || chats)
    };
  });
}

const ratio = (a, b, scale = 1) => (b > 0 ? (a / b) * scale : null);
export function totalsOf(list) {
  const t = list.reduce((s, r) => ({ spend: s.spend + r.spend, impressions: s.impressions + r.impressions, reach: s.reach + r.reach, clicks: s.clicks + r.clicks, leads: s.leads + r.leads }),
    { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0 });
  return { ...t, ctr: ratio(t.clicks, t.impressions, 100), cpc: ratio(t.spend, t.clicks), cpl: t.leads > 0 && t.spend > 0 ? t.spend / t.leads : null };
}

// Spend and results grouped by a field (campaign, side, role ...), biggest spend first.
export function groupMeta(list, keyOf) {
  const groups = new Map();
  for (const r of list) {
    const k = keyOf(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return [...groups.entries()].map(([key, items]) => ({ key, ...totalsOf(items) })).sort((a, b) => b.spend - a.spend || a.key.localeCompare(b.key));
}

export const metaInRange = (records, { from, to }) => records.filter(r => r.date >= from && r.date <= to);

// What one ATS lead cost: the side's ad spend divided by the side's ATS leads in the same period.
export function costPerAtsLead(metaList, atsList) {
  return ['Recruitment', 'Migration'].map((side) => {
    const spend = metaList.filter(r => r.side === side).reduce((s, r) => s + r.spend, 0);
    const leads = atsList.filter(r => r.side === side).length;
    return { side, spend, leads, cost: leads > 0 && spend > 0 ? spend / leads : null };
  });
}

// Chart rows: one per bucket, each value added into its group (e.g. spend by side, mails by kind).
export function sumSeries(items, buckets, groups, dateOf, groupOf, valueOf) {
  const bucketOf = new Map();
  buckets.forEach((b, i) => { for (let d = b.from; d <= b.to; d = addDays(d, 1)) bucketOf.set(d, i); });
  const rows = buckets.map(bucket => ({ bucket, total: 0, by: Object.fromEntries(groups.map(g => [g, 0])) }));
  for (const item of items) {
    const i = bucketOf.get(dateOf(item));
    if (i === undefined) continue;
    const g = groupOf(item);
    const v = Math.round(valueOf(item));
    if (g in rows[i].by) rows[i].by[g] += v;
    rows[i].total += v;
  }
  return rows;
}

// Everything the ad account has spent, split into Recruitment, Migration (visas) and boosted posts, with the campaigns inside each.
export function spendSinceStart(records) {
  const total = records.reduce((sum, r) => sum + r.spend, 0);
  const sides = ['Recruitment', 'Migration', 'Boost posts'].map((side) => {
    const list = records.filter(r => r.side === side);
    const spend = list.reduce((sum, r) => sum + r.spend, 0);
    return { side, spend, share: total > 0 ? (spend / total) * 100 : 0, campaigns: groupMeta(list, r => r.campaign) };
  });
  const firstDay = records.reduce((m, r) => (r.date && (!m || r.date < m) ? r.date : m), null);
  return { total, sides, firstDay };
}
