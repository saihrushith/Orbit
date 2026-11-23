// The numbers on the ATS dashboard's Analytics tab: ATS leads with the same kind of column filters the sheet has,
// Meta ad spend and results (meta_ad_insights, one row per ad per IST day), and how the two relate (cost per ATS lead).
// Email numbers come from emailAnalytics.js. Everything works on plain arrays so it can be tested without a browser.
import { addDays, leadSourceOf, normalizePosition, normalizeReference, normalizeStage, parseLeadDate, referenceGroup } from './leadAnalytics.js';

const clean = (v) => String(v === null || v === undefined ? '' : v).trim();
export const BLANK = '(Blanks)';

// ---- Latest Comments, grouped into the outcomes the team uses ---------------------------------------------------
export const COMMENT_GROUPS = [
  'Wants work visa / PR (not relevant)', 'Dead lead - not responded', 'Not responding', 'Not interested', 'Not eligible',
  'Dead lead - no WhatsApp', 'Interested - call arranged / to arrange', 'Converted', 'Waiting for reply', 'Repeated lead', 'No comment', 'Other'
];
export function commentGroupOf(text) {
  const s = clean(text).toLowerCase();
  if (!s) return 'No comment';
  if (/^dead lead\b/.test(s)) return /no whats/.test(s) ? 'Dead lead - no WhatsApp' : 'Dead lead - not responded'; // "Dead lead - <reason>" is a dead lead whatever the reason says
  if (/^converted\b/.test(s)) return 'Converted';                                 // "Converted - <note>": the lead became a customer
  if (/^(followup\s*-\s*)?not responding\b/.test(s)) return 'Not responding';    // "Followup - Not Responding - <note>" (and the older "Not responding - <note>") is Not responding whatever the note says
  if (/^positive\b/.test(s)) return 'Interested - call arranged / to arrange';   // "Positive - <note>" counts as positive whatever the note says
  if (/repeated/.test(s)) return 'Repeated lead';
  if (/work visa|permanent visa|not relevent|not relevant/.test(s)) return 'Wants work visa / PR (not relevant)';
  if (/no whats/.test(s)) return 'Dead lead - no WhatsApp';
  if (/not eligible|refusal|cant speak|pakistan|bangladeshi|age is/.test(s)) return 'Not eligible';
  if (/not interest|not contacting/.test(s)) return 'Not interested';
  if (/interest|intersted|call|positive/.test(s)) return 'Interested - call arranged / to arrange';
  if (/dead/.test(s) && /respond/.test(s)) return 'Dead lead - not responded';
  if (/dead lead/.test(s)) return 'Dead lead - not responded'; // what the Tasks screen writes for a dead lead
  if (/respond/.test(s)) return 'Not responding';
  if (/texted|waiting|reached out/.test(s)) return 'Waiting for reply';
  return 'Other';
}

// ---- Where a lead came from, read from the New Comments text the lead feeds write -----------------------------------
// A Meta lead is one that came from a Meta ad: the WhatsApp bot's "Lead Source: Meta/WhatsApp Ads", a Facebook Lead Ad, or one of the
// Meta forms ("Source: ... (Meta form)"). Leads from the website, organic chats, LinkedIn, the sales team and so on are not Meta leads.
export const isMetaLead = (newComments) => /Lead Source:\s*(Meta|Facebook)|Source:[^\n\r]*\(Meta form\)|Source:\s*Facebook Lead Ad/i.test(clean(newComments));
// The ad campaign written in the comments ("Campaign: Chat with us"), named the way the Meta ad numbers name it. '' when none was recorded
// (a Meta permission error text sometimes lands there and is ignored).
export function campaignOfLead(newComments) {
  const m = clean(newComments).match(/Campaign:\s*([^\n\r]+)/i);
  const name = m ? m[1].trim() : '';
  return !name || /permission|facebook\.com\/business|^meta\//i.test(name) ? '' : campaignLabel(name);
}

