// Generates ats-api-workflow.json: the private n8n webhook behind the dashboard's Sheets screen.
// The dashboard server (api/ats.js) calls it with the X-Orbit-Key secret, the signed-in user and the sheet
// (table) to work on. Every mirrored sheet is available except the Reports tabs, which stay private.
// Sheets kept in two-way sync (their table has the hidden _orbit_id column, see build-sync-workflow.js) are
// edited in Postgres only; the sync workflow writes the change to the Google Sheet within about a minute.
// Rows added there are matched against existing records first (same phone + position, email...), so a
// paste never creates duplicates.
// The other sheets are still mirrored one way, so for them edits and new rows go to the Google Sheet first,
// then to Postgres: if Google rejects the write, nothing is saved. Before an edit, the sheet row is re-read
// to confirm it is still the same row and that the cell wasn't changed by someone else.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { jobs, SHEETS_CRED, PG_CRED } = require('./sheet-sources');
const { bundle } = require('./sync/bundle');

const HEADER_CRED = { httpHeaderAuth: { id: '', name: 'Orbit ATS key' } };

// What people see in the sheet list. Tabs with generic names get a clearer label.
const LABELS = {
  ats: 'ATS', crm_sync_state: 'CRM sync state', ats_errors: 'ATS errors', visa_189: '189 visa', visa_485: '485 visa',
  visitor_visa: 'Visitor Visa', working_holiday_visa: 'Working Holiday Visa', leads: 'WhatsApp Leads',
  radiographer: 'Radiographer', scania_technician: 'Scania Technician', toyota_technician: 'Toyota Technician',
  raw_data: 'Raw data', whatsapp_errors: 'WhatsApp errors', meta_leads: 'Meta leads', email_contacts: 'Email contacts',
  email_summary: 'Email summary', annie_leads: 'Annie leads', durgaprasad_leads: 'DurgaPrasad leads',
  working_holiday_417: 'Australia Visa 417', skilled_migration: 'Skilled Migration', visa_417_form: '417 Visa', organic_form_leads: 'Organic form leads',
  poss_copy: 'POSS-copy', au_university: 'AU University', nurses: 'Nurses', rn_eoi: 'RN EOI', family_visa: 'Family Visa',
  marketing_organic_leads: 'Marketing Organic Leads', whv_417_europe: 'WHV 417 Europe', whv_417_europe_v2: 'WHV 417 Europe v2',
  au_candidates_form: 'AU Candidates form', email_contacts_all: 'Email contact pool', email_contacts_completed: 'Email contacts completed',
};
const PRIVATE = (table) => table.startsWith('report_');

// table -> where its Google Sheet tab is, and how renamed (over-long) headers map back to the sheet.
const SHEET_MAP = Object.fromEntries(jobs.filter(j => !PRIVATE(j.table)).map(j => [j.table, {
  doc: j.doc,
  tab: j.tab,
  ...(j.keyTable === '' ? { keyTable: '' } : {}),
  label: LABELS[j.table] || j.tab,
  headerFor: Object.fromEntries(Object.entries(j.longHeaderNames).map(([header, col]) => [col, header])),
}]));
const missingLabels = Object.keys(SHEET_MAP).filter(t => !LABELS[t]);
if (missingLabels.length) throw new Error('Add a label for: ' + missingLabels.join(', '));
// These lists are backed only by Postgres (data-api/email-lists.sql).
for (const [table, label] of Object.entries({
  email_universities: 'Universities', sl_it_companies: 'IT companies', sl_construction: 'Construction', sl_hospitality: 'Hospitality'
})) SHEET_MAP[table] = { label, keyTable: '', headerFor: {}, databaseOnly: true };
const ORDER = ['ats', ...Object.keys(SHEET_MAP).filter(t => t !== 'ats')];

