// Generates sync-sheets-workflow.json: keeps every Google Sheet tab and its Orbit DB table identical: both ways for the
// tabs in SYNC_TABLES, sheet -> table for the rest (see sheet-sources.js). Replaces the old one-way mirror workflow.
// Every minute: ask Google Drive which spreadsheets changed (Drive's quota is separate from Sheets'), add the ones
// whose tables were changed in the database, and for each: one Sheets read, plan, one atomic Sheets write, one
// database transaction. The logic lives in sync/planner.js and sync/engine.js (tested on their own); this file
// only wires it into n8n nodes.
const fs = require('fs');
const path = require('path');
const { jobs, SHEETS_CRED, DRIVE_CRED, PG_CRED } = require('./sheet-sources');
const E = require('./sync/engine');
const { bundle } = require('./sync/bundle');

// Rehearsal mode: SYNC_TEST='{"docs":{"<real spreadsheet id>":"<copy id>"}}' builds a separate workflow on copies of
// the spreadsheets and test_ tables (duplicate matching still follows the real table's rules).
const TEST = process.env.SYNC_TEST ? JSON.parse(process.env.SYNC_TEST) : null;
const syncJobs = jobs.filter(j => !TEST || TEST.docs[j.doc])
  .map(j => (TEST ? { ...j, doc: TEST.docs[j.doc], table: 'test_' + j.table, keyTable: j.keyTable ?? j.table } : j));
const MAX_DOCS_PER_RUN = 4;

// The tab list is only in "Docs"; every later node gets its tabs from the items (so a rehearsal workflow becomes
// the real one by changing "Docs" alone).
const JOBS = `const JOBS = ${JSON.stringify(syncJobs)};
`;
const COMMON = `const errText = (e) => (typeof e === 'string' ? e : (e && (e.message || e.description)) || JSON.stringify(e)).slice(0, 300);
`;
// Only "Plan" carries the whole engine; the other Code nodes get just the engine functions they call, copied from
// the same tested source (so nothing is maintained twice).
// (Line endings normalised: a Windows checkout would otherwise put \r\n in the stored code.)
const lf = (src) => src.replace(/\r\n/g, '\n');
const full = (body) => lf('const E = ' + bundle('./engine') + ';\n' + COMMON + '\n' + body);
const lite = (names, body) => lf(names.map(n => 'const ' + n + ' = ' + (typeof E[n] === 'function' ? E[n].toString() : JSON.stringify(E[n])) + ';').join('\n') +
  '\nconst E = { ' + names.join(', ') + ' };\n' + COMMON + '\n' + body);
const NOTES = ['uq', 'lit', 'statusSql', 'tabsSql', 'notesSql'];

const docsCode = JOBS + lite(['groupDocs'], `// Runs only when this run got its turn ("Take turn" returned a row).
if (!$input.all().some(i => i.json && i.json.tabs)) return [];
return E.groupDocs(JOBS).map(json => ({ json }));`);

const dueCode = lite(['uq', 'lit', 'SHEET_FIELDS', 'dueDocs', 'confirmedSql', 'readUrl', 'stateSql'], `const turn = $('Take turn').first().json;
const docs = $('Docs').all().map(i => i.json);
// One Drive answer per spreadsheet, in order; a failed answer just means "unknown", the other checks still apply.
const modified = $input.all().map(i => (i.json && typeof i.json.modifiedTime === 'string' ? i.json.modifiedTime : null));
const due = E.dueDocs({ docs, modified, tabs: turn.tabs || {}, dirty: turn.dirty || {}, maxDocs: ${MAX_DOCS_PER_RUN}, all: $('Run now').isExecuted });
const confirmed_sql = E.confirmedSql({ docs, modified, tabs: turn.tabs || {}, dirty: turn.dirty || {}, due });
if (!due.length) return [{ json: { none: true, confirmed_sql } }];
return due.map(d => ({ json: { doc: d.doc, tabs: d.tabs, modified_time: d.modified_time, confirmed_sql,
  read_url: E.readUrl(d.doc, d.tabs), state_sql: E.stateSql(d.tabs.map(t => t.table)) } }));`);

