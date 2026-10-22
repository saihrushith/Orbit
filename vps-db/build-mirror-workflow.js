// Generates mirror-sheets-workflow.json: makes each Postgres table an exact copy of its Google Sheet tab (same columns,
// same rows, id = sheet row number), one way. Tabs in two-way sync (SYNC_TABLES, see build-sync-workflow.js) are
// left out: the sync workflow owns those tables.
// A tab with no changes is skipped. If a tab comes back empty or with under half its rows, the table is
// kept as it was and the run is marked failed, so an accidentally cleared sheet can't wipe the database.
const fs = require('fs');
const path = require('path');
const { jobs: allJobs, SYNC_TABLES, SHEETS_CRED, PG_CRED } = require('./sheet-sources');

const jobs = allJobs.filter(j => !SYNC_TABLES.includes(j.table));

// Tables in FAST_TABLES are checked on every run (every FAST_SECONDS). The other tabs take turns, OTHER_TABS_PER_RUN
// per run, so Google reads stay steady instead of bursting (all n8n workflows share one Google account's
// ~60 reads/minute). An unchanged tab costs one Google read and no database writes. (ATS used to be fast here; it is
// now in two-way sync.)
const FAST_TABLES = [];
const FAST_SECONDS = 20;
const OTHER_TABS_PER_RUN = 1;

const buildSqlCode = String.raw`const job = $('Each tab').first().json;
const items = $input.all().map(i => i.json).filter(r => Object.keys(r).length);
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const q = (s) => '"' + s.replace(/"/g, '""') + '"';
const t = 'public.' + q(job.table);
// Reports the result and, when the tab synced cleanly, records when it was last checked (sync_status),
// which the dashboard shows. The Postgres error, if any, replaces __MIRROR_ERROR__ (see "Count rows").
const check = (sheetRows, note, noteSql) =>
  'WITH r AS (SELECT ' + lit(job.table) + ' AS table_name, ' + lit(job.tab) + ' AS sheet_tab, ' +
  sheetRows + ' AS sheet_rows, (SELECT count(*) FROM ' + t + ')::int AS rows_in_table, (' + (noteSql || lit(note.replace(/\$/g, ''))) + " || '__MIRROR_ERROR__') AS note), " +
  "s AS (INSERT INTO public.sync_status (table_name, checked_at, sheet_rows) SELECT table_name, now(), sheet_rows FROM r WHERE note = '' " +
  'ON CONFLICT (table_name) DO UPDATE SET checked_at = EXCLUDED.checked_at, sheet_rows = EXCLUDED.sheet_rows) SELECT * FROM r';

if (items.length === 1 && items[0].error && Object.keys(items[0]).length <= 2) {
  return [{ json: { sql: 'SELECT 1', check_sql: check(0, 'Could not read the sheet: ' + items[0].error) } }];
}

// Headers in sheet order (row_number is added by n8n, it is not a sheet column).
const headers = [];
for (const r of items) for (const k of Object.keys(r)) if (k !== 'row_number' && !headers.includes(k)) headers.push(k);
if (!headers.length) {
  // An empty tab is only a problem if the table still has rows (e.g. the sheet was cleared by accident).
  return [{ json: { sql: 'SELECT 1', check_sql: check(0, '', 'CASE WHEN (SELECT count(*) FROM ' + t +
    ") > 0 THEN 'Sheet returned no rows: table kept as it was' ELSE '' END") } }];
}

const bytes = (s) => [...s].reduce((n, ch) => { const c = ch.codePointAt(0); return n + (c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4); }, 0);
const cols = headers.map(h => job.longHeaderNames[h] || h);
const tooLong = cols.filter(c => bytes(c) > 63);
if (tooLong.length) {
  return [{ json: { sql: 'SELECT 1', check_sql: check(0, 'Headers longer than Postgres allows (63 bytes), add them to LONG_HEADER_NAMES: ' + tooLong.join(' || ')) } }];
}
const pk = cols.includes('id') ? 'row_id' : 'id';

const rows = [];
items.forEach((r, i) => {
  const row = { [pk]: Number(r.row_number) || i + 2 };
  let hasValue = false;
  headers.forEach((h, j) => {
    const v = r[h] === null || r[h] === undefined ? '' : String(r[h]);
    if (v === '') return;
    row[cols[j]] = v;
    if (v.trim() !== '') hasValue = true;
  });
  if (hasValue) rows.push(row);
});

const colList = [pk, ...cols].map(q).join(', ');
const expectedCols = [pk, ...cols].join('|');
// "$" is written as $ so the Postgres node never mistakes data like "$100" for a query parameter.
const data = JSON.stringify(rows).replace(/\$/g, '\\u0024');
const body =
  'DECLARE n bigint := 0; cur text; d text := ' + lit(data) + '; c text; BEGIN ' +
  // Runs overlap when one is slow; this makes them take turns on a table instead of colliding.
  'PERFORM pg_advisory_xact_lock(hashtext(' + lit('mirror:' + job.table) + ')); ' +
  'c := ' + lit('Google Sheet tab: ' + job.tab + ' | ') + ' || md5(d); ' +
  'IF to_regclass(' + lit(t) + ') IS NOT NULL THEN ' +
    'EXECUTE ' + lit('SELECT count(*) FROM ' + t) + ' INTO n; ' +
    "SELECT string_agg(column_name::text, '|' ORDER BY ordinal_position) INTO cur FROM information_schema.columns " +
    "WHERE table_schema = 'public' AND table_name = " + lit(job.table) + '; ' +
  'END IF; ' +
  'IF n > 20 AND ' + rows.length + ' < n / 2 THEN RAISE EXCEPTION ' +
    lit('Sheet "' + job.tab + '" has ' + rows.length + ' rows but the table has %, not syncing (was the sheet cleared?)') + ', n; END IF; ' +
  'IF cur IS DISTINCT FROM ' + lit(expectedCols) + ' THEN ' +
    'DROP TABLE IF EXISTS ' + t + '; ' +
    'CREATE TABLE ' + t + ' (' + q(pk) + ' bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, ' + cols.map(c => q(c) + ' text').join(', ') + '); ' +
  'ELSIF obj_description(' + lit(t) + "::regclass, 'pg_class') = c THEN RETURN; " +
  'END IF; ' +
  'DELETE FROM ' + t + '; ' +
  'INSERT INTO ' + t + ' (' + colList + ') OVERRIDING SYSTEM VALUE SELECT ' + colList + ' FROM jsonb_populate_recordset(NULL::' + t + ', d::jsonb); ' +
  'PERFORM setval(pg_get_serial_sequence(' + lit(t) + ', ' + lit(pk) + '), GREATEST((SELECT max(' + q(pk) + ') FROM ' + t + '), 1)); ' +
  "EXECUTE format('COMMENT ON TABLE %s IS %L', " + lit(t) + ', c); ' +
  'END';
return [{ json: { sql: 'DO ' + lit(body), check_sql: check(rows.length, '') } }];`;