// Shared by every Code node: the sheet this request is about, safe SQL literals (base64, so no quoting or "$"
// issues) and sheet ranges.
const HELPERS = String.raw`const req = $('Check request').first().json;
const TABLE = req.table;
const SHEET = req.sheet;
const TAB = SHEET.tab;
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/' + SHEET.doc;
const b64 = (v) => "convert_from(decode('" + Buffer.from(String(v), 'utf8').toString('base64') + "', 'base64'), 'UTF8')";
const textOrNull = (v) => (v === null || v === undefined || v === '' ? 'NULL' : b64(v));
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const T = 'public.' + q(TABLE);
const T_LIT = "'" + TABLE + "'";
// The table's columns, primary key first. The sync's hidden _orbit_id is left out everywhere on this screen.
const COLS_SQL = "(SELECT json_agg(column_name::text ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = " + T_LIT + " AND column_name <> '_orbit_id')";
const SYNCED_SQL = "EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = " + T_LIT + " AND column_name = '_orbit_id')";
const ROW_JSON = "to_jsonb(t) - '_orbit_id'";
const VERSION_SQL = "(SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t), '')) FROM " + T + ' t)';
const CHECKED_SQL = '(SELECT checked_at FROM public.sync_status WHERE table_name = ' + T_LIT + ')';
// The Google Sheet header expected above each database column (a few long headers are stored shorter).
const headerOf = (col) => SHEET.headerFor[col] || col;
const range = (r) => encodeURIComponent(TAB + '!' + r);
const letter = (i) => { let s = ''; let n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const conflict = (error) => [{ json: { ok: false, error } }];
// onlyIf: a SELECT; the log line is written only when it returns a row (used so a refused edit leaves no log line).
const logSql = (action, rowId, column, oldValue, newValue, onlyIf) => {
  const values = [T_LIT, b64(req.user.email), b64(req.user.name || ''), b64(action), Number(rowId), column === null ? 'NULL' : b64(column),
    textOrNull(oldValue), textOrNull(newValue)].join(', ');
  return 'INSERT INTO public.ats_edit_log (table_name, user_email, user_name, action, row_id, column_name, old_value, new_value) ' +
    (onlyIf ? 'SELECT ' + values + ' WHERE EXISTS (' + onlyIf + ')' : 'VALUES (' + values + ')');
};
`;

// The one place that knows every sheet: later steps get the open sheet's details from here (req.sheet).
const checkRequestCode = String.raw`const SHEET_MAP = ${JSON.stringify(SHEET_MAP)};
const ORDER = ${JSON.stringify(ORDER)};
const body = $json.body || {};
const user = body.user || {};
if (!user.id || !user.email) throw new Error('Missing user');
if (!['tables', 'load', 'version', 'update', 'append', 'delete', 'saveView'].includes(body.action)) throw new Error('Unknown action');
const table = body.table || 'ats';
if (!Object.hasOwn(SHEET_MAP, table)) throw new Error('Unknown sheet');
return [{ json: { action: body.action, table, sheet: SHEET_MAP[table], user, body,
  sheets: ORDER.map(t => ({ table: t, label: SHEET_MAP[t].label, databaseOnly: SHEET_MAP[t].databaseOnly })) } }];`;

const setupSql = 'DO ' + "'" + [
  'BEGIN',
  'CREATE TABLE IF NOT EXISTS public.ats_user_views (user_id text PRIMARY KEY, user_email text, view jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());',
  'CREATE TABLE IF NOT EXISTS public.ats_edit_log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), user_email text, user_name text, action text NOT NULL, row_id bigint, column_name text, old_value text, new_value text);',
  'ALTER TABLE public.ats_edit_log ADD COLUMN IF NOT EXISTS table_name text;',
  // Written by the mirror workflow each time it checks a tab against its Google Sheet.
  'CREATE TABLE IF NOT EXISTS public.sync_status (table_name text PRIMARY KEY, checked_at timestamptz NOT NULL, sheet_rows int);',
  'END',
].join(' ') + "'";

// The sheet list: every non-private sheet with its row count and when the mirror last checked it.
const tablesSqlCode = String.raw`const sheets = $('Check request').first().json.sheets;
const parts = sheets.map((s, i) => "SELECT " + i + " AS pos, '" + s.table + "' AS table_name, " + (s.databaseOnly ? "NULL::int" : '(SELECT count(*) FROM public."' + s.table + '")::int') + " AS row_count, " +
  "(SELECT checked_at FROM public.sync_status WHERE table_name = '" + s.table + "') AS sheet_checked_at");
return [{ json: { labels: Object.fromEntries(sheets.map(s => [s.table, s.label])), sql:
  "SELECT coalesce(json_agg(x ORDER BY x.pos), '[]'::json) AS tables, now() AS server_time FROM (" + parts.join(' UNION ALL ') + ') x'
} }];`;