const planCode = full(`const d = $('Each doc').first().json;
const db = $('Read DB').first().json;
const sheet = $('Read sheet').first().json;
const out = (o) => [{ json: { doc: d.doc, write: false, ...o } }];
if (!db || !db.state) return out({ apply_sql: E.notesSql(d.doc, d.tabs, 'Could not read the database: ' + errText(db && db.error)), summary: { error: 'database read' } });
if (!sheet || sheet.error || !sheet.sheets) return out({ apply_sql: E.notesSql(d.doc, d.tabs, 'Could not read the Google Sheet: ' + errText(sheet && sheet.error)), summary: { error: 'sheet read' } });
const p = E.planDoc({ doc: d.doc, tabs: d.tabs, response: sheet, state: db.state, modifiedTime: d.modified_time });
return out({ write: p.requests.length > 0, requests: p.requests, verify_hash: p.verify_hash, write_titles: p.write_titles,
  apply_sql: p.apply_sql, summary: p.summary });`);

// Re-reads right before writing: if anyone changed these tabs since the plan was made, nothing is written this
// run (row numbers may have moved) and the next run plans again from the new state.
const unchangedCode = lite(['clean', 'hash', 'toIst', 'extractTabs', 'tabsHash', ...NOTES], `const plan = $('Plan').first().json;
const d = $('Each doc').first().json;
const now = $('Verify sheet').first().json;
if (!now || now.error || !now.sheets) return [{ json: { ...plan, write: false, apply_sql: E.notesSql(d.doc, d.tabs, 'Could not re-check the Google Sheet: ' + errText(now && now.error)) } }];
const same = E.tabsHash(E.extractTabs(now), plan.write_titles) === plan.verify_hash;
return [{ json: same ? plan : { ...plan, write: false, apply_sql: 'SELECT 1', summary: { skipped: 'the sheet changed while syncing, retrying next run' } } }];`);

// The ATS Date column is kept as real dates in the sheet (so it sorts and filters by date); the database keeps the dd/mm/yyyy text.
// Runs on the requests the plan made, just before they are written: a dd/mm/yyyy text for that column becomes a date number.
const DATE_COLUMN = { doc: '15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y', tab: 'ATS', column: 'Date' };
const datesCode = `const plan = $json;
const T = ${JSON.stringify(DATE_COLUMN)};
if (plan.doc !== T.doc) return [{ json: plan }];
const tab = (($('Read sheet').first().json.sheets) || []).find(s => s.properties && s.properties.title === T.tab);
if (!tab) return [{ json: plan }];
const sheetId = tab.properties.sheetId;
const header = ((((tab.data || [])[0] || {}).rowData || [])[0] || {}).values || [];
const col = header.findIndex(c => String(c.formattedValue || '').trim() === T.column);
if (col < 0) return [{ json: plan }];
const FORMAT = { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } };
const FIELDS = 'userEnteredValue,userEnteredFormat.numberFormat';
const toDate = (cell) => {
  const m = /^(\\d{2})\\/(\\d{2})\\/(\\d{4})$/.exec((cell.userEnteredValue || {}).stringValue || '');
  return m ? { userEnteredValue: { numberValue: Date.UTC(+m[3], +m[2] - 1, +m[1]) / 864e5 + 25569 }, userEnteredFormat: FORMAT } : cell;
};
const requests = plan.requests.map((r) => {
  const u = r.updateCells;
  if (u && u.range.sheetId === sheetId && u.range.startColumnIndex === col) {
    return { updateCells: { ...u, fields: FIELDS, rows: u.rows.map(row => ({ values: row.values.map(toDate) })) } };
  }
  const a = r.appendCells;
  if (a && a.sheetId === sheetId) {
    return { appendCells: { ...a, fields: FIELDS, rows: a.rows.map(row => ({ values: row.values.map((c, i) => (i === col ? toDate(c) : c)) })) } };
  }
  return r;
});
return [{ json: { ...plan, requests } }];`;

