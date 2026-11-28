// Phase 3: Leads -> ATS, ATS -> Reports and ATS -> Salesforce read and write Orbit DB instead of Google Sheets.
// The sync workflow carries their changes to the Google Sheets (and sheet edits to the tables).
//
// The workflows are changed in place (same ids, same 485 webhook URL). Their business logic is NOT touched: the
// lead mapper ("Map rows to ATS"), the Reports router's "Plan changes" and the Salesforce nodes keep their code.
// They read data from other nodes by name, so the Google Sheets triggers / reads they used are replaced by nodes
// of the same names that return the same rows from the database:
//   - a lead tab's "row added or updated" trigger -> a Code node returning that table's new/changed rows
//     (sync/consumers.js: fingerprints of handled rows; no Google polling)
//   - "Read ATS rows", "Read Health Care"... -> Postgres reads (row_number = the row's id)
//   - every Google Sheets write -> the same write on the table
// Writes: npm-free JSON files in office-workflows/: <name>.ops.json (operations for n8n's update API) and
// <name>.nodes.json (the new nodes, for the tests).
const fs = require('fs');
const path = require('path');
const { PG_CRED, jobs } = require('./sheet-sources');
const C = require('./sync/consumers');
const E = require('./sync/engine');

const OUT = path.join(__dirname, 'office-workflows');
fs.mkdirSync(OUT, { recursive: true });

// The engine / consumer functions a Code node uses, copied from the tested source.
const lite = (names) => names.map((n) => {
  const v = n in C ? C[n] : E[n];
  if (v === undefined) throw new Error('unknown helper ' + n);
  return 'const ' + n + ' = ' + (typeof v === 'function' ? v.toString() : JSON.stringify(v)) + ';';
}).join('\n').replace(/\r\n/g, '\n') + '\n';
const WRITER_HELPERS = ['uq', 'lit', 'q', 'value', 'doBlock', 'markStatements'];

let n = 0;
const node = (name, type, typeVersion, position, parameters, extra = {}) => ({ name, type, typeVersion, position, parameters, ...extra });
const pg = (name, position, query, extra = {}) =>
  node(name, 'n8n-nodes-base.postgres', 2.5, position, { operation: 'executeQuery', query, options: {} }, { credentials: PG_CRED, ...extra });
const code = (name, position, jsCode, extra = {}) => node(name, 'n8n-nodes-base.code', 2, position, { jsCode }, extra);
const schedule = (name, position, minutes) => node(name, 'n8n-nodes-base.scheduleTrigger', 1.2, position,
  { rule: { interval: [{ field: 'minutes', minutesInterval: minutes }] } });