// Per-person views are kept per sheet under view.tables.<table>. Older ATS-only views (saved before this)
// sit at the top level and are read as the ATS view.
const VIEW_SQL = String.raw`"(SELECT coalesce(view->'tables'->" + T_LIT + ", CASE WHEN " + T_LIT + " = 'ats' AND view ? 'filters' THEN view END) FROM public.ats_user_views WHERE user_id = " + b64(req.user.id) + ')'`;

const loadSqlCode = HELPERS + String.raw`return [{ json: { sql:
  'SELECT ' + COLS_SQL + ' AS columns, ' +
  "(SELECT coalesce(json_agg(" + ROW_JSON + " ORDER BY t), '[]'::json) FROM " + T + " t) AS rows, " +
  VERSION_SQL + ' AS version, ' + CHECKED_SQL + ' AS sheet_checked_at, now() AS server_time, ' +
  ${VIEW_SQL} + ' AS view'
} }];`;

const versionSqlCode = HELPERS + String.raw`return [{ json: { sql:
  'SELECT ' + VERSION_SQL + ' AS version, ' + CHECKED_SQL + ' AS sheet_checked_at, now() AS server_time'
} }];`;

const updateReadSqlCode = HELPERS + String.raw`const id = Number(req.body.id);
return [{ json: { sql:
  'SELECT ' + COLS_SQL + ' AS columns, ' + SYNCED_SQL + ' AS synced, (SELECT ' + ROW_JSON + ' FROM ' + T + ' t WHERE to_jsonb(t) -> (' +
  COLS_SQL + " ->> 0) = to_jsonb(" + id + '::bigint)) AS row'
} }];`;

const BRANCH_GUARD = String.raw`
const scope = TABLE === 'ats' ? req.user.atsScope : null;
const pattern = 'marketing|scania|toyota|^orbit au website$';
const inScope = (reference) => (new RegExp(pattern, 'i').test(String(reference ?? '').trim()) ? 'marketing' : 'migration') === scope;
const scopeSql = (alias) => !scope ? '' : ' AND (regexp_replace(coalesce(' + alias + ".\"References\", ''), '^[[:space:]]+|[[:space:]]+$', '', 'g') "  +
  (scope === 'marketing' ? '~*' : '!~*') + " '" + pattern + "')";
`;

const updatePlanCode = HELPERS + BRANCH_GUARD + String.raw`const { columns, row } = $json;
const id = Number(req.body.id);
const sheetCols = columns.slice(1);
if (SHEET.databaseOnly && !$json.synced) return conflict('This contact list is still being set up.');
if (scope && (!$json.synced || !row || !inScope(row.References) || (req.body.column === 'References' && !inScope(req.body.value)))) {
  return conflict('This row cannot be edited in your ATS branch.');
}
if (!row) return conflict('This row is no longer in the sheet. The view has been refreshed.');
if (!sheetCols.includes(req.body.column)) return conflict('That column no longer exists in the sheet. The view has been refreshed.');
if ($json.synced) {
  // Two-way synced sheet: the database is the source; the sync workflow copies the change to the Google Sheet.
  const column = req.body.column;
  const value = String(req.body.value ?? '');
  const current = row[column] === null || row[column] === undefined ? '' : String(row[column]);
  if (current.trim() !== String(req.body.expected ?? '').trim()) {
    return conflict('Someone else changed this cell to "' + current + '". The view has been refreshed.');
  }
  // The cell is only written if it still holds the expected value, as one statement: two people saving the same cell
  // at the same moment can no longer both pass the check above and overwrite each other.
  const expected = String(req.body.expected ?? '').trim();
  const stillExpected = "btrim(coalesce(t." + q(column) + ", ''), E' \\t\\r\\n') = coalesce(" + textOrNull(expected) + ", '')";
  return [{ json: { ok: true, synced: true, sql:
    'WITH u AS (UPDATE ' + T + ' t SET ' + q(column) + ' = ' + textOrNull(value) + ' WHERE t.' + q(columns[0]) + ' = ' + id +
    ' AND ' + stillExpected + scopeSql('t') + ' RETURNING ' + ROW_JSON + ' AS row), l AS (' + logSql('edit', id, column, current, value, 'SELECT 1 FROM u') + ') ' +
    "SELECT (SELECT row FROM u) AS row, EXISTS (SELECT 1 FROM u) AS ok, " +
    "CASE WHEN EXISTS (SELECT 1 FROM u) THEN NULL ELSE 'Someone else changed this cell just now. The view has been refreshed.' END AS error"
  } }];
}
return [{ json: { ok: true, columns, row, url: SHEETS + '/values:batchGet?valueRenderOption=FORMATTED_VALUE&ranges=' + range('1:1') + '&ranges=' + range(id + ':' + id) } }];`;

