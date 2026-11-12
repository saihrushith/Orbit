// The ATS is shown in two dashboards that share the same ATS table, logins and features:
//   marketing: rows whose Reference contains "marketing", "scania" or "toyota", or is Orbit AU Website (Marketing Leads, Marketing Organic Leads, Scania Leads, Toyota Leads ...)
//   migration: every other row, including rows with no Reference
// This is a view split on this screen; the data itself stays in one table.

export const ATS_SCOPES = {
  migration: { label: 'Migration', reference: '' },
  marketing: { label: 'Marketing', reference: 'Marketing Leads' }
};

const REFERENCE_COLUMN = 'References';
const referenceOf = (row) => String(row?.[REFERENCE_COLUMN] ?? '').trim();

export const scopeOfReference = (reference) => (/marketing|scania|toyota|^orbit au website$/i.test(String(reference ?? '').trim()) ? 'marketing' : 'migration');
export const scopeOfRow = (row) => scopeOfReference(referenceOf(row));

// Rows of one dashboard. No scope means every row (the WhatsApp dashboard and the lead matching need all of them).
export const scopeRows = (rows, scope) => (scope ? (rows || []).filter(r => scopeOfRow(r) === scope) : rows);

// Rows being added in a dashboard: a blank Reference is filled with that dashboard's default (Marketing Leads for marketing,
// blank stays blank for migration); a Reference that belongs to the other dashboard is refused, because the row would vanish
// from this screen. Returns { rows } or { problem }.
export function prepareScopedRows(rows, scope) {
  if (!scope) return { rows };
  const fallback = ATS_SCOPES[scope].reference;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const reference = String(rows[i][REFERENCE_COLUMN] ?? '').trim();
    if (!reference) {
      out.push(fallback ? { ...rows[i], [REFERENCE_COLUMN]: fallback } : rows[i]);
    } else if (scopeOfReference(reference) !== scope) {
      const other = ATS_SCOPES[scopeOfReference(reference)].label;
      return { problem: `Row ${i + 1} has the Reference "${reference}", which belongs to the ${other} dashboard. ${scope === 'marketing' ? 'A Marketing row needs a Reference such as Marketing Leads, Scania Leads, Toyota Leads or Orbit AU Website.' : 'Use a Migration Reference, or add this row in the Marketing dashboard.'}` };
    } else out.push(rows[i]);
  }
  return { rows: out };
}

// Meta ad "sides" (atsInsights.sideOfCampaign): the healthcare recruitment ads and boosted posts belong to Marketing, the visa ads to Migration.
export const SCOPE_SIDES = { marketing: ['Healthcare', 'Technicians', 'Boost / other'], migration: ['Migration'] };

// Call events and sales events carry phones / row ids, not References: keep only those that belong to the dashboard.
// A phone that is in no ATS row counts as migration (everything that is not marketing).
// marketingPhones(allAtsRows) is the set of 9-digit phones of marketing rows; phoneAllowed says whether a phone belongs to the scope.
const last9 = (v) => String(v ?? '').replace(/\D/g, '').slice(-9);
export const marketingPhones = (rows) => new Set((rows || []).filter(r => scopeOfRow(r) === 'marketing').map(r => last9(r.PhoneNumber)).filter(Boolean));
export const phoneAllowed = (phone9, scope, marketing) => (!scope ? true : scope === 'marketing' ? marketing.has(phone9) : !marketing.has(phone9));
