// Generates ats-api-workflow.json: the private n8n webhook behind the dashboard's ATS sheet.
// The dashboard server (api/ats.js) calls it with the X-Orbit-Key secret and the signed-in user.
// Edits and new rows go to the Google Sheet first, then to Postgres, so the two never disagree:
// if Google rejects the write, nothing is saved. Before an edit, the sheet row is re-read to confirm
// it is still the same candidate and that the cell wasn't changed by someone else.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { jobs, SHEETS_CRED, PG_CRED } = require('./sheet-sources');

const ats = jobs.find(j => j.table === 'ats');
const HEADER_CRED = { httpHeaderAuth: { id: '', name: 'Orbit ATS key' } };

// Shared by every Code node: safe SQL literals (base64, so no quoting or "$" issues) and sheet ranges.
const HELPERS = String.raw`const SHEET_ID = ${JSON.stringify(ats.doc)};
const TAB = ${JSON.stringify(ats.tab)};
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/' + SHEET_ID;
const b64 = (v) => "convert_from(decode('" + Buffer.from(String(v), 'utf8').toString('base64') + "', 'base64'), 'UTF8')";
const textOrNull = (v) => (v === null || v === undefined || v === '' ? 'NULL' : b64(v));
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const range = (r) => encodeURIComponent(TAB + '!' + r);
const letter = (i) => { let s = ''; let n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const conflict = (error) => [{ json: { ok: false, error } }];
const req = $('Check request').first().json;
const logSql = (action, rowId, column, oldValue, newValue) =>
  'INSERT INTO public.ats_edit_log (user_email, user_name, action, row_id, column_name, old_value, new_value) VALUES (' +
  [b64(req.user.email), b64(req.user.name || ''), b64(action), Number(rowId), column === null ? 'NULL' : b64(column),
   textOrNull(oldValue), textOrNull(newValue)].join(', ') + ')';
`;

const COLS_SQL = "(SELECT json_agg(column_name::text ORDER BY ordinal_position) FROM information_schema.columns " +
  "WHERE table_schema = 'public' AND table_name = 'ats')";
const VERSION_SQL = "(SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t), '')) FROM public.ats t)";

const checkRequestCode = String.raw`const body = $json.body || {};
const user = body.user || {};
if (!user.id || !user.email) throw new Error('Missing user');
if (!['load', 'version', 'update', 'append', 'saveView'].includes(body.action)) throw new Error('Unknown action');
return [{ json: { action: body.action, user, body } }];`;

const setupSql = 'DO ' + "'" + [
  'BEGIN',
  'CREATE TABLE IF NOT EXISTS public.ats_user_views (user_id text PRIMARY KEY, user_email text, view jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());',
  'CREATE TABLE IF NOT EXISTS public.ats_edit_log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), user_email text, user_name text, action text NOT NULL, row_id bigint, column_name text, old_value text, new_value text);',
  // Written by the mirror workflow each time it checks a tab against its Google Sheet.
  'CREATE TABLE IF NOT EXISTS public.sync_status (table_name text PRIMARY KEY, checked_at timestamptz NOT NULL, sheet_rows int);',
  'END',
].join(' ') + "'";

// When the mirror last confirmed the ats table matches the Google Sheet (null if it never has).
const SHEET_CHECKED_SQL = "(SELECT checked_at FROM public.sync_status WHERE table_name = 'ats')";

const loadSqlCode = HELPERS + String.raw`return [{ json: { sql:
  'SELECT ' + ${JSON.stringify(COLS_SQL)} + ' AS columns, ' +
  "(SELECT coalesce(json_agg(t ORDER BY t), '[]'::json) FROM public.ats t) AS rows, " +
  ${JSON.stringify(VERSION_SQL)} + ' AS version, ' +
  ${JSON.stringify(SHEET_CHECKED_SQL)} + ' AS sheet_checked_at, now() AS server_time, ' +
  '(SELECT view FROM public.ats_user_views WHERE user_id = ' + b64(req.user.id) + ') AS view'
} }];`;

const updateReadSqlCode = HELPERS + String.raw`const id = Number(req.body.id);
return [{ json: { sql:
  'SELECT ' + ${JSON.stringify(COLS_SQL)} + ' AS columns, (SELECT to_jsonb(t) FROM public.ats t WHERE to_jsonb(t) -> (' +
  ${JSON.stringify(COLS_SQL)} + " ->> 0) = to_jsonb(" + id + '::bigint)) AS row'
} }];`;