// Columns that identify a row's person, used to confirm the sheet row still holds the same record.
const IDENTITY_COLUMNS = ['Full Name', 'PhoneNumber', 'Email', 'Name', 'Phone', 'full_name', 'phone_number', 'email', 'Full name ', 'Company Name', 'Date'];

const updateVerifyCode = HELPERS + String.raw`const IDENTITY_COLUMNS = ${JSON.stringify(IDENTITY_COLUMNS)};
const plan = $('Plan edit').first().json;
const { columns, row } = plan;
const pk = columns[0];
const sheetCols = columns.slice(1);
const id = Number(req.body.id);
const column = req.body.column;
const value = String(req.body.value ?? '');
const ranges = $json.valueRanges || [];
const header = (ranges[0] && ranges[0].values && ranges[0].values[0]) || [];
const sheetRow = (ranges[1] && ranges[1].values && ranges[1].values[0]) || [];
const at = (arr, i) => (arr[i] === undefined || arr[i] === null ? '' : String(arr[i]));
const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();

if (sheetCols.some((c, i) => at(header, i) !== headerOf(c))) {
  return conflict('The Google Sheet columns changed. The view will update shortly; please try again then.');
}
// Same record still on this sheet row? (rows can move if someone inserts or deletes rows in the sheet)
const identity = IDENTITY_COLUMNS.filter(c => c !== column && sheetCols.includes(c)).slice(0, 3);
if (identity.some(c => !same(at(sheetRow, sheetCols.indexOf(c)), row[c]))) {
  return conflict('This row moved in the Google Sheet. The view will update shortly; please try again then.');
}
const idx = sheetCols.indexOf(column);
const current = at(sheetRow, idx);
if (!same(current, req.body.expected)) {
  return conflict('Someone else changed this cell to "' + current + '". The view has been refreshed.');
}
const target = TAB + '!' + letter(idx) + id;
return [{ json: {
  ok: true,
  url: SHEETS + '/values/' + encodeURIComponent(target) + '?valueInputOption=RAW',
  payload: { range: target, majorDimension: 'ROWS', values: [[value]] },
  sql: 'WITH u AS (UPDATE ' + T + ' t SET ' + q(column) + ' = ' + textOrNull(value) + ' WHERE t.' + q(pk) + ' = ' + id +
    ' RETURNING to_jsonb(t) AS row), l AS (' + logSql('edit', id, column, current, value) + ') SELECT (SELECT row FROM u) AS row, true AS ok'
} }];`;

// New rows: one row ({ values }) or many pasted rows ({ rows }), appended to the sheet in a single write.
const ROWS_OF_REQUEST = String.raw`const newRows = Array.isArray(req.body.rows) ? req.body.rows : [req.body.values || {}];
`;

// For a synced sheet, also every existing row, to match new rows against (no duplicates).
const columnsSqlCode = HELPERS + String.raw`return [{ json: { sql: 'SELECT ' + COLS_SQL + ' AS columns, ' + SYNCED_SQL + ' AS synced, ' +
  'CASE WHEN ' + SYNCED_SQL + " THEN (SELECT coalesce(json_agg(" + ROW_JSON + "), '[]'::json) FROM " + T + ' t) END AS existing' } }];`;