const afterWriteCode = lite(NOTES, `const plan = $('Unchanged?').first().json;
const d = $('Each doc').first().json;
const r = $input.first().json;
if (r && r.error) return [{ json: { ...plan, apply_sql: E.notesSql(d.doc, d.tabs, 'Could not write to the Google Sheet: ' + errText(r.error)), summary: { error: 'sheet write' } } }];
return [{ json: plan }];`);

const resultCode = `const r = $input.first().json || {};
const plan = $('Plan').first().json;
return [{ json: { doc: plan.doc, summary: plan.summary, db_error: r.error ? String(r.error.message || r.error).slice(0, 300) : null } }];`;

const summaryCode = `const results = $input.all().map(i => i.json).filter(r => r.doc);
return [{ json: { synced: results.length, results } }];`;

// The run fails (shows red in n8n) only for errors: a sheet or database that could not be reached. Tabs the
// sync refused to touch (e.g. a cleared sheet) are reported in sync_status without failing every run.
const reportCode = `if (!$('Summary').isExecuted) return [{ json: { synced: 0 } }];
const s = $('Summary').first().json;
const errors = s.results.filter(r => r.db_error || (r.summary && r.summary.error));
if (errors.length) throw new Error('Sync problems: ' + errors.map(e => e.doc + ': ' + (e.db_error || e.summary.error)).join('; '));
return [{ json: s }];`;

const node = (name, type, typeVersion, position, parameters, extra = {}) =>
  ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, type, typeVersion, position, parameters, ...extra });
const pg = (name, position, query, extra = {}) =>
  node(name, 'n8n-nodes-base.postgres', 2.5, position, { operation: 'executeQuery', query, options: {} }, { credentials: PG_CRED, ...extra });