// What an ATS lead records about its ad (the bot's ad headline, a form's source name) is not the Meta campaign name; this names the Meta campaign
// that paid for it, so the lead lands on the same row as that campaign's spend. A name that matches nothing keeps its own label.
export function adCampaignOf(name) {
  const s = clean(name);
  if (!s) return '';
  if (/visitor/i.test(s)) return 'Visitor Visa';
  if (/radiograph/i.test(s)) return 'AHPRA Registered Radiographer';
  // "Build your OT career" is a Migration campaign (189/190 visa), not a healthcare job ad, so it keeps its own name.
  if (/career/i.test(s)) return campaignLabel(s);
  if (/occupational|sonograph|podiatr|speech/i.test(s)) return 'AHC - AD Sets';
  if (/rn\s*-?\s*eoi/i.test(s)) return 'RN - EOI - Forms';
  if (/skilled migration|pr (journey|eligibility)/i.test(s)) return 'Skilled Migration Visa – Australia';
  if (/(^|\W)189(\W|$)/.test(s)) return '189 Visa (Whatsapp)';
  if (/working holiday|subclass 4(17|62)/i.test(s)) return 'Working Holiday Visa (417)';
  if (/check your australia visa eligibility/i.test(s)) return 'AUS - VISA';
  if (/bring your family|family visa/i.test(s)) return 'Family Visa';
  if (/417/.test(s)) return campaignLabel('417 Visa - Forms');
  if (/candidates?\s*al/i.test(s)) return 'Candidates AL';
  return campaignLabel(s);
}
// The form named in "Source: RN - EOI (Meta form)", '' when the lead did not come from a Meta form.
const formSourceOf = (nc) => { const m = clean(nc).match(/Source:\s*([^\n\r]*?)\s*\(Meta form\)/i); return m ? m[1].trim() : ''; };

// Only leads under these References can be Meta leads (chosen by the team); Sales team, website, university, organic, LinkedIn and Naukri never are.
const META_REFERENCES = new Set(['marketing leads', 'migration leads', 'toyota leads', 'scania leads', 'facebook lead']);
export const canBeMeta = (reference) => META_REFERENCES.has(clean(reference).toLowerCase());
// A lead whose comments say Organic/Direct is not a Meta lead, whatever else matches.
const isOrganic = (nc) => /Lead Source:\s*Organic/i.test(clean(nc));

// The Reference as the team wrote it, so AU University, Orbit AU Website, Sales team ... each keep their own row instead of one "Other".
// Known spellings merge (Marketing leads = Marketing Leads); any other text only gets capital first letters.
export function referenceLabel(raw) {
  const s = clean(raw).replace(/\s+/g, ' ');
  if (!s) return 'No reference';
  const known = normalizeReference(s);
  return known !== 'Other' ? known : s.replace(/(^|\s)([a-z])/g, (_, space, letter) => space + letter.toUpperCase());
}
// "Sales team" rows are leads the team added by hand, not leads that came to us: the Migration dashboard leaves them out of its analytics.
export const isSalesTeamReference = (reference) => /^sales team$/i.test(clean(reference));

// ---- ATS rows -> one record per row with every filterable value worked out ----------------------------------------
// Healthcare = Marketing Leads that are not a Toyota / Scania / visa position; Migration = Migration Leads.
export function sideOfLead(reference, rawPosition) {
  if (reference === 'Marketing Leads' && !/toyota|scania|visa/i.test(clean(rawPosition))) return 'Healthcare';
  if (reference === 'Migration Leads') return 'Migration';
  return 'Other';
}

