// Builds the n8n changes that make the office cold-email workflow ("Email Marketing automation", JszcI6NXAt4FYRb5)
// work on several contact lists with drafts written in the dashboard, and the same workflow for the sales@ mailbox.
//   node build.js <workflow.json from get_workflow_details> <out dir>
// Writes:
//   maria.patch.json  { nodes: { <node name>: { jsCode | query } }, readDrafts: <node> }   (applied to the live workflow)
//   sales.workflow.json  the whole workflow for sales@ (lists IT companies / Construction / Hospitality, sl_* tables)
// The email itself is built by dashboard/src/lib/outreachEmail.js (the COPY block), the same code as the dashboard preview.
const fs = require('fs');
const path = require('path');

const [, , wfFile, outDir] = process.argv;
if (!wfFile || !outDir) { console.error('usage: node build.js <workflow.json> <out dir>'); process.exit(1); }
const wf = JSON.parse(fs.readFileSync(wfFile, 'utf8'));
const here = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const rendererSrc = fs.readFileSync(path.join(__dirname, '../../dashboard/src/lib/outreachEmail.js'), 'utf8');
const RENDER = rendererSrc.slice(rendererSrc.indexOf('// ---- COPY START (n8n) ----'), rendererSrc.indexOf('// ---- COPY END (n8n) ----') + '// ---- COPY END (n8n) ----'.length);
if (/\bexport\b|\bimport\b/.test(RENDER)) throw new Error('The COPY block must be plain JavaScript');

const MAILBOXES = {
  maria: { steps: { healthcare: 6, universities: 6 }, pool: true },
  sales: { steps: { it_companies: 6, construction: 6, hospitality: 6 }, pool: false }
};

const node = (name) => { const n = wf.nodes.find(x => x.name === name); if (!n) throw new Error('No node ' + name); return n; };
const code = (name) => node(name).parameters.jsCode;
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error('Not found: ' + from.slice(0, 80)); return text.split(from).join(to); };

// The quoting the workflow already uses for SQL literals inside expressions (doubles quotes; U&'' when $ or \ appear).
const Q = "(s => { const d = String(s).split(\"'\").join(\"''\"); return (String(s).includes('$') || String(s).includes('\\\\')) ? \"U&'\" + d.split('\\\\').join('\\\\\\\\').split('$').join('\\\\0024') + \"'\" : \"'\" + d + \"'\"; })";
const TABLE = "String($json._table || '').replace(/[^a-z0-9_]/g, '')";
const UPDATE_SQL = "{{ \"SELECT public.email_list_update('\" + " + TABLE + " + \"', \" + (Number($json.row_number) || 0) + \", \" + " + Q +
  "(JSON.stringify(Object.fromEntries(Object.entries($json).filter(([k]) => k !== 'row_number')))) + \"::jsonb)\" }}";

function patchFor(mailbox) {
  const box = MAILBOXES[mailbox];
  const out = {};
  out['Find rows to send'] = { jsCode: here('find-rows.js').replace('__STEPS__', JSON.stringify(box.steps)) };
  out['Build main email'] = { jsCode: here('build-main-email.js').replace('__RENDER__', RENDER) };
  out['Build follow-up email'] = { jsCode: here('build-follow-up-email.js').replace('__RENDER__', RENDER) };
  out['Build main-sent fields'] = { jsCode: swap(code('Build main-sent fields'), 'row_number: o.row_number, Email: o.Email,', 'row_number: o.row_number, _table: o._table, Email: o.Email,') };
  out['Build follow-up sent fields'] = { jsCode: swap(swap(code('Build follow-up sent fields'),
    "const out = { row_number: r.row_number, Email: r.Email,", "const out = { row_number: r.row_number, _table: r._table, Email: r.Email,"),
    'for (let n = 1; n <= 4; n++)', 'for (let n = 1; n <= 5; n++)') };
  for (const name of ['Build invalid-email fields', 'Build send-failed fields (main)', 'Build send-failed fields (follow-up)']) {
    out[name] = { jsCode: swap(code(name), '  row_number: r.row_number,\n', '  row_number: r.row_number,\n  _table: r._table,\n') };
  }
  out['Prepare sheet update'] = { jsCode: swap(code('Prepare sheet update'), "const keep = ['row_number',", "const keep = ['row_number','_table',") };
  out['Confirm still pending'] = { jsCode: swap(code('Confirm still pending'),
    "const latest = $input.all().map(i => i.json).find(r => String(r.row_number) === String(orig.row_number));",
    "const latest = $input.all().map(i => i.json.r || i.json).find(r => String(r.row_number) === String(orig.row_number) && r._table === orig._table);") };
  let match = code('Match reply to outreach row');
  match = swap(match, '  const r = i.json;\n', '  const r = i.json.r || i.json;\n');
  match = swap(match, "if (r.row_number == null || !has(r.Email) || seen.has(String(r.row_number))) continue;\n  seen.add(String(r.row_number)); rows.push(r);",
    "const key = r._table + ':' + r.row_number;   // the same id can be in two lists\n  if (r.row_number == null || !has(r.Email) || seen.has(key)) continue;\n  seen.add(key); rows.push(r);");
  match = swap(match, "const prev = updates.get(row.row_number);", "const key = row._table + ':' + row.row_number;\n  const prev = updates.get(key);");
  match = swap(match, "updates.set(row.row_number, { row_number: row.row_number, Email: row.Email, ...u });", "updates.set(key, { row_number: row.row_number, _table: row._table, Email: row.Email, ...u });");
  out['Match reply to outreach row'] = { jsCode: match };
  out['Build summary counts'] = { jsCode: swap(swap(code('Build summary counts'),
    'const rows = $input.all().map(i => i.json);', 'const rows = $input.all().map(i => i.json.r || i.json);'),
    '[1, 2, 3, 4].filter(k =>', '[1, 2, 3, 4, 5].filter(k =>') };
  out['Read all rows'] = { query: `SELECT x AS r FROM public.email_list_rows('${mailbox}') x` };
  out['Read all rows1'] = { query: `SELECT x AS r FROM public.email_list_rows('${mailbox}', true) x` };
  out['Read rows for summary'] = { query: `SELECT x AS r FROM public.email_list_rows('${mailbox}', true) x` };
  out['Re-read row (latest status)'] = { query: "{{ \"SELECT x AS r FROM public.email_list_rows('" + mailbox + "') x WHERE x ->> '_table' = '\" + " + TABLE +
    " + \"' AND x ->> 'row_number' = '\" + (Number($json.row_number) || 0) + \"'\" }}" };
  for (const name of ['Mark row as responded', 'Update follow-up sent date', 'Update main sent status', 'Mark invalid email in sheet']) out[name] = { query: UPDATE_SQL };
  out['Take 100 new contacts'] = { query: box.pool
    ? "{{ \"SELECT public.email_pool_take(\" + (() => { try { const n = Number(JSON.parse($('Read drafts').first().json.drafts).lists.healthcare.perDay); return Number.isInteger(n) && n >= 0 ? n : 100; } catch (e) { return 100; } })() + \") AS added\" }}"
    : 'SELECT 0 AS added' };
  return out;
}

