import { CHANNEL_HEAD, channelCells, groupChannels } from './websiteChannels.js';
import { healthcareRoleOfPosition, metaAtsInRange, recruitmentRoleOfPosition, toAtsRecords, toMetaRecords } from './atsInsights.js';

// The Marketing performance and Migration performance reports for one date range (IST days, both ends included).
// Pure: give it the loaded data, get the numbers plus a `layout` (tiles, tables, lead lists) that the page and the Excel file both draw.
// In a layout a table cell is a string, a number, or { money: n } for rupees; null shows as a dash.
export const WHATSAPP_CAMPAIGNS = ['AHC - AD Sets', 'AHPRA Registered Radiographer'];
export const FORM_CAMPAIGNS = ['Candidates AL'];
export const REPORT_ROLES = ['OT', 'Radiographer', 'Sonographer', 'Speech Pathologist', 'Podiatrist'];
export const OTHER_ROLE = 'Other healthcare ads';
export const ORGANIC_REFERENCE = 'Marketing Organic Leads';   // fed by the Marketing Organic Leads sheet (tab Orbit AU Organic Leads) through Leads -> ATS
const MARKETING_WEBSITE_REFERENCE = 'orbit au website';   // Website Leads belongs to the Migration report
// The Marketing website numbers are the leads of two References: the website forms (Orbit AU Website) and the Marketing Organic Leads sheet.
// They are counted together everywhere (tile, Total Leads, by role, the lead list, Excel), next to the Meta numbers.
const MARKETING_WEBSITE_REFERENCES = [ORGANIC_REFERENCE.toLowerCase(), MARKETING_WEBSITE_REFERENCE];
export const isMarketingWebsiteReference = (reference) => MARKETING_WEBSITE_REFERENCES.includes(String(reference || '').trim().toLowerCase());
export const SALES_PERSON = 'Vivek';   // the only person working the healthcare leads

// Migration: Meta's form ads are RN EOI, 417 Visa and Skilled Migration; every other migration ad is a WhatsApp chat ad.
export const MIGRATION_FORM_CAMPAIGNS = ['RN - EOI - Forms', 'Working Holiday Visa (417)', 'Skilled Migration Visa – Australia'];
export const MIGRATION_WEBSITE_REFERENCE = 'website leads';
export const isSocialSellingReference = (reference) => /^social[\s_-]*selling$/i.test(String(reference || '').trim());   // Deeksha's social selling leads (Reference Social Selling)

const sum = (list, f) => list.reduce((t, r) => t + f(r), 0);
const ratio = (a, b) => (b > 0 ? a / b : null);
const money = (v) => ({ money: v });
const roleOfPosition = (position) => recruitmentRoleOfPosition(position);

// The columns of the ATS sheet, in sheet order, without the hidden id.
const sheetColumns = (columns, ats) => (columns && columns.length ? columns : Object.keys(ats[0] || {})).filter(c => c !== 'id');
const sheetRow = (columns) => (r) => columns.map(c => (r.raw[c] === null || r.raw[c] === undefined ? '' : r.raw[c]));