// `adContacts.raw` / `.forms` map the last 9 digits of a phone to the ad the WhatsApp bot logged (raw_data) / the campaign of its Meta form (meta_leads).
export function toAtsRecords(rows, adContacts = {}) {
  const rawCampaigns = adContacts.raw || {};
  const formCampaigns = adContacts.forms || {};
  const templates = adContacts.templates || {};
  const formDays = adContacts.formDays || {};
  return (rows || []).map((r) => {
    const reference = referenceLabel(r.References);
    const digits = clean(r.PhoneNumber).replace(/\D/g, '');
    const rawCampaign = digits.length >= 8 ? rawCampaigns[digits.slice(-9)] : '';
    const formCampaign = digits.length >= 8 ? formCampaigns[digits.slice(-9)] : '';
    const formSource = formSourceOf(r['New Comments']);
    const fromComments = isMetaLead(r['New Comments']);
    const eligible = canBeMeta(r.References) && !isOrganic(r['New Comments']);
    // Meta's click-to-WhatsApp ads open the chat with a ready-made message. A lead that opened with it came from an ad even when the bot saved it as Organic/Direct.
    const adTemplate = digits.length >= 8 && !!templates[digits.slice(-9)] && canBeMeta(r.References);
    return {
      phone9: digits.length >= 8 ? digits.slice(-9) : '',
      id: r.id, name: clean(r['Full Name']), phone: clean(r.PhoneNumber), rawReference: clean(r.References), latestComment: clean(r['Latest Comments']), raw: r,
      date: parseLeadDate(r.Date),
      reference,
      group: referenceGroup(reference),
      side: sideOfLead(reference, r.Position),
      position: normalizePosition(r.Position),
      region: clean(r.Region) || BLANK,
      stage: normalizeStage(r.Status),
      relevancy: clean(r['Lead Relevancy']) || BLANK,
      ql: clean(r['Qualified Lead']) || BLANK,
      sql: clean(r['Sales Qualified Lead']) || BLANK,
      comment: commentGroupOf(r['Latest Comments']),
      source: leadSourceOf(r['New Comments']),
      // A lead with an ad campaign is a Meta lead, whatever its Reference or source says; without one the comments and the Reference decide.
      // The day the lead came to us from Meta (a Meta form's day; a returning person keeps their old ATS Date).
      metaDate: (formCampaign && formDays[digits.slice(-9)]) || parseLeadDate(r.Date),
      fromMeta: !!(rawCampaign || formCampaign || campaignOfLead(r['New Comments'])) || (eligible && fromComments) || adTemplate,
      // True when the only sign of the ad is the ready-made first message (no campaign was recorded for the lead).
      adTemplateOnly: adTemplate && !(rawCampaign || formCampaign || campaignOfLead(r['New Comments'])) && !(eligible && fromComments),
      // How it reached us: a Meta form, or a chat from a WhatsApp ad.
      channel: formSource || formCampaign ? 'form' : (rawCampaign || adTemplate || /Lead Source:\s*Meta\/WhatsApp/i.test(clean(r['New Comments'])) ? 'whatsapp' : ''),
      campaign: adCampaignOf(campaignOfLead(r['New Comments']) || formSource || rawCampaign || formCampaign),
      hasScreening: clean(r['Screening Date']) !== '',
      hasFollowUp: clean(r['Candidate Follow-up Date']) !== '',
      hasEmail: clean(r.Email) !== ''
    };
  });
}

// The filters offered on the tab, in the order shown. `key` is the field on an ATS record.
export const ATS_FILTERS = [
  { key: 'reference', label: 'Reference' },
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

// Each Reference with the campaigns its leads came from, for the leads given: one subtotal row per Reference (biggest first) followed by its campaigns.
// A lead whose comments name no ad campaign is counted under NO_CAMPAIGN.
export const NO_CAMPAIGN = 'No campaign recorded';
export function referenceCampaignRows(records) {
  const refs = new Map();
  for (const r of records) {
    if (!refs.has(r.reference)) refs.set(r.reference, { total: 0, camps: new Map() });
    const g = refs.get(r.reference);
    const camp = r.campaign || NO_CAMPAIGN;
    g.total += 1;
    g.camps.set(camp, (g.camps.get(camp) || 0) + 1);
  }
  const out = [];
  for (const [reference, g] of [...refs.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))) {
    out.push({ key: `ref:${reference}`, reference, campaign: 'All campaigns', count: g.total, share: 1, subtotal: true });
    for (const [campaign, count] of [...g.camps.entries()].sort((a, b) => (a[0] === NO_CAMPAIGN) - (b[0] === NO_CAMPAIGN) || b[1] - a[1] || a[0].localeCompare(b[0]))) {
      out.push({ key: `camp:${reference}:${campaign}`, reference, campaign, count, share: count / g.total, subtotal: false });
    }
  }
  return out;
}