const appendPlanCode = HELPERS + ROWS_OF_REQUEST + BRANCH_GUARD + String.raw`if (SHEET.databaseOnly && !$json.synced) return conflict('This contact list is still being set up.');
if (scope && (!$json.synced || newRows.some(row => !inScope(row.References)))) return conflict('These rows are outside your ATS branch.');
const columns = $json.columns;
const sheetCols = columns.slice(1);
const unknown = [...new Set(newRows.flatMap(r => Object.keys(r)))].filter(k => !sheetCols.includes(k));
if (unknown.length) return conflict('These columns are not in the sheet: ' + unknown.join(', ') + '. The view has been refreshed.');
const emptyAt = newRows.findIndex(r => !sheetCols.some(c => String(r[c] ?? '').trim()));
if (emptyAt >= 0) return conflict(newRows.length > 1 ? 'Row ' + (emptyAt + 1) + ' is empty.' : 'Fill in at least one field.');
if ($json.synced) {
  // Two-way synced sheet: rows go to the database (the sync workflow adds them to the Google Sheet). A row
  // matching an existing record by the sheet's key (planner.js KEYS, e.g. ATS: phone + position) fills in that
  // record instead of adding a duplicate; so does a repeat within the same paste.
  const KEYS = ${bundle('./planner')}.KEYS;
  const keyOf = KEYS[SHEET.keyTable ?? TABLE] || (() => '');
  const pk = columns[0];
  const str = (v) => (v === null || v === undefined ? '' : String(v));
  const byKey = new Map();
  for (const r of $json.existing || []) { if (scope && !inScope(r.References)) continue; const k = keyOf(r); if (k && !byKey.has(k)) byKey.set(k, r); }
  const inserts = [], merges = new Map(), pending = new Map();
  let merged = 0;
  for (const r of newRows) {
    const vals = Object.fromEntries(sheetCols.map(c => [c, str(r[c])]));
    const k = keyOf(vals);
    const hit = k ? byKey.get(k) : null;
    if (hit) {
      const set = merges.get(hit[pk]) || {};
      for (const c of sheetCols) if (vals[c].trim() && vals[c] !== str(hit[c])) set[c] = vals[c];
      merges.set(hit[pk], set);
      merged++;
    } else if (k && pending.has(k)) {
      const p = pending.get(k);
      for (const c of sheetCols) if (vals[c].trim()) p[c] = vals[c];
      merged++;
    } else {
      inserts.push(vals);
      if (k) pending.set(k, vals);
    }
  }
  const ctes = [];
  if (inserts.length) {
    ctes.push('i AS (INSERT INTO ' + T + ' AS z (' + sheetCols.map(q).join(', ') + ') VALUES ' +
      inserts.map(r => '(' + sheetCols.map(c => textOrNull(r[c])).join(', ') + ')').join(', ') +
      ' RETURNING z.' + q(pk) + " AS id, (to_jsonb(z) - '_orbit_id')::text AS j)");
    ctes.push("li AS (INSERT INTO public.ats_edit_log (table_name, user_email, user_name, action, row_id, new_value) SELECT " +
      [T_LIT, b64(req.user.email), b64(req.user.name || ''), b64('add')].join(', ') + ', i.id, i.j FROM i)');
  }
  [...merges].filter(([, set]) => Object.keys(set).length).forEach(([id, set], n) => {
    ctes.push('m' + n + ' AS (UPDATE ' + T + ' AS z SET ' + Object.entries(set).map(([c, v]) => q(c) + ' = ' + textOrNull(v)).join(', ') +
      ' WHERE z.' + q(pk) + ' = ' + Number(id) + scopeSql('z') + ' RETURNING 1)');
    ctes.push('lm' + n + ' AS (' + logSql('merge', id, null, null, JSON.stringify(set), 'SELECT 1 FROM m' + n) + ')');
  });
  return [{ json: { ok: true, synced: true, sql: (ctes.length ? 'WITH ' + ctes.join(', ') + ' ' : '') +
    'SELECT ' + (inserts.length ? '(SELECT count(*) FROM i)::int' : '0') + ' AS added, ' + merged + ' AS merged, NULL::int AS first_row, NULL::int AS last_row'
  } }];
}
return [{ json: { ok: true, columns, url: SHEETS + '/values/' + range('1:1') + '?valueRenderOption=FORMATTED_VALUE' } }];`;

const appendVerifyCode = HELPERS + ROWS_OF_REQUEST + String.raw`const { columns } = $('Plan new row').first().json;
const sheetCols = columns.slice(1);
const header = ($json.values && $json.values[0]) || [];
if (sheetCols.some((c, i) => String(header[i] ?? '') !== headerOf(c))) {
  return conflict('The Google Sheet columns changed. The view will update shortly; please try again then.');
}
return [{ json: {
  ok: true,
  url: SHEETS + '/values/' + range('A:' + letter(sheetCols.length - 1)) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
  payload: { majorDimension: 'ROWS', values: newRows.map(r => sheetCols.map(c => String(r[c] ?? ''))) },
} }];`;

