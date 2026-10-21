// Generates import-sheets-workflow.json: a one-time n8n workflow that copies every Google Sheet tab into
// Postgres. Each table is rebuilt from the tab's real header row, so the columns are exactly the sheet's
// columns (same names, same order) plus an "id" key. A table that already has rows is never touched.
// Import it into n8n, pick the "Orbit DB" Postgres credential, run it once.
const fs = require('fs');
const path = require('path');
const { jobs, SHEETS_CRED, PG_CRED } = require('./sheet-sources');

const buildSqlCode = String.raw`const job = $('Each tab').first().json;
const items = $input.all().map(i => i.json).filter(r => Object.keys(r).length);

// Headers in sheet order (row_number is added by n8n, it is not a sheet column).
const headers = [];
for (const r of items) for (const k of Object.keys(r)) if (k !== 'row_number' && !headers.includes(k)) headers.push(k);

const q = (s) => '"' + s.replace(/"/g, '""') + '"';
const t = 'public.' + q(job.table);
const checkSql = (sheetRows, note) => "SELECT '" + job.table + "' AS table_name, '" + job.tab.replace(/'/g, "''") + "' AS sheet_tab, " +
  sheetRows + ' AS sheet_rows, (SELECT count(*) FROM ' + t + ')::int AS rows_in_table, ' +
  "(SELECT string_agg(column_name, ' | ' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '" + job.table + "') AS columns, " +
  "'" + note.replace(/'/g, "''") + "' AS note";

if (!headers.length) {
  return [{ json: { sql: 'SELECT 1', check_sql: checkSql(0, 'Tab is empty: table left unchanged') } }];
}

const bytes = (s) => [...s].reduce((n, ch) => { const c = ch.codePointAt(0); return n + (c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4); }, 0);
const cols = headers.map(h => job.longHeaderNames[h] || h);
const tooLong = cols.filter(c => bytes(c) > 63);
if (tooLong.length) throw new Error('Sheet "' + job.tab + '" has headers longer than Postgres allows (63 bytes); give them a shorter name in LONG_HEADER_NAMES: ' + tooLong.join(' || '));
const pk = cols.includes('id') ? 'row_id' : 'id';

const rows = [];
for (const r of items) {
  const row = {};
  let hasValue = false;
  headers.forEach((h, i) => {
    const v = r[h] === null || r[h] === undefined ? '' : String(r[h]);
    if (v === '') return;
    row[cols[i]] = v;
    if (v.trim() !== '') hasValue = true;
  });
  if (hasValue) rows.push(row);
}

const colList = cols.map(q).join(', ');
// "$" is written as \u0024 so the Postgres node never mistakes data like "$100" for a query parameter.
const data = JSON.stringify(rows).replace(/\$/g, '\\u0024').replace(/'/g, "''");
// Rebuilt only while the table is empty, so running this again can never overwrite data.
const body = 'DECLARE n bigint := 0; BEGIN ' +
  "IF to_regclass('" + t.replace(/'/g, "''") + "') IS NOT NULL THEN EXECUTE 'SELECT count(*) FROM " + t.replace(/'/g, "''") + "' INTO n; END IF; " +
  'IF n > 0 THEN RETURN; END IF; ' +
  'DROP TABLE IF EXISTS ' + t + '; ' +
  'CREATE TABLE ' + t + ' (' + q(pk) + ' bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ' + cols.map(c => q(c) + ' text').join(', ') + '); ' +
  'COMMENT ON TABLE ' + t + " IS 'Google Sheet tab: " + job.tab.replace(/'/g, "''") + "'; " +
  'INSERT INTO ' + t + ' (' + colList + ') SELECT ' + colList + ' FROM jsonb_populate_recordset(NULL::' + t + ", '" + data + "'::jsonb); " +
  'END';
return [{ json: { sql: "DO '" + body.replace(/'/g, "''") + "'", check_sql: checkSql(rows.length, '') } }];`;

const summaryCode = String.raw`const results = $input.all().map(i => i.json);
return [{ json: {
  tables: results.length,
  rows_copied: results.reduce((s, r) => s + r.rows_in_table, 0),
  needs_attention: results.filter(r => r.rows_in_table !== r.sheet_rows || r.note),
  per_table: results,
} }];`;

const node = (name, type, typeVersion, position, parameters, extra = {}) =>
  ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, type, typeVersion, position, parameters, ...extra });

const workflow = {
  name: 'ONE-TIME: Import Google Sheets into Orbit DB',
  nodes: [
    node('Run import', 'n8n-nodes-base.manualTrigger', 1, [0, 300], {}),
    node('Import list', 'n8n-nodes-base.code', 2, [220, 300], {
      jsCode: `// One item per Google Sheet tab -> table.\nreturn ${JSON.stringify(jobs, null, 2)}.map(json => ({ json }));`,
    }),
    node('Each tab', 'n8n-nodes-base.splitInBatches', 3, [440, 300], { options: {} }),
    node('Read tab', 'n8n-nodes-base.googleSheets', 4.5, [660, 400], {
      documentId: { __rl: true, mode: 'id', value: '={{ $json.doc }}' },
      sheetName: { __rl: true, mode: 'name', value: '={{ $json.tab }}' },
      options: { outputFormatting: { values: { general: 'FORMATTED_VALUE', date: 'FORMATTED_STRING' } } },
    }, { credentials: SHEETS_CRED, alwaysOutputData: true, retryOnFail: true, waitBetweenTries: 5000 }),
    node('Build SQL', 'n8n-nodes-base.code', 2, [880, 400], { jsCode: buildSqlCode }),
    node('Create table and copy rows', 'n8n-nodes-base.postgres', 2.5, [1100, 400],
      { operation: 'executeQuery', query: '={{ $json.sql }}', options: {} }, { credentials: PG_CRED }),
    node('Count rows', 'n8n-nodes-base.postgres', 2.5, [1320, 400],
      { operation: 'executeQuery', query: "={{ $('Build SQL').first().json.check_sql }}", options: {} }, { credentials: PG_CRED }),
    node('Summary', 'n8n-nodes-base.code', 2, [660, 160], { jsCode: summaryCode }),
  ],
  connections: {
    'Run import': { main: [[{ node: 'Import list', type: 'main', index: 0 }]] },
    'Import list': { main: [[{ node: 'Each tab', type: 'main', index: 0 }]] },
    'Each tab': { main: [
      [{ node: 'Summary', type: 'main', index: 0 }],
      [{ node: 'Read tab', type: 'main', index: 0 }],
    ] },
    'Read tab': { main: [[{ node: 'Build SQL', type: 'main', index: 0 }]] },
    'Build SQL': { main: [[{ node: 'Create table and copy rows', type: 'main', index: 0 }]] },
    'Create table and copy rows': { main: [[{ node: 'Count rows', type: 'main', index: 0 }]] },
    'Count rows': { main: [[{ node: 'Each tab', type: 'main', index: 0 }]] },
  },
  settings: { executionOrder: 'v1' },
};

fs.writeFileSync(path.join(__dirname, 'import-sheets-workflow.json'), JSON.stringify(workflow, null, 2));
console.log(`import-sheets-workflow.json written (${jobs.length} tabs)`);