const ifTrue = (name, position, expr) => node(name, 'n8n-nodes-base.if', 2.2, position, {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: 'c' + (++n), leftValue: expr, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
const SETTING_KEYS = ['alwaysOutputData', 'onError', 'retryOnFail', 'maxTries', 'waitBetweenTries', 'executeOnce'];

// Shared: one run at a time, and a run fails (red in n8n) only when its database write failed.
const turnNodes = (consumer, x, y) => [
  pg('Prepare database', [x, y], (consumer === 'leads_to_ats' ? C.leadSetupSql : C.setupSql)(), { alwaysOutputData: true }),
  pg('Take turn', [x + 220, y], C.takeSql(consumer)),
  code('Got the turn?', [x + 440, y], "// No row means another run of this workflow is still working: stop here.\n" +
    "return $input.all().filter(i => i.json && i.json.name);"),
];
const finishNodes = (consumer, x, y) => [
  pg('Apply to DB', [x, y], '={{ $json.sql }}', { alwaysOutputData: true, onError: 'continueRegularOutput' }),
  pg('Release turn', [x + 220, y], "={{ $('Take turn').isExecuted ? " + JSON.stringify(C.releaseSql(consumer)) + " : 'SELECT 1' }}",
    { alwaysOutputData: true, executeOnce: true }),
  code('Report', [x + 440, y], "const r = $('Apply to DB').first().json || {};\n" +
    "if (r.error) throw new Error('Database write failed (nothing was marked as done, so the next run retries): ' + (r.error.message || JSON.stringify(r.error)));\n" +
    "return [{ json: $('Write to DB').first().json.summary }];"),
];

// ------------------------------------------------------------------------------------------------ Leads -> ATS

const LEADS_CONSUMER = 'leads_to_ats';
// lead table -> the name of the Google Sheets trigger the mapper reads it from
const LEAD_TRIGGERS = {
  visa_189: '189 visa: row added or updated',
  visa_485: '485 visa: row added or updated',
  visitor_visa: 'Visitor Visa lead row added or updated',
  working_holiday_visa: 'Working Holiday visa: row added or updated',
  meta_leads: 'Meta Leads: row added or updated',
  scania_technician: 'Scania lead row added or updated',
  toyota_technician: 'Toyota lead row added or updated',
  raw_data: 'Raw data row added or updated',
  leads: 'WhatsApp Leads: row added or updated',
  radiographer: 'Radiographer row added or updated',
  annie_leads: 'Annie lead row added or updated',
  durgaprasad_leads: 'DurgaPrasad: row added or updated',
  working_holiday_417: 'Australia Visa 417: row added or updated',
  skilled_migration: 'Skilled Migration: row added or updated',
  organic_form_leads: 'Organic Form Leads: row added or updated',
  visa_417_form: '417 Visa: row added or updated',
  whv_417_europe: 'WHV 417 Europe: row added or updated',
  whv_417_europe_v2: 'WHV 417 Europe v2: row added or updated',
  marketing_organic_leads: 'Marketing Organic Leads: row added or updated',
  au_university: 'AU University: row added or updated',
  nurses: 'Nurses: row added or updated',
  family_visa: 'Family Visa: row added or updated',
  rn_eoi: 'RN EOI: row added or updated',
};
const LEAD_TABLES = Object.keys(LEAD_TRIGGERS);
const headerOf = (table) => {
  const job = jobs.find(j => j.table === table);
  return Object.fromEntries(Object.entries((job && job.longHeaderNames) || {}).map(([header, col]) => [col, header]));
};

const readCode = (...parts) => fs.readFileSync(path.join(...parts), 'utf8').replace(/\r\n/g, '\n');

const leadsNew = [
  schedule('Every minute', [-1100, 600], 1),
  ...turnNodes(LEADS_CONSUMER, -880, 600),
  pg('Lead changes', [-220, 600], C.leadChangesSql(LEAD_TABLES)),
  // Only tables with changes go on to their trigger-named node: the mapper runs a source only when its trigger ran
  // (as when each Google Sheets trigger fired for its own sheet; one source treats "ran with no rows" as a manual
  // back-fill). n8n runs the branches of "Changed lead tables" one after the other, top to bottom: the switch and
  // its trigger nodes first, "Read ATS rows" (lower) last, so the mapper sees every table's rows. "Read ATS rows"
  // always runs, so the run's bookkeeping is saved and its turn released even when nothing changed.
  code('Changed lead tables', [-220, 800], "const changes = $('Lead changes').first().json.changes;\n" +
    'return Object.entries(changes).filter(([, c]) => c && c.exists && !c.baseline && c.rows.some(row => !row.__new)).map(([table]) => ({ json: { table } }));',
    { alwaysOutputData: true }),
  node('Which lead tables?', 'n8n-nodes-base.switch', 3.2, [-220, 400], {
    rules: { values: LEAD_TABLES.map(table => ({
      conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ id: 't-' + table, leftValue: '={{ $json.table }}', rightValue: table, operator: { type: 'string', operation: 'equals' } }],
        combinator: 'and' },
      renameOutput: true, outputKey: table })) },
    options: {},
  }),
  ...LEAD_TABLES.map((table, i) => code(LEAD_TRIGGERS[table], [0, i * 100],
    '// New and changed rows of the ' + table + ' table since the last run, as the Google Sheets trigger gave them.\n' +
    lite(['triggerRows']) +
    'const change = $(\'Lead changes\').first().json.changes[' + JSON.stringify(table) + '];\n' +
    'return triggerRows({ ...change, rows: change.rows.filter(row => !row.__new) }, ' + JSON.stringify(headerOf(table)) + ').map(json => ({ json }));')),
  // Only reads the ATS when something came in (a changed lead table or the 485 webhook); an idle minute reads nothing.
  pg('Read ATS rows', [0, LEAD_TABLES.length * 100 + 100], "={{ Object.keys($json).length ? 'SELECT *, id AS row_number FROM public.ats ORDER BY id DESC' : 'SELECT 1 AS row_number WHERE false' }}",
    { executeOnce: true, alwaysOutputData: true }),
  // The form tabs (Australia Visa 417, Skilled Migration, website contact form) have their own mapping, added to the shared mapper's output (see form-leads.node.js).
  code('Meta forms to ATS', [220, 1300], readCode(OUT, 'form-leads.node.js'), { alwaysOutputData: true }),
  code('Map fresh lead rows', [440, 1300],
    lite(['triggerRows']) +
    'const LEAD_TRIGGERS = ' + JSON.stringify(LEAD_TRIGGERS) + ';\n' +
    'const HEADERS = ' + JSON.stringify(Object.fromEntries(LEAD_TABLES.map(table => [table, headerOf(table)]))) + ';\n' +
    'const mapLead = async ($, $input) => {\n' + readCode(OUT, 'map-rows-to-ats.node.js') + '\n};\n' +
    'const mapForm = async ($, $input) => {\n' + readCode(OUT, 'form-leads.node.js') + '\n};\n' +
    readCode(__dirname, 'leads-to-ats', 'map-fresh.js'), { alwaysOutputData: true }),
  code('Write to DB', [660, 1300],
    lite([...WRITER_HELPERS, 'APPEND_FIELDS', 'UPDATE_ROUTES', 'atsStatements', 'leadProgressStatements']) +
    readCode(__dirname, 'leads-to-ats', 'write-to-db.js')),
  ...finishNodes(LEADS_CONSUMER, 880, 1300),
];
const leadsRemoved = ['Read ATS rows', 'New ATS row?', 'Append new lead to ATS', 'Route update by source',
  'Update ATS (Phone + Position)', 'Update ATS (row number)', 'Update ATS (Phone + Position + References)',
  'Update ATS (Phone, with Screening Date)', 'Update ATS (Phone, no Screening Date)', ...Object.values(LEAD_TRIGGERS)];