// The Postgres error (if any) becomes the row's note; "$" is dropped so it can't look like a query parameter.
const countQuery = "={{ $('Build SQL').first().json.check_sql.replace('__MIRROR_ERROR__', " +
  "$('Mirror table').first().json.error ? String($('Mirror table').first().json.error).replace(/\\$/g, '').replace(/'/g, \"''\") : '') }}";

const STATUS_TABLE_SQL = 'CREATE TABLE IF NOT EXISTS public.sync_status (table_name text PRIMARY KEY, checked_at timestamptz NOT NULL, sheet_rows int)';

const summaryCode = String.raw`const results = $input.all().map(i => i.json);
const problems = results.filter(r => r.note || r.rows_in_table !== r.sheet_rows);
if (problems.length) {
  throw new Error('Mirror needs attention: ' + problems.map(p => p.sheet_tab + ' (sheet ' + p.sheet_rows + ', db ' + p.rows_in_table + ')' + (p.note ? ': ' + p.note : '')).join('; '));
}
return [{ json: { tables: results.length, rows_in_db: results.reduce((s, r) => s + r.rows_in_table, 0), per_table: results } }];`;

const node = (name, type, typeVersion, position, parameters, extra = {}) =>
  ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, type, typeVersion, position, parameters, ...extra });

const workflow = {
  name: 'Mirror Google Sheets into Orbit DB',
  nodes: [
    node(`Every ${FAST_SECONDS} seconds`, 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 200],
      { rule: { interval: [{ field: 'seconds', secondsInterval: FAST_SECONDS }] } }),
    node('Run now', 'n8n-nodes-base.manualTrigger', 1, [0, 400], {}),
    node('Ensure status table', 'n8n-nodes-base.postgres', 2.5, [220, 300],
      { operation: 'executeQuery', query: STATUS_TABLE_SQL, options: {} }, { credentials: PG_CRED }),
    node('Tab list', 'n8n-nodes-base.code', 2, [440, 300], {
      jsCode: `// One item per Google Sheet tab -> table: ${FAST_TABLES.join(', ')} every run; the other tabs take turns, ` +
        `${OTHER_TABS_PER_RUN} per run (all tabs on "Run now").\n` +
        `const jobs = ${JSON.stringify(jobs, null, 2)};\n` +
        `const fast = ${JSON.stringify(FAST_TABLES)};\n` +
        `if ($('Run now').isExecuted) return jobs.map(json => ({ json }));\n` +
        `const others = jobs.filter(j => !fast.includes(j.table));\n` +
        `// Whose turn it is: a counter n8n keeps between runs, so every tab gets its turn however often the schedule fires.\n` +
        `const state = $getWorkflowStaticData('global');\n` +
        `const turn = state.turn = ((state.turn || 0) + ${OTHER_TABS_PER_RUN}) % others.length;\n` +
        `const picked = Array.from({ length: Math.min(${OTHER_TABS_PER_RUN}, others.length) }, (_, i) => others[(turn + i) % others.length]);\n` +
        `return [...jobs.filter(j => fast.includes(j.table)), ...picked].map(json => ({ json }));`,
    }),
    node('Each tab', 'n8n-nodes-base.splitInBatches', 3, [660, 300], { options: {} }),
    node('Read tab', 'n8n-nodes-base.googleSheets', 4.5, [660, 400], {
      documentId: { __rl: true, mode: 'id', value: '={{ $json.doc }}' },
      sheetName: { __rl: true, mode: 'name', value: '={{ $json.tab }}' },
      options: { outputFormatting: { values: { general: 'FORMATTED_VALUE', date: 'FORMATTED_STRING' } } },
    }, { credentials: SHEETS_CRED, alwaysOutputData: true, retryOnFail: true, waitBetweenTries: 5000, onError: 'continueRegularOutput' }),
    node('Build SQL', 'n8n-nodes-base.code', 2, [880, 400], { jsCode: buildSqlCode }),
    node('Mirror table', 'n8n-nodes-base.postgres', 2.5, [1100, 400],
      { operation: 'executeQuery', query: '={{ $json.sql }}', options: {} },
      { credentials: PG_CRED, alwaysOutputData: true, onError: 'continueRegularOutput' }),
    node('Count rows', 'n8n-nodes-base.postgres', 2.5, [1320, 400],
      { operation: 'executeQuery', query: countQuery, options: {} }, { credentials: PG_CRED }),
    node('Summary', 'n8n-nodes-base.code', 2, [660, 160], { jsCode: summaryCode }),
  ],
  connections: {
    [`Every ${FAST_SECONDS} seconds`]: { main: [[{ node: 'Ensure status table', type: 'main', index: 0 }]] },
    'Run now': { main: [[{ node: 'Ensure status table', type: 'main', index: 0 }]] },
    'Ensure status table': { main: [[{ node: 'Tab list', type: 'main', index: 0 }]] },
    'Tab list': { main: [[{ node: 'Each tab', type: 'main', index: 0 }]] },
    'Each tab': { main: [
      [{ node: 'Summary', type: 'main', index: 0 }],
      [{ node: 'Read tab', type: 'main', index: 0 }],
    ] },
    'Read tab': { main: [[{ node: 'Build SQL', type: 'main', index: 0 }]] },
    'Build SQL': { main: [[{ node: 'Mirror table', type: 'main', index: 0 }]] },
    'Mirror table': { main: [[{ node: 'Count rows', type: 'main', index: 0 }]] },
    'Count rows': { main: [[{ node: 'Each tab', type: 'main', index: 0 }]] },
  },
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none' },
};

fs.writeFileSync(path.join(__dirname, 'mirror-sheets-workflow.json'), JSON.stringify(workflow, null, 2));
const cycle = Math.ceil((jobs.length - FAST_TABLES.length) / OTHER_TABS_PER_RUN) * FAST_SECONDS;
console.log(`mirror-sheets-workflow.json written (${jobs.length} tabs; ${FAST_TABLES} every ${FAST_SECONDS}s, each other tab every ~${Math.round(cycle / 60)} min)`);
