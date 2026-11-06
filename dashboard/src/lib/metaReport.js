import { metaAtsInRange, recruitmentRoleOfPosition, toAtsRecords, toMetaRecords } from './atsInsights.js';

// The Marketing performance report for one date range (IST days, both ends included). Pure: give it the loaded data, get the numbers.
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
export const SALES_PERSON = 'Vivek';   // the only person working these leads

// The columns of the ATS sheet, in sheet order, without the hidden id.
const sheetColumns = (columns, ats) => (columns && columns.length ? columns : Object.keys(ats[0] || {})).filter(c => c !== 'id');
const sheetRow = (columns) => (r) => columns.map(c => (r.raw[c] === null || r.raw[c] === undefined ? '' : r.raw[c]));

export function buildMetaReport({ insights, ats, adContacts, from, to, columns = null }) {
  const header = sheetColumns(columns, ats);
  const rowOut = sheetRow(header);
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

  // Sales: the relevant leads added in the period, and how many of them have a latest comment (that is "worked").
  const added = inRange.filter(relevant);
  const sales = { person: SALES_PERSON, added: added.length, worked: added.filter(r => r.latestComment !== '').length };
  return {
    from, to,
    top: { metaLeads, whatsappLeads: waLeads, formLeads: fmLeads, organic: organic.length, total: metaLeads + organic.length },
    spend: {
      whatsapp: waSpend, whatsappCostPerLead: ratio(waSpend, waLeads), form: fmSpend, formCostPerLead: ratio(fmSpend, fmLeads),
      impressions: sum(both, r => r.impressions), reach: sum(both, r => r.reach), clicks: sum(both, r => r.clicks),
      healthcare: sum(meta.filter(r => r.side === 'Healthcare'), r => r.spend)
    },
    roles, cost, rows, rowHeader: header, sales,
    atsMetaLeads: atsMeta.length
  };
}