const updatePlanCode = HELPERS + String.raw`const { columns, row } = $json;
const id = Number(req.body.id);
const sheetCols = columns.slice(1);
if (!row) return conflict('This row is no longer in the sheet. The view has been refreshed.');
if (!sheetCols.includes(req.body.column)) return conflict('That column no longer exists in the sheet. The view has been refreshed.');
return [{ json: { ok: true, columns, row, url: SHEETS + '/values:batchGet?valueRenderOption=FORMATTED_VALUE&ranges=' + range('1:1') + '&ranges=' + range(id + ':' + id) } }];`;

const updateVerifyCode = HELPERS + String.raw`const plan = $('Plan edit').first().json;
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

if (sheetCols.some((c, i) => at(header, i) !== c)) {
  return conflict('The Google Sheet columns changed. The view will update within a minute; please try again then.');
}
// Same candidate still on this sheet row? (rows can move if someone inserts or deletes rows in the sheet)
const identity = ['Full Name', 'PhoneNumber', 'Email'].filter(c => c !== column && sheetCols.includes(c));
if (identity.some(c => !same(at(sheetRow, sheetCols.indexOf(c)), row[c]))) {
  return conflict('This row moved in the Google Sheet. The view will update within a minute; please try again then.');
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
  sql: 'WITH u AS (UPDATE public.ats t SET ' + q(column) + ' = ' + textOrNull(value) + ' WHERE t.' + q(pk) + ' = ' + id +
    ' RETURNING to_jsonb(t) AS row), l AS (' + logSql('edit', id, column, current, value) + ') SELECT (SELECT row FROM u) AS row'
} }];`;

// New rows: one row ({ values }) or many pasted rows ({ rows }), appended to the sheet in a single write.
const ROWS_OF_REQUEST = String.raw`const newRows = Array.isArray(req.body.rows) ? req.body.rows : [req.body.values || {}];
`;

const appendPlanCode = HELPERS + ROWS_OF_REQUEST + String.raw`const columns = $json.columns;
const sheetCols = columns.slice(1);
const unknown = [...new Set(newRows.flatMap(r => Object.keys(r)))].filter(k => !sheetCols.includes(k));
if (unknown.length) return conflict('These columns are not in the sheet: ' + unknown.join(', ') + '. The view has been refreshed.');
const emptyAt = newRows.findIndex(r => !sheetCols.some(c => String(r[c] ?? '').trim()));
if (emptyAt >= 0) return conflict(newRows.length > 1 ? 'Row ' + (emptyAt + 1) + ' is empty.' : 'Fill in at least one field.');
return [{ json: { ok: true, columns, url: SHEETS + '/values/' + range('1:1') + '?valueRenderOption=FORMATTED_VALUE' } }];`;

const appendVerifyCode = HELPERS + ROWS_OF_REQUEST + String.raw`const { columns } = $('Plan new row').first().json;
const sheetCols = columns.slice(1);
const header = ($json.values && $json.values[0]) || [];
if (sheetCols.some((c, i) => String(header[i] ?? '') !== c)) {
  return conflict('The Google Sheet columns changed. The view will update within a minute; please try again then.');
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
const log = 'INSERT INTO public.ats_edit_log (user_email, user_name, action, row_id, new_value) VALUES ' +
  newRows.map((r, i) => '(' + [b64(req.user.email), b64(req.user.name || ''), b64('add'), first + i, b64(JSON.stringify(r))].join(', ') + ')').join(', ');
return [{ json: { sql:
  'WITH i AS (INSERT INTO public.ats (' + cols + ') OVERRIDING SYSTEM VALUE VALUES ' + values + ' ON CONFLICT (' + q(pk) + ') DO UPDATE SET ' + set +
  ' RETURNING 1), l AS (' + log + ') SELECT (SELECT count(*) FROM i)::int AS added, ' + first + ' AS first_row, ' + last + ' AS last_row'
} }];`;