const appendSaveSqlCode = HELPERS + ROWS_OF_REQUEST + String.raw`const { columns } = $('Plan new row').first().json;
const pk = columns[0];
const sheetCols = columns.slice(1);
// Google reports the block it wrote, e.g. "ATS!A1310:N1559"; the rows are in that order.
const updated = ($json.updates && $json.updates.updatedRange) || '';
const m = updated.match(/![A-Z]+(\d+)(?::[A-Z]+(\d+))?/);
if (!m) throw new Error('Google did not report where the rows were added: ' + updated);
const first = Number(m[1]);
const last = Number(m[2] || m[1]);
if (last - first + 1 !== newRows.length) throw new Error('Google added ' + (last - first + 1) + ' rows but ' + newRows.length + ' were sent: ' + updated);
const cols = [pk, ...sheetCols].map(q).join(', ');
const values = newRows.map((r, i) => '(' + [first + i, ...sheetCols.map(c => textOrNull(r[c]))].join(', ') + ')').join(', ');
const set = sheetCols.map(c => q(c) + ' = EXCLUDED.' + q(c)).join(', ');
const log = 'INSERT INTO public.ats_edit_log (table_name, user_email, user_name, action, row_id, new_value) VALUES ' +
  newRows.map((r, i) => '(' + [T_LIT, b64(req.user.email), b64(req.user.name || ''), b64('add'), first + i, b64(JSON.stringify(r))].join(', ') + ')').join(', ');
return [{ json: { sql:
  'WITH i AS (INSERT INTO ' + T + ' (' + cols + ') OVERRIDING SYSTEM VALUE VALUES ' + values + ' ON CONFLICT (' + q(pk) + ') DO UPDATE SET ' + set +
  ' RETURNING 1), l AS (' + log + ') SELECT (SELECT count(*) FROM i)::int AS added, ' + first + ' AS first_row, ' + last + ' AS last_row'
} }];`;

// Deleting rows (sheets in two-way sync only): the rows are removed from the database, then the sync workflow removes the
// same rows from the Google Sheet, so no empty rows are left behind. Many ids at once, one statement.
const deleteSqlCode = HELPERS + String.raw`const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger))];
if (!ids.length || ids.length > 1000) throw new Error('Send between 1 and 1000 row ids');
const pkOf = '(to_jsonb(t) ->> (' + COLS_SQL + " ->> 0))::bigint";
const who = [T_LIT, b64(req.user.email), b64(req.user.name || ''), b64('delete')].join(', ');
return [{ json: { sql:
  'WITH d AS (DELETE FROM ' + T + ' t WHERE ' + SYNCED_SQL + ' AND ' + pkOf + ' = ANY(ARRAY[' + ids.join(',') + ']::bigint[]) RETURNING ' + pkOf + ' AS id, (' + ROW_JSON + ')::text AS j), ' +
  'l AS (INSERT INTO public.ats_edit_log (table_name, user_email, user_name, action, row_id, old_value) SELECT ' + who + ', d.id, d.j FROM d) ' +
  'SELECT (SELECT count(*) FROM d)::int AS deleted, ' + SYNCED_SQL + ' AS synced'
} }];`;

const saveViewSqlCode = HELPERS + String.raw`const v = b64(JSON.stringify(req.body.view || {})) + '::jsonb';
const path = "ARRAY['tables', " + T_LIT + "]";
// Older ATS-only views (top level) are moved under tables.ats the first time anything is saved.
const existing = "CASE WHEN ats_user_views.view ? 'tables' THEN ats_user_views.view " +
  "ELSE jsonb_build_object('tables', CASE WHEN ats_user_views.view ? 'filters' THEN jsonb_build_object('ats', ats_user_views.view) ELSE '{}'::jsonb END) END";
return [{ json: { sql:
  'INSERT INTO public.ats_user_views (user_id, user_email, view, updated_at) VALUES (' + b64(req.user.id) + ', ' + b64(req.user.email) + ', ' +
  "jsonb_build_object('tables', jsonb_build_object(" + T_LIT + ', ' + v + ')), now()) ON CONFLICT (user_id) DO UPDATE SET view = jsonb_set(' +
  existing + ', ' + path + ', ' + v + ', true), user_email = EXCLUDED.user_email, updated_at = now() RETURNING true AS saved'
} }];`;

const node = (name, type, typeVersion, position, parameters, extra = {}) =>
  ({ id: crypto.createHash('md5').update(name).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, '$1-$2-$3-$4-$5'), name, type, typeVersion, position, parameters, ...extra });