const leadsLinks = [
  ['Every minute', 'Prepare database'], ['Prepare database', 'Take turn'], ['Take turn', 'Got the turn?'],
  ['Got the turn?', 'Lead changes'], ['Lead changes', 'Changed lead tables'],
  ['Changed lead tables', 'Which lead tables?'], ['Changed lead tables', 'Read ATS rows'],
  ...LEAD_TABLES.map((t, i) => ['Which lead tables?', LEAD_TRIGGERS[t], i]),
  ['485 Landing Page Webhook', 'Read ATS rows'],
  ['Read ATS rows', 'Map rows to ATS'], ['Map rows to ATS', 'Meta forms to ATS'], ['Meta forms to ATS', 'Map fresh lead rows'], ['Map fresh lead rows', 'Write to DB'], ['Write to DB', 'Apply to DB'],
  ['Apply to DB', 'Release turn'], ['Release turn', 'Report'],
];

// ------------------------------------------------------------------------------------------------ ATS -> Reports

const ROUTER_CONSUMER = 'ats_to_reports';
const REPORT_TABS = Object.keys(C.REPORT_TABLES);
const routerNew = [
  schedule('Every minute', [2592, 800], 1),
  ...turnNodes(ROUTER_CONSUMER, 2592, 1000).map((x, i) => ({ ...x, position: [2816 + i * 224, 800] })),
  pg('ATS changes', [3488, 800], C.changesSql(ROUTER_CONSUMER, ['ats'])),
  ifTrue('Anything new in ATS?', [3712, 800], "={{ !!($json.changes.ats && $json.changes.ats.rows && $json.changes.ats.rows.length) }}"),
  code('ATS row added or updated', [3936, 800], '// New and changed ATS rows since the last run, as the Google Sheets trigger gave them.\n' +
    lite(['triggerRows']) + "return triggerRows($('ATS changes').first().json.changes.ats).map(json => ({ json }));"),
  pg('Read all ATS rows', [2816, 1216], 'SELECT *, id AS row_number FROM public.ats ORDER BY id', { executeOnce: true, alwaysOutputData: true }),
  ...REPORT_TABS.map((tab, i) => pg('Read ' + tab, [4160 + i * 224, 1024],
    'SELECT *, id AS row_number FROM public.' + E.q(C.REPORT_TABLES[tab]) + ' ORDER BY id', { executeOnce: true, alwaysOutputData: true })),
  code('Write to DB', [5600, 1024], '// The plan\'s updates / appends / deletes on the report tables, plus "these ATS rows are done".\n' +
    lite([...WRITER_HELPERS, 'REPORT_TABLES', 'reportStatements']) +
    "const planned = $('Plan changes').isExecuted ? $('Plan changes').all().map(i => i.json).filter(j => j && j.op) : [];\n" +
    'const statements = reportStatements(planned);\n' +
    "const marks = $('ATS changes').isExecuted ? markStatements(" + JSON.stringify(ROUTER_CONSUMER) + ", $('ATS changes').first().json.changes) : [];\n" +
    "const count = (op) => planned.filter(p => p.op === op).length;\n" +
    "return [{ json: { sql: doBlock([...statements, ...marks]), summary: { updated: count('update'), added: count('append'), removed: count('delete') } } }];"),
  ...finishNodes(ROUTER_CONSUMER, 5824, 1024),
];
const routerRemoved = ['ATS row added or updated', 'Read all ATS rows', ...REPORT_TABS.map(t => 'Read ' + t),
  'Loop Over Changes', 'Route by action', 'Update changed cells', 'Append new row', 'Delete old row', 'Wait 1s (API limit)'];