const saveViewSqlCode = HELPERS + String.raw`return [{ json: { sql:
  'INSERT INTO public.ats_user_views (user_id, user_email, view, updated_at) VALUES (' + b64(req.user.id) + ', ' + b64(req.user.email) + ', ' +
  b64(JSON.stringify(req.body.view || {})) + '::jsonb, now()) ON CONFLICT (user_id) DO UPDATE SET view = EXCLUDED.view, user_email = EXCLUDED.user_email, updated_at = now() RETURNING true AS saved'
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
const isOk = (name, pos) => node(name, 'n8n-nodes-base.if', 2.2, pos, {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: 'ok', leftValue: '={{ $json.ok }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and',
  },
  options: {},
});
const ACTIONS = ['load', 'version', 'update', 'append', 'saveView'];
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
  pg('Read version', [900, 400], `SELECT ${VERSION_SQL} AS version, ${SHEET_CHECKED_SQL} AS sheet_checked_at, now() AS server_time`),
  respond('Send version', [1120, 400], OK('{ version: $json.version, sheet_checked_at: $json.sheet_checked_at, server_time: $json.server_time }')),
  // update
  code('Edit SQL', [900, 600], updateReadSqlCode),
  pg('Read row', [1120, 600], '={{ $json.sql }}'),
  code('Plan edit', [1340, 600], updatePlanCode),
  isOk('Row found?', [1560, 600]),
  google('Read sheet row', [1780, 560], 'GET'),
  code('Check sheet row', [2000, 560], updateVerifyCode),
  isOk('Safe to write?', [2220, 560]),
  google('Write cell to sheet', [2440, 520], 'PUT'),
  pg('Save edit to DB', [2660, 520], "={{ $('Check sheet row').first().json.sql }}"),
  respond('Send edited row', [2880, 520], OK('{ row: $json.row }')),
  // append
  pg('Read columns', [900, 860], `SELECT ${COLS_SQL} AS columns`),
  code('Plan new row', [1120, 860], appendPlanCode),
  isOk('Row valid?', [1340, 860]),
  google('Read sheet header', [1560, 820], 'GET'),
  code('Check header', [1780, 820], appendVerifyCode),
  isOk('Header matches?', [2000, 820]),
  google('Append row to sheet', [2220, 780], 'POST'),
  code('New row SQL', [2440, 780], appendSaveSqlCode),
  pg('Save new row to DB', [2660, 780], '={{ $json.sql }}'),
  respond('Send new row', [2880, 780], OK('{ added: $json.added, firstRow: $json.first_row, lastRow: $json.last_row }')),
  // saveView
  code('View SQL', [900, 1080], saveViewSqlCode),
  pg('Save view', [1120, 1080], '={{ $json.sql }}'),
  respond('Send saved', [1340, 1080], OK('{}')),
  // conflicts from any check
  respond('Send conflict', [2440, 1000], '={{ JSON.stringify({ success: false, conflict: true, error: $json.error }) }}', 409),
];

const link = (to) => [{ node: to, type: 'main', index: 0 }];
const connections = {
  Webhook: { main: [link('Check request')] },
  'Check request': { main: [link('Ensure support tables')] },
  'Ensure support tables': { main: [link('Route action')] },
  'Route action': { main: [link('Load SQL'), link('Read version'), link('Edit SQL'), link('Read columns'), link('View SQL')] },
  'Load SQL': { main: [link('Load rows')] },
  'Load rows': { main: [link('Send rows')] },
  'Read version': { main: [link('Send version')] },
  'Edit SQL': { main: [link('Read row')] },
  'Read row': { main: [link('Plan edit')] },
  'Plan edit': { main: [link('Row found?')] },
  'Row found?': { main: [link('Read sheet row'), link('Send conflict')] },
  'Read sheet row': { main: [link('Check sheet row')] },
  'Check sheet row': { main: [link('Safe to write?')] },
  'Safe to write?': { main: [link('Write cell to sheet'), link('Send conflict')] },
  'Write cell to sheet': { main: [link('Save edit to DB')] },
  'Save edit to DB': { main: [link('Send edited row')] },
  'Read columns': { main: [link('Plan new row')] },
  'Plan new row': { main: [link('Row valid?')] },
  'Row valid?': { main: [link('Read sheet header'), link('Send conflict')] },
  'Read sheet header': { main: [link('Check header')] },
  'Check header': { main: [link('Header matches?')] },
  'Header matches?': { main: [link('Append row to sheet'), link('Send conflict')] },
  'Append row to sheet': { main: [link('New row SQL')] },
  'New row SQL': { main: [link('Save new row to DB')] },
  'Save new row to DB': { main: [link('Send new row')] },
  'View SQL': { main: [link('Save view')] },
  'Save view': { main: [link('Send saved')] },
};

const workflow = { name: 'Orbit ATS API (dashboard sheet)', nodes, connections, settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none' } };
fs.writeFileSync(path.join(__dirname, 'ats-api-workflow.json'), JSON.stringify(workflow, null, 2));
console.log('ats-api-workflow.json written');