const code = (name, pos, jsCode) => node(name, 'n8n-nodes-base.code', 2, pos, { jsCode });
const pg = (name, pos, query) => node(name, 'n8n-nodes-base.postgres', 2.5, pos, { operation: 'executeQuery', query, options: {} }, { credentials: PG_CRED });
const google = (name, pos, method) => node(name, 'n8n-nodes-base.httpRequest', 4.2, pos, {
  method, url: '={{ $json.url }}', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api',
  ...(method === 'GET' ? {} : { sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.payload) }}' }),
  options: {},
}, { credentials: SHEETS_CRED, retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 });
const respond = (name, pos, body, status = 200) => node(name, 'n8n-nodes-base.respondToWebhook', 1.1, pos,
  { respondWith: 'json', responseBody: body, options: { responseCode: status } });
const ifTrue = (name, pos, expr) => node(name, 'n8n-nodes-base.if', 2.2, pos, {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: 'ok', leftValue: expr, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and',
  },
  options: {},
});
const isOk = (name, pos) => ifTrue(name, pos, '={{ $json.ok }}');
// Sheets not yet in two-way sync still write to the Google Sheet first.
const sheetFirst = (name, pos) => ifTrue(name, pos, '={{ !$json.synced }}');
const ACTIONS = ['load', 'version', 'update', 'append', 'saveView', 'tables', 'delete'];
const sw = node('Route action', 'n8n-nodes-base.switch', 3.2, [660, 600], {
  rules: { values: ACTIONS.map(a => ({
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      conditions: [{ id: a, leftValue: "={{ $('Check request').first().json.action }}", rightValue: a, operator: { type: 'string', operation: 'equals' } }],
      combinator: 'and',
    },
    renameOutput: true, outputKey: a,
  })) },
  options: {},
});

const OK = (expr) => `={{ JSON.stringify(Object.assign({ success: true }, ${expr})) }}`;
const nodes = [
  node('Webhook', 'n8n-nodes-base.webhook', 2, [0, 600],
    { httpMethod: 'POST', path: 'orbit-ats', authentication: 'headerAuth', responseMode: 'responseNode', options: {} },
    { credentials: HEADER_CRED, webhookId: '7f3c2a1e-4b8d-4e6a-9c51-0a2e6d9b7c44' }),
  code('Check request', [220, 600], checkRequestCode),
  pg('Ensure support tables', [440, 600], setupSql),
  sw,
  // load
  code('Load SQL', [900, 200], loadSqlCode),
  pg('Load rows', [1120, 200], '={{ $json.sql }}'),
  respond('Send rows', [1340, 200], OK('$json')),
  // version
  code('Version SQL', [900, 400], versionSqlCode),
  pg('Read version', [1120, 400], '={{ $json.sql }}'),
  respond('Send version', [1340, 400], OK('{ version: $json.version, sheet_checked_at: $json.sheet_checked_at, server_time: $json.server_time }')),
  // update
  code('Edit SQL', [900, 600], updateReadSqlCode),
  pg('Read row', [1120, 600], '={{ $json.sql }}'),
  code('Plan edit', [1340, 600], updatePlanCode),
  isOk('Row found?', [1560, 600]),
  sheetFirst('Edit sheet first?', [1670, 680]),
  google('Read sheet row', [1780, 560], 'GET'),
  code('Check sheet row', [2000, 560], updateVerifyCode),
  isOk('Safe to write?', [2220, 560]),
  google('Write cell to sheet', [2440, 520], 'PUT'),
  pg('Save edit to DB', [2660, 520], "={{ $('Check sheet row').isExecuted ? $('Check sheet row').first().json.sql : $('Plan edit').first().json.sql }}"),
  // A synced sheet's write is conditional (see updatePlanCode): ok is false when someone else changed the cell first.
  respond('Send edited row', [2880, 520],
    "={{ $json.ok ? JSON.stringify({ success: true, row: $json.row }) : JSON.stringify({ success: false, conflict: true, error: $json.error }) }}",
    '={{ $json.ok ? 200 : 409 }}'),
  // append
  code('Columns SQL', [900, 860], columnsSqlCode),
  pg('Read columns', [1120, 860], '={{ $json.sql }}'),
  code('Plan new row', [1340, 860], appendPlanCode),
  isOk('Row valid?', [1560, 860]),
  sheetFirst('Add to sheet first?', [1670, 940]),
  google('Read sheet header', [1780, 820], 'GET'),
  code('Check header', [2000, 820], appendVerifyCode),
  isOk('Header matches?', [2220, 820]),
  google('Append row to sheet', [2440, 780], 'POST'),
  code('New row SQL', [2660, 780], appendSaveSqlCode),
  pg('Save new row to DB', [2880, 780], '={{ $json.sql }}'),
  respond('Send new row', [3100, 780], OK('{ added: $json.added, merged: $json.merged || 0, firstRow: $json.first_row, lastRow: $json.last_row }')),
  // delete
  code('Delete SQL', [900, 1440], deleteSqlCode),
  pg('Delete rows', [1120, 1440], '={{ $json.sql }}'),
  respond('Send deleted', [1340, 1440],
    "={{ $json.synced ? JSON.stringify({ success: true, deleted: $json.deleted }) : JSON.stringify({ success: false, error: 'Rows can only be deleted from sheets that are in two-way sync.' }) }}",
    '={{ $json.synced ? 200 : 400 }}'),
  // saveView
  code('View SQL', [900, 1080], saveViewSqlCode),
  pg('Save view', [1120, 1080], '={{ $json.sql }}'),
  respond('Send saved', [1340, 1080], OK('{}')),
  // tables
  code('Tables SQL', [900, 1260], tablesSqlCode),
  pg('Read tables', [1120, 1260], '={{ $json.sql }}'),
  respond('Send tables', [1340, 1260], OK("{ tables: $json.tables.map(t => Object.assign({ label: $('Tables SQL').first().json.labels[t.table_name] }, t)), server_time: $json.server_time }")),
  // conflicts from any check
  respond('Send conflict', [2440, 1000], '={{ JSON.stringify({ success: false, conflict: true, error: $json.error }) }}', 409),
];