const totalsOfCols = (rows, from) => rows[0] ? rows[0].slice(from).map((_, i) => rows.reduce((t, r) => t + (Number(r[i + from]) || 0), 0)) : [];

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
  const organic = inRange.filter(r => isMarketingWebsiteReference(r.rawReference));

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
    organic: organic.filter(r => (healthcareRoleOfPosition(r.position) || OTHER_ROLE) === role).length   // a looser reading: website and organic Positions are typed by hand
  }));
  // The role table shows the Meta numbers and the website & organic numbers side by side; "Other" holds every position that is not one of the five.
  const roleRows = roles.map(r => [r.role === OTHER_ROLE ? 'Other positions' : r.role, r.metaLeads, r.atsLeads, r.organic]);
  const qualifiedAts = (channel) => atsMeta.filter(r => r.channel === channel && relevant(r)).length;
  const cost = [
    { side: 'Form', spend: fmSpend, ats: qualifiedAts('form') },
    { side: 'Whatsapp', spend: waSpend, ats: qualifiedAts('whatsapp') }
  ].map(x => ({ ...x, costPerAts: ratio(x.spend, x.ats) }));

  const rows = {
    form: atsMeta.filter(r => r.channel === 'form' && relevant(r)).map(rowOut),
    whatsapp: atsMeta.filter(r => r.channel === 'whatsapp' && relevant(r)).map(rowOut),
    // Website enquiries come in with any position (mostly blank or non-healthcare), so every website and organic lead of the period is listed.
    website: organic.map(rowOut)
  };

  // Sales: the relevant leads added in the period, and how many of them have a latest comment (that is "worked").
  const added = inRange.filter(relevant);
  const sales = { person: SALES_PERSON, added: added.length, worked: added.filter(r => r.latestComment !== '').length };
  const top = { metaLeads, whatsappLeads: waLeads, formLeads: fmLeads, organic: organic.length, total: metaLeads + organic.length };
  const spend = {
    whatsapp: waSpend, whatsappCostPerLead: ratio(waSpend, waLeads), form: fmSpend, formCostPerLead: ratio(fmSpend, fmLeads),
    impressions: sum(both, r => r.impressions), reach: sum(both, r => r.reach), clicks: sum(both, r => r.clicks),
    healthcare: sum(meta.filter(r => r.side === 'Healthcare'), r => r.spend)
  };

  const layout = {
    title: 'Orbit AU | Marketing Performance',
    fileName: `Orbit_Marketing_Performance_${from}_to_${to}.xlsx`,
    tiles: [
      { label: 'Meta Leads', value: top.metaLeads, sub: `Whatsapp ${top.whatsappLeads} · Form ${top.formLeads}`, color: 'blue' },
      { label: 'Website & Organic Leads', value: top.organic, sub: 'References: Orbit AU Website + Marketing Organic Leads', color: 'green' },
      { label: 'Total Leads', value: top.total, sub: 'Meta Leads + Website & Organic Leads', color: 'orange' }
    ],
    blocks: [
      { title: 'Ad spend (₹)', head: ['Metric', 'Current period'], rows: [
        ['Whatsapp Leads (AHC AD SETS, AHPRA Registered Radiographer)', money(spend.whatsapp)], ['Cost per lead (₹)', money(spend.whatsappCostPerLead)],
        ['Form Leads (Candidate AL)', money(spend.form)], ['Cost per lead (₹)', money(spend.formCostPerLead)],
        ['Impressions', spend.impressions], ['Reach (sum of ads)', spend.reach], ['Clicks', spend.clicks], ['Healthcare ad spend (₹)', money(spend.healthcare)]] },
      { title: 'Leads Performance by Role', head: ['Role', 'Leads (Meta)', 'ATS leads from Meta', 'Website & organic leads'], rows: roleRows,
        total: ['Total', ...totalsOfCols(roleRows, 1)],
        note: 'Website & organic leads are the ATS rows with the Reference Orbit AU Website or Marketing Organic Leads. Their positions are often not one of the five roles, so they fall under Other positions.' },
      { title: 'Cost per ATS lead', head: ['Side', 'Ad spend (₹)', 'ATS leads', 'Cost per ATS lead (₹)'], rows: cost.map(c => [c.side, money(c.spend), c.ats, money(c.costPerAts)]) },
      { title: 'Sales Analytics', head: ['Person', 'Total Leads added', 'Leads worked'], rows: [[sales.person, sales.added, sales.worked]],
        note: 'Leads added in the period in these positions. A lead is worked when its Latest Comments is filled in.' }
    ],
    lists: [
      { title: 'Form leads', note: 'Leads that came from a Meta form.', rows: rows.form },
      { title: 'Whatsapp leads', note: 'Leads that came from a WhatsApp ad.', rows: rows.whatsapp },
      { title: 'Website leads', note: 'Leads from the website forms and the organic sheet (References Orbit AU Website and Marketing Organic Leads), every position.', rows: rows.website }
    ],
    listNote: 'The ATS rows behind the numbers, exactly as in the ATS sheet. Form and WhatsApp leads are only for the positions OT, Radiographer, Sonographer, Speech Pathologist and Podiatrist; website and organic leads show every position.',
    notes: [
      'Meta leads are the numbers Meta Ads Manager reports for the named healthcare campaigns: chats for AHC AD SETS and AHPRA Registered Radiographer, form leads for Candidates AL.',
      'ATS leads from Meta are leads in the ATS that came from those campaigns (Meta form, WhatsApp ad contact, or a chat opened with the ad message), counted on the day they came from Meta.',
      'Only the positions OT, Radiographer, Sonographer, Speech Pathologist and Podiatrist are relevant in the cost table, the sales table and the lead lists.',
      'Website & organic leads are ATS rows with the Reference "Orbit AU Website" or "Marketing Organic Leads", counted together and added to the Total Leads. All days are India time (IST).'
    ]
  };
  return { from, to, top, spend, roles, cost, rows, rowHeader: header, sales, atsMetaLeads: atsMeta.length, layout };
}

