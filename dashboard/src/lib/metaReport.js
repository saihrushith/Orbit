import { metaAtsInRange, recruitmentRoleOfPosition, toAtsRecords, toMetaRecords } from './atsInsights.js';

// The Meta ads performance report for one date range (IST days, both ends included). Pure: give it the loaded data, get the numbers.
// Only the healthcare campaigns and positions the team named count here.
export const WHATSAPP_CAMPAIGNS = ['AHC - AD Sets', 'AHPRA Registered Radiographer'];
export const FORM_CAMPAIGNS = ['Candidates AL'];
export const REPORT_ROLES = ['OT', 'Radiographer', 'Sonographer', 'Speech Pathologist', 'Podiatrist'];
export const OTHER_ROLE = 'Other healthcare ads';
export const ORGANIC_REFERENCE = 'Orbit AU Organic Leads';   // nothing is fed under it yet, so it counts 0 until it is
const WEBSITE_REFERENCES = ['orbit au website', 'website leads'];

const sum = (list, f) => list.reduce((t, r) => t + f(r), 0);
const ratio = (a, b) => (b > 0 ? a / b : null);
const roleOfPosition = (position) => recruitmentRoleOfPosition(position);
const rowOut = (r) => [r.date, r.name, r.phone, r.position, r.rawReference, r.stage, r.campaign];
export const ROW_HEADER = ['Date', 'Name', 'Phone', 'Position', 'Reference', 'Status', 'Campaign'];

// Per person: the relevant leads added in the period that they commented on, and every relevant lead they commented on.
export function salesRows(events, relevantIds) {
  const added = new Set();
  for (const e of events) if (e.kind === 'added' && relevantIds.has(e.row_id)) added.add(e.row_id);
  const people = new Map();
  for (const e of events) {
    if (e.kind !== 'comment' || !relevantIds.has(e.row_id) || !e.by_name) continue;
    if (!people.has(e.by_name)) people.set(e.by_name, { name: e.by_name, worked: new Set(), added: new Set() });
    const p = people.get(e.by_name);
    p.worked.add(e.row_id);
    if (added.has(e.row_id)) p.added.add(e.row_id);
  }
  return {
    totalAdded: added.size,
    rows: [...people.values()].map(p => ({ name: p.name, added: p.added.size, worked: p.worked.size })).sort((a, b) => b.worked - a.worked || a.name.localeCompare(b.name))
  };
}

export function buildMetaReport({ insights, ats, adContacts, from, to, salesEvents = null }) {
  const meta = toMetaRecords(insights).filter(r => r.date >= from && r.date <= to);
  const wa = meta.filter(r => WHATSAPP_CAMPAIGNS.includes(r.campaign));
  const fm = meta.filter(r => FORM_CAMPAIGNS.includes(r.campaign));
  const both = [...wa, ...fm];
  const records = toAtsRecords(ats, adContacts);
  const campaigns = [...WHATSAPP_CAMPAIGNS, ...FORM_CAMPAIGNS];
  const relevant = (r) => REPORT_ROLES.includes(roleOfPosition(r.position));
  // A Meta lead whose campaign was never recorded (the bot saved it without one) still counts when its position is one of the healthcare roles.
  const atsMeta = metaAtsInRange(records, { from, to }).filter(r => r.fromMeta && (campaigns.includes(r.campaign) || (!r.campaign && relevant(r))));
  const inRange = records.filter(r => r.date && r.date >= from && r.date <= to);
  const organic = inRange.filter(r => r.rawReference.toLowerCase() === ORGANIC_REFERENCE.toLowerCase());

  const waLeads = sum(wa, r => r.leads);
  const fmLeads = sum(fm, r => r.leads);
  const waSpend = sum(wa, r => r.spend);
  const fmSpend = sum(fm, r => r.spend);
  const metaLeads = waLeads + fmLeads;
  const roleOfAts = (r) => roleOfPosition(r.position) || OTHER_ROLE;
  const roles = [...REPORT_ROLES, OTHER_ROLE].map(role => ({
    role,
    metaLeads: sum(both.filter(r => (r.role || OTHER_ROLE) === role), r => r.leads),
    atsLeads: atsMeta.filter(r => roleOfAts(r) === role).length,
    organic: organic.filter(r => roleOfAts(r) === role).length
  }));
  const qualifiedAts = (channel) => atsMeta.filter(r => r.channel === channel && relevant(r)).length;
  const cost = [
    { side: 'Form', spend: fmSpend, ats: qualifiedAts('form') },
    { side: 'Whatsapp', spend: waSpend, ats: qualifiedAts('whatsapp') }
  ].map(x => ({ ...x, costPerAts: ratio(x.spend, x.ats) }));

  const rows = {
    form: atsMeta.filter(r => r.channel === 'form' && relevant(r)).map(rowOut),
    whatsapp: atsMeta.filter(r => r.channel === 'whatsapp' && relevant(r)).map(rowOut),
    website: inRange.filter(r => WEBSITE_REFERENCES.includes(r.rawReference.toLowerCase()) && relevant(r)).map(rowOut)
  };

  const relevantIds = new Set(records.filter(relevant).map(r => r.id));
  return {
    from, to,
    top: { metaLeads, whatsappLeads: waLeads, formLeads: fmLeads, organic: organic.length, total: metaLeads + organic.length },
    spend: {
      whatsapp: waSpend, whatsappCostPerLead: ratio(waSpend, waLeads), form: fmSpend, formCostPerLead: ratio(fmSpend, fmLeads),
      impressions: sum(both, r => r.impressions), reach: sum(both, r => r.reach), clicks: sum(both, r => r.clicks),
      healthcare: sum(meta.filter(r => r.side === 'Healthcare'), r => r.spend)
    },
    roles, cost, rows,
    sales: salesEvents ? salesRows(salesEvents, relevantIds) : null,
    atsMetaLeads: atsMeta.length
  };
}