const link = (to) => [{ node: to, type: 'main', index: 0 }];
const connections = {
  Webhook: { main: [link('Check request')] },
  'Check request': { main: [link('Ensure support tables')] },
  'Ensure support tables': { main: [link('Route action')] },
  'Route action': { main: [link('Load SQL'), link('Version SQL'), link('Edit SQL'), link('Columns SQL'), link('View SQL'), link('Tables SQL'), link('Delete SQL')] },
  'Load SQL': { main: [link('Load rows')] },
  'Load rows': { main: [link('Send rows')] },
  'Version SQL': { main: [link('Read version')] },
  'Read version': { main: [link('Send version')] },
  'Edit SQL': { main: [link('Read row')] },
  'Read row': { main: [link('Plan edit')] },
  'Plan edit': { main: [link('Row found?')] },
  'Row found?': { main: [link('Edit sheet first?'), link('Send conflict')] },
  'Edit sheet first?': { main: [link('Read sheet row'), link('Save edit to DB')] },
  'Read sheet row': { main: [link('Check sheet row')] },
  'Check sheet row': { main: [link('Safe to write?')] },
  'Safe to write?': { main: [link('Write cell to sheet'), link('Send conflict')] },
  'Write cell to sheet': { main: [link('Save edit to DB')] },
  'Save edit to DB': { main: [link('Send edited row')] },
  'Columns SQL': { main: [link('Read columns')] },
  'Read columns': { main: [link('Plan new row')] },
  'Plan new row': { main: [link('Row valid?')] },
  'Row valid?': { main: [link('Add to sheet first?'), link('Send conflict')] },
  'Add to sheet first?': { main: [link('Read sheet header'), link('Save new row to DB')] },
  'Read sheet header': { main: [link('Check header')] },
  'Check header': { main: [link('Header matches?')] },
  'Header matches?': { main: [link('Append row to sheet'), link('Send conflict')] },
  'Append row to sheet': { main: [link('New row SQL')] },
  'New row SQL': { main: [link('Save new row to DB')] },
  'Save new row to DB': { main: [link('Send new row')] },
  'View SQL': { main: [link('Save view')] },
  'Save view': { main: [link('Send saved')] },
  'Delete SQL': { main: [link('Delete rows')] },
  'Delete rows': { main: [link('Send deleted')] },
  'Tables SQL': { main: [link('Read tables')] },
  'Read tables': { main: [link('Send tables')] },
};

const workflow = { name: 'Orbit Sheets API (dashboard)', nodes, connections, settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none' } };
fs.writeFileSync(path.join(__dirname, 'ats-api-workflow.json'), JSON.stringify(workflow, null, 2));
console.log(`ats-api-workflow.json written (${Object.keys(SHEET_MAP).length} sheets available; reports private)`);