const readDrafts = (mailbox) => ({
  name: 'Read drafts', type: 'n8n-nodes-base.postgres', typeVersion: 2.5, executeOnce: true,
  position: [node('Take 100 new contacts').position[0] - 220, node('Take 100 new contacts').position[1] + 200],
  credentials: node('Take 100 new contacts').credentials,
  parameters: { operation: 'executeQuery', query: `SELECT coalesce((SELECT value FROM public.app_settings WHERE key = 'email_drafts_${mailbox}'), '') AS drafts`, options: {} }
});

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'maria.patch.json'), JSON.stringify({ nodes: patchFor('maria'), readDrafts: readDrafts('maria') }, null, 1));

// ---- the sales@ copy: the whole workflow with this mailbox's lists, sender, tables and credentials ----
// Built from the LIVE Maria workflow after the patch above (4th argument: its get_workflow_details JSON), so it has the
// "Read drafts" node and its connections already. Without SALES_CREDS the mail credentials are left out (never Maria's).
const SALES = {
  from: 'sales@orbitmigrationadvisory.com',
  creds: JSON.parse(process.env.SALES_CREDS || 'null')   // { smtp: {id,name}, imap: {id,name} } once known
};
// The reply classifier knew only healthcare employers; both mailboxes now write to more kinds of organisation.
const OLD_AUDIENCE = 'to Australian healthcare and aged-care employers and their overseas employees/candidates.';
const AUDIENCE = 'to Australian employers and education providers (healthcare, aged care, universities, IT, construction, hospitality) and their overseas employees, candidates and students.';
const liveFile = process.argv[4];
if (liveFile) {
  const live = JSON.parse(fs.readFileSync(liveFile, 'utf8'));
  const sales = JSON.parse(JSON.stringify(live.workflow || live));
  const patch = patchFor('sales');
  for (const n of sales.nodes) {
    if (patch[n.name]) Object.assign(n.parameters, patch[n.name]);
    if (n.name === 'Read drafts') n.parameters.query = readDrafts('sales').parameters.query;
    if (n.name === 'Re-read row (latest status)' || /^Read (all rows|rows for summary)/.test(n.name)) n.parameters.query = n.parameters.query.split("email_list_rows('maria'").join("email_list_rows('sales'");
    if (n.parameters.jsCode) n.parameters.jsCode = n.parameters.jsCode.split('maria@orbitmigrationadvisory.com').join(SALES.from)
      .split("'Maria <").join("'Orbit Migration Advisory <").replace(/Maria \S{1,3} Orbit Migration Advisory/g, 'Orbit Migration Advisory');
    for (const k of ['query', 'fromEmail']) if (typeof n.parameters[k] === 'string') {
      n.parameters[k] = n.parameters[k].split('maria@orbitmigrationadvisory.com').join(SALES.from)
        .split('Maria | Business Development Executive').join('Orbit Migration Advisory')
        .replace(/public\.orbit_(save|upsert)\('email_/g, "public.orbit_$1('sl_email_");
    }
    if (n.name === 'Classify lead (OpenAI)') n.parameters.messages.values[1].content = n.parameters.messages.values[1].content.split(OLD_AUDIENCE).join(AUDIENCE);
    for (const key of ['smtp', 'imap']) if (n.credentials?.[key]) {
      if (SALES.creds?.[key]) n.credentials[key] = SALES.creds[key]; else delete n.credentials[key];
    }
  }
  const left = JSON.stringify(sales.nodes).match(/maria@|'maria'|Maria/g);
  if (left) throw new Error('Maria is still in the sales@ copy: ' + left.join(', '));
  sales.name = 'Email Marketing automation (sales@)';
  fs.writeFileSync(path.join(outDir, 'sales.workflow.json'), JSON.stringify(sales, null, 1));
}
{
  console.log('written', Object.keys(patchFor('maria')).length, 'node changes per mailbox', liveFile ? '+ sales.workflow.json' : '');
}
