// Run with: node --test vps-db/sync
const test = require('node:test');
const assert = require('node:assert/strict');
const { dueDocs } = require('./engine');

const now = Date.parse('2026-10-22T10:00:00Z');
const minsAgo = (m) => new Date(now - m * 60000).toISOString();
const docs = ['A', 'B', 'C', 'D', 'E', 'F'].map(doc => ({ doc, tabs: [{ table: doc.toLowerCase() }] }));
const synced = (checked, mt = 'T1') => ({ synced_at: minsAgo(60), checked_at: minsAgo(checked), modified_time: mt });
const names = (r) => r.map(d => d.doc).join('');

test('only spreadsheets Drive says changed, or with database changes, are read', () => {
  const tabs = Object.fromEntries(docs.map(d => [d.tabs[0].table, synced(1)]));
  const r = dueDocs({ docs, modified: ['T1', 'T2', 'T1', 'T1', 'T1', 'T1'], tabs, dirty: { d: minsAgo(0) }, now });
  assert.equal(names(r), 'BD');
});

test('without Drive, the spreadsheets checked longest ago are read, a few per run', () => {
  const tabs = { a: synced(1), b: synced(5), c: synced(3), d: synced(9), e: synced(0.5), f: synced(2) };
  const r = dueDocs({ docs, modified: docs.map(() => null), tabs, dirty: {}, now, maxDocs: 3 });
  assert.equal(names(r), 'DBC');
});

test('a spreadsheet nobody touched is still re-checked every 30 minutes', () => {
  const tabs = Object.fromEntries(docs.map(d => [d.tabs[0].table, synced(d.doc === 'E' ? 31 : 1)]));
  assert.equal(names(dueDocs({ docs, modified: docs.map(() => 'T1'), tabs, dirty: {}, now })), 'E');
});

test('changed and never-synced spreadsheets first, the longest waiting among them first', () => {
  const tabs = { a: synced(1), b: {}, c: synced(40), d: synced(1) };
  const r = dueDocs({ docs, modified: ['T1', 'T1', 'T1', 'T9', 'T1', 'T1'], tabs, dirty: {}, now });
  assert.equal(names(r), 'BEFD');
});

test('a dropped non-text column (e.g. a timestamp) is archived without comparing it to text', () => {
  const { planTab } = require('./engine');
  const p = planTab({ job: { table: 'ats_errors', tab: 'Error', longHeaderNames: {} },
    sheet: { sheetId: 1, columnCount: 3, values: [['Timestamp', 'Error_Message', '_orbit_id'], ['t', 'm', 'a']] },
    state: { exists: true, pk: 'id', columns: ['Timestamp', 'Error_Message', 'created_at'], has_oid: true, synced: true, rows: [], base: {} },
    newOid: () => 'x' });
  assert.ok(p.sql.some(s => s.includes('coalesce("created_at"::text')), 'archive casts to text');
});

test('keyTable "" turns duplicate merging off: a repeated phone becomes its own row, no sheet row is removed', () => {
  const { planTab } = require('./engine');
  const sheet = { sheetId: 1, columnCount: 4, values: [['Phone', 'Name', '_orbit_id'], ['61400000001', 'A', 'a'], ['61400000001', 'A again']] };
  const state = { exists: true, pk: 'id', columns: ['Phone', 'Name'], has_oid: true, synced: true,
    rows: [{ _orbit_id: 'a', Phone: '61400000001', Name: 'A' }], base: { a: { Phone: '61400000001', Name: 'A' } } };
  const merged = planTab({ job: { table: 'leads', tab: 'Leads' }, sheet, state, newOid: () => 'n' });
  assert.equal(merged.changes.merged_duplicates, 1);
  const kept = planTab({ job: { table: 'leads', tab: 'Leads', keyTable: '' }, sheet, state, newOid: () => 'n' });
  assert.deepEqual([kept.changes.merged_duplicates, kept.changes.sheet_rows_removed, kept.changes.db_inserted], [0, 0, 1]);
});

test('a UTC time found in a sheet becomes the same moment in IST, in the sheet and the database', () => {
  const { extractTabs, planTab } = require('./engine');
  const cell = (v) => ({ formattedValue: v });
  const row = (...v) => ({ values: v.map(cell) });
  const sheet = extractTabs({ sheets: [{ properties: { title: 'T', sheetId: 1, gridProperties: { rowCount: 5, columnCount: 3 } },
    data: [{ rowData: [row('Phone', 'Last_Updated', '_orbit_id'), row('61400000001', '2026-10-23T05:30:00.123Z', 'a'), row('61400000002', '23/10/2026', 'b'), row('61400000003', '2026-10-23T11:00:00.000+05:30', 'c')] }] }] }).T;
  assert.deepEqual(sheet.istFixes, [{ row: 2, col: 1, value: '2026-10-23T11:00:00.123+05:30' }]);
  const state = { exists: true, pk: 'id', columns: ['Phone', 'Last_Updated'], has_oid: true, synced: true, base: {},
    rows: [{ _orbit_id: 'a', Phone: '61400000001', Last_Updated: '2026-10-23T05:30:00.123Z' }, { _orbit_id: 'b', Phone: '61400000002', Last_Updated: '23/10/2026' }, { _orbit_id: 'c', Phone: '61400000003', Last_Updated: '2026-10-23T11:00:00.000+05:30' }] };
  state.base = Object.fromEntries(state.rows.map(r => [r._orbit_id, { Phone: r.Phone, Last_Updated: r.Last_Updated }]));
  const p = planTab({ job: { table: 't', tab: 'T', keyTable: '' }, sheet, state, newOid: () => 'n' });
  assert.equal(p.data.upd.length, 1);
  assert.equal(p.data.upd[0].s.Last_Updated, '2026-10-23T11:00:00.123+05:30');
  assert.ok(JSON.stringify(p.requests).includes('2026-10-23T11:00:00.123+05:30'), 'written back to the sheet');
});