export const atsInRange = (records, { from, to }) => records.filter(r => r.date && r.date >= from && r.date <= to);
// Meta leads are placed on the day they came from Meta, not on the ATS Date of a person who was already in the ATS.
export const metaAtsInRange = (records, { from, to }) => records.filter(r => r.metaDate && r.metaDate >= from && r.metaDate <= to);

export function summarizeAts(records) {
  const n = (f) => records.reduce((s, r) => s + (f(r) ? 1 : 0), 0);
  const marked = (v) => v !== BLANK;
  return {
    total: records.length,
    healthcare: n(r => r.side === 'Healthcare'),
    migration: n(r => r.side === 'Migration'),
    qualified: n(r => marked(r.ql)),
    salesQualified: n(r => marked(r.sql)),
    interested: n(r => r.comment === 'Interested - call arranged / to arrange'),
    screenings: n(r => r.hasScreening),
    followUps: n(r => r.hasFollowUp)
  };
}

// ---- Meta ads ---------------------------------------------------------------------------------------------------
// "Candidates ..." campaigns (for example Candidates AL) recruit healthcare staff too.
const HEALTH = /(^|\W)(ahc|ahpra)(\W|$)|radiograph|sonograph|podiatr|speech|occupational|health|candidate/i;
export function sideOfCampaign(name) {
  const s = clean(name);
  if (/boost/i.test(s)) return 'Boost / other';
  if (/scania|toyota/i.test(s)) return 'Technicians';   // their leads are Marketing leads
  return HEALTH.test(s) ? 'Healthcare' : 'Migration';
}
// Both 417 campaigns are the Working Holiday visa; the other migration campaigns keep their own name.
const CAMPAIGN_LABEL = {
  '417 Visa - LF': 'Working Holiday Visa (417)', '417 Visa - Forms': 'Working Holiday Visa (417)',
  'Subclass 462 — Work and Holiday Visa': 'Working Holiday Visa (417)', 'Subclass 417 — Working Holiday Visa': 'Working Holiday Visa (417)',
  'AUS - Visitor Visa': 'Visitor Visa', '189 Whatsapp': '189 Visa (Whatsapp)', '189 - Industry': '189 Visa (Whatsapp)',
  'Skilled Migration Visa': 'Skilled Migration Visa – Australia'
};
export const campaignLabel = (name) => CAMPAIGN_LABEL[clean(name)] || clean(name) || 'Unnamed campaign';

export function healthcareRole(r) {
  const t = `${r.campaign_name || ''} ${r.adset_name || ''} ${r.ad_name || ''}`;
  if (/radiograph|ahpra/i.test(t)) return 'Radiographer';
  if (/sonograph/i.test(t)) return 'Sonographer';
  if (/podiatr/i.test(t)) return 'Podiatrist';
  if (/speech/i.test(t)) return 'Speech Pathologist';
  if (/occupational|(^|\W)ot(\W|$)/i.test(t)) return 'OT';
  return 'Other healthcare ads';
}

