// Meta leads as the lead sheets (tables in Orbit DB) record them: one row per Meta form submission and per WhatsApp ad contact, plus the people who
// opened a chat with the ad's ready-made message but were saved without a campaign. A person who arrives twice is two rows (a duplicate).
//   rows = ATS leads from Meta + duplicates       <- the check: when it holds, the Meta numbers can be trusted.

// Feeds read from the database: which table, which columns (campaignColumn) or fixed campaign, and what kind of lead a row is.
export const SHEET_FEEDS = [
  { table: 'raw_data', phone: 'Phone', campaignColumn: 'Campaign', day: 'First_Contact', kind: 'whatsapp', needsCampaign: true },
  { table: 'meta_leads', phone: 'phone_number', campaignColumn: 'campaign_name', day: 'created_time', organic: 'is_organic', kind: 'form' },
  { table: 'rn_eoi', phone: 'phone_number', day: 'created_time', organic: 'is_organic', kind: 'form', campaign: 'RN - EOI - Forms' },
  { table: 'skilled_migration', phone: 'phone_number', day: 'created_time', organic: 'is_organic', kind: 'form', campaign: 'Skilled Migration Visa – Australia' },
  { table: 'visa_417_form', phone: 'phone_number', day: 'created_time', organic: 'is_organic', kind: 'form', campaign: 'Working Holiday Visa (417)' },
  { table: 'working_holiday_417', phone: 'phone_number', day: 'created_time', organic: 'is_organic', kind: 'form', campaign: 'Working Holiday Visa (417)' }
];

// People who opened with the ad message and are in no feed above (any day) count once, as a WhatsApp lead.
export function templateOnlyLeads(templates, feedRows) {
  const inFeeds = new Set(feedRows.map(r => r.phone9));
  return Object.entries(templates || {}).filter(([p, day]) => !inFeeds.has(p) && typeof day === 'string')
    .map(([phone9, day]) => ({ phone9, day, kind: 'whatsapp', campaign: '', table: 'ad message' }));
}

export const inDays = (rows, from, to) => rows.filter(r => r.day >= from && r.day <= to);

// Keep the rows whose person is in the ATS records given (the ATS filters), matched on the last 9 digits.
export const rowsOfPhones = (rows, records) => {
  const phones = new Set(records.map(r => r.phone9).filter(Boolean));
  return rows.filter(r => phones.has(r.phone9));
};

// The check. `rows` are the Meta lead rows of the period, `atsMeta` the ATS leads from Meta of the same period.
export function checkMetaLeads(rows, atsMeta) {
  const phones = new Set(rows.map(r => r.phone9));
  const atsPhones = new Set(atsMeta.map(r => r.phone9).filter(Boolean));
  const duplicates = rows.length - phones.size;
  const missingFromAts = [...phones].filter(p => !atsPhones.has(p));      // in a lead sheet, not counted in the ATS
  const notInSheets = [...atsPhones].filter(p => !phones.has(p));         // counted in the ATS, in no lead sheet
  return {
    ok: rows.length === atsMeta.length + duplicates && !missingFromAts.length && !notInSheets.length,
    rows: rows.length, ats: atsMeta.length, duplicates, missingFromAts, notInSheets
  };
}