const routerLinks = [
  ['Every minute', 'Prepare database'], ['Prepare database', 'Take turn'], ['Take turn', 'Got the turn?'], ['Got the turn?', 'ATS changes'],
  ['ATS changes', 'Anything new in ATS?'], ['Anything new in ATS?', 'ATS row added or updated', 0], ['Anything new in ATS?', 'Write to DB', 1],
  ['ATS row added or updated', 'Read ' + REPORT_TABS[0]], ['Manual run', 'Read all ATS rows'], ['Read all ATS rows', 'Read ' + REPORT_TABS[0]],
  ...REPORT_TABS.slice(1).map((t, i) => ['Read ' + REPORT_TABS[i], 'Read ' + t]),
  ['Read ' + REPORT_TABS[REPORT_TABS.length - 1], 'Plan changes'], ['Plan changes', 'Write to DB'], ['Write to DB', 'Apply to DB'],
  ['Apply to DB', 'Release turn'], ['Release turn', 'Report'],
];
const ROUTER_NOTE = '## ATS -> Reports router\nRuns every minute on Orbit DB: new and changed ATS rows (fingerprints of rows already handled, no Google polling). ' +
  'The sync workflow copies the report tables to the Reports spreadsheet.\nOnly Migration / Scania / Toyota / Organic Leads Migration / Marketing Leads are synced; ' +
  'other references are ignored. Marketing Leads is also routed by Position. Edit the rules at the top of \'Plan changes\'.\n' +
  'Existing lead -> only changed cells updated. Lead that now belongs to another tab -> old row deleted, new row added.\n' +
  "'Manual run' = one-time back-fill of every ATS row (safe to re-run, nothing is duplicated).";

// -------------------------------------------------------------------------------------------- ATS -> Salesforce

// A SQL string literal built inside an n8n expression (same rules as engine.js uq: no "$" ever reaches the SQL).
const LIT_EXPR = "(s => { const d = s.split(\"'\").join(\"''\"); return (s.includes('$') || s.includes('\\\\')) ? \"U&'\" + d.split('\\\\').join('\\\\\\\\').split('$').join('\\\\0024') + \"'\" : \"'\" + d + \"'\"; })";
const sqlCall = (fn, args, record) => '={{ "SELECT public.' + fn + '(' + args + ', " + ' + LIT_EXPR + '(JSON.stringify(' + record + ')) + "::jsonb)" }}';
const saveState = (name, position, record) => pg(name, position, sqlCall('orbit_upsert', "'crm_sync_state', 'Phone'", record),
  { retryOnFail: true, maxTries: 5, waitBetweenTries: 5000, onError: 'continueRegularOutput' });
const logError = (name, position, record) => pg(name, position, sqlCall('orbit_insert', "'ats_errors'", record),
  { retryOnFail: true, onError: 'continueRegularOutput' });
const LOOP = "$('Loop over rows (one at a time)').item.json";
const BUILD = "$('Build update (changed cells only)').item.json";
const errorRecord = (nodeName, message) => '{ Timestamp: $now.toISO(), full_name: ' + LOOP + '.name, email: ' + LOOP + '.email, phone_number: ' + LOOP +
  ".phone, Error_Node: '" + nodeName + "', Error_Message: " + message + ', Raw_Row_Number: String(' + LOOP + '.row_number) }';