// The recruitment position of an ATS lead, matched on the exact Position the ATS shows (case, spaces, "_" and a plural "s" ignored),
// so the count here is the count of that Position in the ATS. '' = any other Position.
const RECRUITMENT_POSITIONS = {
  radiographer: 'Radiographer', sonographer: 'Sonographer', 'occupational therapist': 'OT', 'occupational therapists': 'OT',
  podiatrist: 'Podiatrist', 'speech pathologist': 'Speech Pathologist'
};
export function recruitmentRoleOfPosition(position) {
  return RECRUITMENT_POSITIONS[clean(position).toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ')] || '';
}
// A looser reading for website and organic leads, whose Position is typed by the person ("Radiologic Technologist", "Occupational Therapy",
// "Speech and Language Pathologist"). The exact reading above stays for the Meta numbers.
export function healthcareRoleOfPosition(position) {
  const exact = recruitmentRoleOfPosition(position);
  if (exact) return exact;
  const s = clean(position).toLowerCase();
  if (/radiograph|radiologic|radiology tech/.test(s)) return 'Radiographer';
  if (/sonograph|ultrasound/.test(s)) return 'Sonographer';
  if (/occupational therap/.test(s)) return 'OT';
  if (/podiatr/.test(s)) return 'Podiatrist';
  if (/speech.*patholog|patholog.*speech|speech (and|&) language/.test(s)) return 'Speech Pathologist';
  return '';
}

const num = (v) => Number(v) || 0;
// Healthcare ads reach us through WhatsApp, so their "leads" are chats started; other ads use instant-form leads, else chats.
export function toMetaRecords(rows) {
  return (rows || []).map((r) => {
    const side = sideOfCampaign(r.campaign_name);
    const chats = num(r.chats);
    const formLeads = num(r.form_leads);
    // "Candidates ..." are lead-form campaigns: Meta Ads Manager reports their form leads as the results.
    const isFormCampaign = /candidate/i.test(clean(r.campaign_name));
    return {
      date: clean(r.day).slice(0, 10), side, campaign: campaignLabel(r.campaign_name), adset: clean(r.adset_name), ad: clean(r.ad_name),
      role: side === 'Healthcare' ? healthcareRole(r) : '',
      spend: num(r.spend), impressions: num(r.impressions), reach: num(r.reach), clicks: num(r.clicks), chats, formLeads,
      leads: isFormCampaign ? formLeads : (side === 'Healthcare' ? chats : (formLeads || chats)),
      // What "leads" counts for this ad: chats started, or instant-form leads.
      kind: isFormCampaign || (side !== 'Healthcare' && formLeads) ? 'form' : 'chat'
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

// Meta leads (what the ads report) next to the ATS leads that came from Meta, per campaign. An ATS campaign the ads do not list still gets a row.
export function compareMetaToAts(metaList, atsMetaList) {
  const rows = new Map();
  const row = (key) => { if (!rows.has(key)) rows.set(key, { key, spend: 0, leads: 0, chats: 0, formLeads: 0, ats: 0, atsWhatsapp: 0, atsForm: 0 }); return rows.get(key); };
  for (const r of metaList) { const x = row(r.campaign); x.spend += r.spend; x.leads += r.leads; x.chats += r.chats; x.formLeads += r.formLeads; }
  for (const r of atsMetaList) {
    const x = row(r.campaign || 'No campaign');
    x.ats += 1;
    if (r.channel === 'whatsapp') x.atsWhatsapp += 1; else if (r.channel === 'form') x.atsForm += 1;
  }
  return [...rows.values()]
    .map(x => ({ ...x, cpl: x.leads > 0 && x.spend > 0 ? x.spend / x.leads : null, costPerAts: x.ats > 0 && x.spend > 0 ? x.spend / x.ats : null }))
    .sort((a, b) => b.spend - a.spend || b.ats - a.ats || a.key.localeCompare(b.key));
}

// What one ATS lead cost: the side's ad spend divided by the side's ATS leads (from Meta) in the same period.
export function costPerAtsLead(metaList, atsList) {
  return ['Healthcare', 'Migration'].map((side) => {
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