const get = (name, position, url, cred, credType, extra = {}) => node(name, 'n8n-nodes-base.httpRequest', 4.2, position, {
  method: 'GET', url, authentication: 'predefinedCredentialType', nodeCredentialType: credType, options: { timeout: 60000 },
}, { credentials: cred, retryOnFail: true, maxTries: 3, waitBetweenTries: 5000, onError: 'continueRegularOutput', alwaysOutputData: true, ...extra });
const ifTrue = (name, position, expr) => node(name, 'n8n-nodes-base.if', 2.2, position, {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), leftValue: expr, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
const to = (...targets) => ({ main: targets.map(t => (Array.isArray(t) ? t : [t]).map(n => ({ node: n, type: 'main', index: 0 }))) });

const workflow = {
  name: TEST ? 'TEST - Sync on sheet copies (delete after testing)' : 'Sync Google Sheets <-> Orbit DB (two-way)',
  nodes: [
    node('Every minute', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 200], { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } }),
    node('Run now', 'n8n-nodes-base.manualTrigger', 1, [0, 400], {}),
    pg('Prepare database', [220, 300], E.ensureSql(), { alwaysOutputData: true }),
    pg('Take turn', [440, 300], E.takeTurnSql()),
    node('Docs', 'n8n-nodes-base.code', 2, [660, 300], { jsCode: docsCode }),
    get('Drive: changed?', [880, 300], '=https://www.googleapis.com/drive/v3/files/{{ $json.doc }}?fields=modifiedTime&supportsAllDrives=true',
      DRIVE_CRED, 'googleDriveOAuth2Api'),
    node('Due', 'n8n-nodes-base.code', 2, [1100, 300], { jsCode: dueCode }),
    ifTrue('Anything due?', [1320, 300], '={{ !$json.none }}'),
    node('Each doc', 'n8n-nodes-base.splitInBatches', 3, [1540, 300], { options: {} }),
    pg('Read DB', [1760, 460], '={{ $json.state_sql }}', { alwaysOutputData: true, onError: 'continueRegularOutput' }),
    get('Read sheet', [1980, 460], "={{ $('Each doc').first().json.read_url }}", SHEETS_CRED, 'googleSheetsOAuth2Api'),
    node('Plan', 'n8n-nodes-base.code', 2, [2200, 460], { jsCode: planCode }),
    ifTrue('Sheet to write?', [2420, 460], '={{ $json.write }}'),
    get('Verify sheet', [2640, 360], "={{ $('Each doc').first().json.read_url }}", SHEETS_CRED, 'googleSheetsOAuth2Api'),
    node('Unchanged?', 'n8n-nodes-base.code', 2, [2860, 360], { jsCode: unchangedCode }),
    ifTrue('Still write?', [3080, 360], '={{ $json.write }}'),
    // Never retried: if Google answered late but applied it, the next run sees that and carries on.
    node('Dates as dates', 'n8n-nodes-base.code', 2, [3190, 260], { jsCode: datesCode }),
    node('Write sheet', 'n8n-nodes-base.httpRequest', 4.2, [3300, 260], {
      method: 'POST', url: "={{ 'https://sheets.googleapis.com/v4/spreadsheets/' + $json.doc + ':batchUpdate' }}",
      authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api',
      sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ requests: $json.requests }) }}', options: { timeout: 120000 },
    }, { credentials: SHEETS_CRED, onError: 'continueRegularOutput', alwaysOutputData: true }),
    node('After write', 'n8n-nodes-base.code', 2, [3520, 260], { jsCode: afterWriteCode }),
    pg('Apply DB', [3740, 460], '={{ $json.apply_sql }}', { alwaysOutputData: true, onError: 'continueRegularOutput' }),
    node('Result', 'n8n-nodes-base.code', 2, [3960, 460], { jsCode: resultCode }),
    node('Summary', 'n8n-nodes-base.code', 2, [1760, 120], { jsCode: summaryCode }),
    // Also records the tabs Drive confirmed unchanged (see confirmedSql).
    pg('Release turn', [1980, 120], "={{ $('Due').first().json.confirmed_sql + '; ' + " + JSON.stringify(E.releaseTurnSql()) + ' }}',
      { executeOnce: true, alwaysOutputData: true }),
    node('Report', 'n8n-nodes-base.code', 2, [2200, 120], { jsCode: reportCode }),
  ],
  connections: {
    'Every minute': to('Prepare database'),
    'Run now': to('Prepare database'),
    'Prepare database': to('Take turn'),
    'Take turn': to('Docs'),
    Docs: to('Drive: changed?'),
    'Drive: changed?': to('Due'),
    Due: to('Anything due?'),
    'Anything due?': to('Each doc', 'Release turn'),
    'Each doc': to('Summary', 'Read DB'),
    'Read DB': to('Read sheet'),
    'Read sheet': to('Plan'),
    Plan: to('Sheet to write?'),
    'Sheet to write?': to('Verify sheet', 'Apply DB'),
    'Verify sheet': to('Unchanged?'),
    'Unchanged?': to('Still write?'),
    'Still write?': to('Dates as dates', 'Apply DB'),
    'Dates as dates': to('Write sheet'),
    'Write sheet': to('After write'),
    'After write': to('Apply DB'),
    'Apply DB': to('Result'),
    Result: to('Each doc'),
    Summary: to('Release turn'),
    'Release turn': to('Report'),
  },
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', executionTimeout: 300 },
};

fs.writeFileSync(TEST ? TEST.out : path.join(__dirname, 'sync-sheets-workflow.json'), JSON.stringify(workflow, null, 2));
const docs = E.groupDocs(syncJobs);
console.log(`sync-sheets-workflow.json written: ${syncJobs.length} tabs in ${docs.length} spreadsheets (${syncJobs.map(j => j.table).join(', ')})`);