const sfNew = [
  pg('Prepare database', [-4544, 6400], C.setupSql(), { alwaysOutputData: true }),
  pg('Read ATS rows (push)', [-4320, 6160], 'SELECT *, id AS row_number FROM public.ats ORDER BY id', { executeOnce: true, alwaysOutputData: true }),
  pg('Read sync state', [-4096, 6160], 'SELECT * FROM public.crm_sync_state ORDER BY id', { executeOnce: true, alwaysOutputData: true }),
  logError('Log Find error', [-1184, 5120], errorRecord('Find existing contact', '$json.searchError')),
  logError('Log Update error', [-1184, 5312], errorRecord('Update existing record', "'HTTP ' + $json.statusCode + ' ' + JSON.stringify($json.body).slice(0, 500)")),
  logError('Log Create error', [-1632, 5872], errorRecord('Create new contact', "'HTTP ' + $json.statusCode + ' ' + JSON.stringify($json.body).slice(0, 500)")),
  saveState('Save sync state (existing lead)', [-1184, 5536], '{ Phone: ' + BUILD + '.phone, Salesforce_Id: ' + BUILD + '.existingId, Snapshot: ' + BUILD +
    '.snapshotJson, Last_Action: ' + BUILD + '.lastAction, Last_Synced: $now.toISO() }'),
  saveState('Save sync state (new lead)', [-1408, 5680], '{ Phone: ' + LOOP + ".phone, Salesforce_Id: $('Create new contact').item.json.body.id, Snapshot: " + LOOP +
    ".snapshotJson, Last_Action: 'Created', Last_Synced: $now.toISO() }"),
  saveState('Mark row failed (retry later)', [-960, 5600], '{ Phone: ' + LOOP + ".phone, Last_Action: 'ERROR - see Error sheet (row is retried after 60 min)', Last_Synced: $now.toISO() }"),
];
const sfRemoved = sfNew.filter(x => x.name !== 'Prepare database').map(x => x.name);
const sfLinks = [
  ['Every 10 minutes', 'Prepare database'], ['Prepare database', 'Read ATS rows (push)'], ['Read ATS rows (push)', 'Read sync state'],
  ['Read sync state', 'Detect changed cells (ATS)'],
  ['Search OK?', 'Log Find error', 1], ['Log Find error', 'Mark row failed (retry later)'],
  ['Update succeeded?', 'Save sync state (existing lead)', 0], ['Update succeeded?', 'Log Update error', 1], ['Log Update error', 'Mark row failed (retry later)'],
  ['Anything to send to Salesforce?', 'Save sync state (existing lead)', 1], ['Save sync state (existing lead)', 'Loop over rows (one at a time)'],
  ['Create succeeded?', 'Log Create error', 1], ['Log Create error', 'Mark row failed (retry later)'],
  ['Send Gmail (new lead created)', 'Save sync state (new lead)'], ['Save sync state (new lead)', 'Loop over rows (one at a time)'],
  ['Mark row failed (retry later)', 'Loop over rows (one at a time)'],
];

// ------------------------------------------------------------------------------------------------ output

function ops({ removed, added, links, extra = [] }) {
  const out = [];
  for (const name of removed) out.push({ type: 'removeNode', nodeName: name });
  for (const x of added) {
    const settings = Object.fromEntries(SETTING_KEYS.filter(k => k in x).map(k => [k, x[k]]));
    const nodeDef = { name: x.name, type: x.type, typeVersion: x.typeVersion, position: x.position, parameters: x.parameters };
    if (x.credentials) nodeDef.credentials = x.credentials;
    out.push({ type: 'addNode', node: nodeDef });
    if (Object.keys(settings).length) out.push({ type: 'setNodeSettings', nodeName: x.name, settings });
  }
  out.push(...extra);
  for (const [source, target, sourceIndex] of links) out.push({ type: 'addConnection', source, target, ...(sourceIndex ? { sourceIndex } : {}) });
  return out;
}

const workflows = {
  'leads-to-ats': { id: '80KxQcCFHsrFpzBO', removed: leadsRemoved, added: leadsNew, links: leadsLinks,
    extra: [{ type: 'setNodeSettings', nodeName: 'Map rows to ATS', settings: { alwaysOutputData: true } }] },
  'ats-to-reports': { id: 'Rwlrj01cK5WQGP0d', removed: routerRemoved, added: routerNew, links: routerLinks,
    extra: [{ type: 'setNodeSettings', nodeName: 'Plan changes', settings: { alwaysOutputData: true } },
      { type: 'setNodeParameter', nodeName: 'Note', path: '/content', value: ROUTER_NOTE }] },
  'ats-to-salesforce': { id: 'ot0bPWfNdOnKy4rP', removed: sfRemoved, added: sfNew, links: sfLinks },
};
for (const [name, w] of Object.entries(workflows)) {
  const list = ops(w);
  fs.writeFileSync(path.join(OUT, name + '.ops.json'), JSON.stringify(list, null, 1));
  fs.writeFileSync(path.join(OUT, name + '.nodes.json'), JSON.stringify({ id: w.id, removed: w.removed, added: w.added, links: w.links }, null, 1));
  const big = Math.max(...w.added.map(x => JSON.stringify(x.parameters).length));
  console.log(`${name}: ${list.length} operations (largest node ${big} chars)`);
}
module.exports = { LEAD_TRIGGERS, LEAD_TABLES };