// `traffic` = the Google Analytics channels of the period ({ channels }) or null; `trafficError` says why it is missing.
export function buildMigrationReport({ insights, ats, adContacts, from, to, columns = null, traffic = null, trafficError = '' }) {
  const header = sheetColumns(columns, ats);
  const rowOut = sheetRow(header);
  const meta = toMetaRecords(insights).filter(r => r.date >= from && r.date <= to && r.side === 'Migration');
  const isForm = (r) => MIGRATION_FORM_CAMPAIGNS.includes(r.campaign);
  const fm = meta.filter(isForm);
  const wa = meta.filter(r => !isForm(r));
  const waLeads = sum(wa, r => r.chats);          // every other migration ad is a chat ad
  const fmLeads = sum(fm, r => r.formLeads);
  const waSpend = sum(wa, r => r.spend);
  const fmSpend = sum(fm, r => r.spend);
  const records = toAtsRecords(ats, adContacts);
  const migration = (r) => r.reference === 'Migration Leads';
  const inRange = records.filter(r => r.date && r.date >= from && r.date <= to);
  const atsMeta = metaAtsInRange(records, { from, to }).filter(r => r.fromMeta && migration(r));
  const organic = inRange.filter(r => r.rawReference.toLowerCase() === MIGRATION_WEBSITE_REFERENCE);
  const social = inRange.filter(r => isSocialSellingReference(r.rawReference));
  const migrationInRange = inRange.filter(migration);
  const metaLeads = waLeads + fmLeads;
  const top = { metaLeads, whatsappLeads: waLeads, formLeads: fmLeads, organic: organic.length, social: social.length, total: metaLeads + organic.length + social.length };

  // Positions that came in during the dates only, biggest first.
  const positions = new Map();
  const slot = (p) => { const k = p || '(blank)'; if (!positions.has(k)) positions.set(k, { position: k, meta: 0, organic: 0, social: 0, all: 0 }); return positions.get(k); };
  for (const r of migrationInRange) slot(r.position).all += 1;
  for (const r of atsMeta) slot(r.position).meta += 1;
  for (const r of organic) slot(r.position).organic += 1;
  for (const r of social) slot(r.position).social += 1;
  const positionRows = [...positions.values()].sort((a, b) => b.all + b.organic + b.social - (a.all + a.organic + a.social) || a.position.localeCompare(b.position)).map(p => [p.position, p.meta, p.organic, p.social, p.all]);

  const channelAts = (channel) => atsMeta.filter(r => r.channel === channel).length;
  const cost = [
    { side: 'Form', spend: fmSpend, ats: channelAts('form') },
    { side: 'Whatsapp', spend: waSpend, ats: channelAts('whatsapp') }
  ].map(x => ({ ...x, costPerAts: ratio(x.spend, x.ats) }));

  const empty = migrationInRange.filter(r => r.latestComment === '').length;
  const comments = { added: migrationInRange.length, empty, called: migrationInRange.length - empty };
  const socialEmpty = social.filter(r => r.latestComment === '').length;
  const socialComments = { added: social.length, empty: socialEmpty, called: social.length - socialEmpty };
  const rows = {
    form: atsMeta.filter(r => r.channel === 'form').map(rowOut),
    whatsapp: atsMeta.filter(r => r.channel === 'whatsapp').map(rowOut),
    website: organic.map(rowOut),
    social: social.map(rowOut)
  };
  const spend = {
    whatsapp: waSpend, whatsappCostPerLead: ratio(waSpend, waLeads), form: fmSpend, formCostPerLead: ratio(fmSpend, fmLeads),
    impressions: sum(meta, r => r.impressions), reach: sum(meta, r => r.reach), clicks: sum(meta, r => r.clicks), migration: sum(meta, r => r.spend)
  };

  const channels = groupChannels(traffic?.channels, traffic?.totals);
  const layout = {
    title: 'Orbit AU | Migration Performance',
    fileName: `Orbit_Migration_Performance_${from}_to_${to}.xlsx`,
    tiles: [
      { label: 'Meta Leads', value: top.metaLeads, sub: `Whatsapp ${top.whatsappLeads} · Form ${top.formLeads}`, color: 'blue' },
      { label: 'Organic Website Leads', value: top.organic, sub: 'Reference: Website Leads', color: 'green' },
      { label: 'Social Selling Leads', value: top.social, sub: 'Reference: Social Selling', color: 'slate' },
      { label: 'Total Leads', value: top.total, sub: 'Meta Leads + Website Leads + Social Selling Leads', color: 'orange' }
    ],
    blocks: [
      { title: 'Ad spend (₹)', head: ['Metric', 'Current period'], rows: [
        ['Whatsapp ads (migration chat ads)', money(spend.whatsapp)], ['Cost per lead (₹)', money(spend.whatsappCostPerLead)],
        ['Form ads (RN EOI, 417 Visa, Skilled Migration)', money(spend.form)], ['Cost per lead (₹)', money(spend.formCostPerLead)],
        ['Impressions', spend.impressions], ['Reach (sum of ads)', spend.reach], ['Clicks', spend.clicks], ['Migration ad spend (₹)', money(spend.migration)]] },
      { title: 'Leads Performance by Position (positions that came in during these dates)', head: ['Position', 'ATS leads from Meta', 'Website leads (organic)', 'Social selling leads', 'All Migration leads'],
        rows: positionRows, total: ['Total', ...totalsOfCols(positionRows, 1)] },
      { title: 'Cost per ATS lead', head: ['Side', 'Ad spend (₹)', 'ATS leads', 'Cost per ATS lead (₹)'], rows: cost.map(c => [c.side, money(c.spend), c.ats, money(c.costPerAts)]) },
      { title: 'Latest comments', head: ['Measure', 'Leads'], rows: [['Migration leads added in this period', comments.added], ['Latest comment empty', comments.empty], ['Called (latest comment added)', comments.called],
        ['Social selling leads added in this period', socialComments.added], ['Social selling: latest comment empty', socialComments.empty], ['Social selling: called (latest comment added)', socialComments.called]],
        note: 'Migration Leads rows (and, in the last three lines, Social Selling rows) with an ATS Date in the period. Called means the Latest Comments is filled in.' },
      ...(traffic?.channels ? [{ title: 'Website traffic by channel (Google Analytics)', head: CHANNEL_HEAD, rows: channels.rows.map(channelCells), total: channelCells(channels.total),
        note: 'Session primary channel group. Cross-network, Referral and Unassigned are shown together as one row.' }] : [])
    ],
    lists: [
      { title: 'Form leads', note: 'Leads that came from a Meta form (RN EOI, 417 Visa, Skilled Migration).', rows: rows.form },
      { title: 'Whatsapp leads', note: 'Leads that came from a WhatsApp ad.', rows: rows.whatsapp },
      { title: 'Website leads', note: 'Organic website leads: Reference Website Leads.', rows: rows.website },
      { title: 'Social selling leads', note: 'Social selling leads: Reference Social Selling.', rows: rows.social }
    ],
    listNote: 'The ATS rows behind the numbers, exactly as in the ATS sheet.',
    notes: [
      'Meta leads are the numbers Meta Ads Manager reports for the migration campaigns: form leads for RN EOI, 417 Visa and Skilled Migration; chats for every other migration ad.',
      'ATS leads from Meta are Migration Leads rows that came from those campaigns (Meta form, WhatsApp ad contact, or a chat opened with the ad message), counted on the day they came from Meta.',
      'Organic website leads are ATS rows with the Reference "Website Leads". Social selling leads are ATS rows with the Reference "Social Selling". All days are India time (IST).',
      ...(traffic?.channels ? ['Website traffic comes from Google Analytics (GA4), Traffic acquisition by Session primary channel group.'] : []),
      ...(trafficError ? [`Website traffic is not in this report: ${trafficError}`] : [])
    ]
  };
  return { from, to, top, spend, cost, rows, rowHeader: header, comments, socialComments, atsMetaLeads: atsMeta.length, channels, layout };
}
