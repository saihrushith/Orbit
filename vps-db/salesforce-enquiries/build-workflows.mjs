import { readFile } from 'node:fs/promises';
import { DEFAULT_FIELDS, crmId, fields } from '../../dashboard/src/lib/salesforceEnquiries.js';
import { buildPilot, SOURCE_SHEET, SOURCE_RANGE } from './pilot.mjs';

const org = 'https://orbitstaffing.my.salesforce.com';
const version = '/services/data/v62.0';
const object = version + '/sobjects/SCSCHAMPS__Lead__c';
const crm = ['salesforceOAuth2Api', 'Salesforce account'];
const pg = ['postgres', 'Orbit DB'];
const key = ['httpHeaderAuth', 'Orbit ATS key'];
const google = ['googleSheetsOAuth2Api', 'Google Sheets account'];
const json = JSON.stringify;
const sqlJSON = value => "convert_from(decode('" + Buffer.from(JSON.stringify(value), 'utf8').toString('base64') + "', 'base64'), 'UTF8')::jsonb";
const escapeSoql = term => term.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[%_]/g, '\\$&');
const codeNode = (name, jsCode) => node('code', 2, name, { jsCode });
const query = (name, value) => node('postgres', 2.6, name, { operation: 'executeQuery', query: value, options: {} }, pg);
const http = (name, url, options = {}, credential = crm) => node('httpRequest', 4.2, name, {
  url, authentication: 'predefinedCredentialType', nodeCredentialType: credential[0], options: { timeout: 15_000 }, ...options
}, credential);
const composite = (name) => http(name, org + version + '/composite', {
  method: 'POST', sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.body) }}'
});
function node(type, version, name, parameters, credential, factory = 'node') {
  return { type: 'n8n-nodes-base.' + type, version, name, parameters, credential, factory };
}
const check = (name, leftValue) => node('if', 2.2, name, { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
  conditions: [{ leftValue, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and'
}, options: {} }, null, 'ifElse');

function emit(id, name, defs, path) {
  const lines = Object.entries(defs).map(([variable, config], i) => {
    const cred = config.credential ? ',credentials:{ ' + config.credential[0] + ':newCredential(' + json(config.credential[1]) + ') }' : '';
    return 'const ' + variable + '=' + config.factory + '({type:' + json(config.type) + ',version:' + config.version +
      ',config:{name:' + json(config.name) + ',position:[' + i * 220 + ',0],parameters:' + json(config.parameters) + cred + '}});';
  });
  return "import {workflow,node,trigger,ifElse,newCredential} from '@n8n/workflow-sdk';\n" + lines.join('\n') +
    '\nexport default workflow(' + json(id) + ',' + json(name) +
    ',{executionOrder:"v1",timezone:"Asia/Kolkata",saveDataSuccessExecution:"none",saveDataErrorExecution:"none"})' + path + ';\n';
}

const source = (fn, ...scope) => [...scope.map(pair => 'const ' + pair[0] + '=' + pair[1] + ';'), 'return (' + fn.toString() + ')();'].join('\n');
const literals = Object.entries({ org, version, object, fields: fields.map(field => field.name) }).map(([k, v]) => [k, json(v)]);

function gatewayRequest() {
  const p = $json.body;
  if (p?.op === 'opportunity') {
    const term = typeof p.term === 'string' ? p.term.trim() : '';
    return [{ json: { lookup: true, soql: 'SELECT Id, Name FROM Opportunity__c WHERE Name LIKE \'%' + escapeSoql(term.slice(0, 80)) + '%\' ORDER BY Name LIMIT 20' } }];
  }
  if (p?.op === 'verify_login' && typeof p.email === 'string' && p.email.length <= 254
    && typeof p.password === 'string' && p.password.length <= 200) {
    const args = sqlJSON({ email: p.email, password: p.password });
    return [{ json: { lookup: false, sql: "SELECT jsonb_build_object('success',true,'member',public.orbit_auth_verify_salesforce(value->>'email',value->>'password')) AS payload FROM (VALUES (" + args + ")) request(value)" } }];
  }
  if (p?.op === 'source') return [{ json: { source: true } }];
  if (p?.op === 'list') {
    const before = Number.isSafeInteger(p.before) && p.before > 0 ? p.before : null;
    const sql = "WITH page AS (SELECT id, source_code, salesforce_id, values, revision, sync_state, sync_error FROM public.orbit_salesforce_enquiries " +
      (before ? 'WHERE id < ' + before + ' ' : '') + "ORDER BY id DESC LIMIT 100) " +
      "SELECT jsonb_build_object('success',true,'rows',coalesce(jsonb_agg(to_jsonb(page) ORDER BY id DESC),'[]'::jsonb)," +
      "'nextBefore',CASE WHEN count(*) = 100 THEN min(id) END,'defaultOpportunity'," +
      "(SELECT value FROM public.orbit_salesforce_enquiry_config WHERE key = 'default_opportunity'), 'analytics', (" +
      "SELECT jsonb_build_object('total',count(*), 'synced',count(*) FILTER (WHERE sync_state='synced'), " +
      "'working',count(*) FILTER (WHERE sync_state IN ('pending','sending')), 'review',count(*) FILTER (WHERE sync_state IN ('failed','conflict')), " +
      "'followups',count(*) FILTER (WHERE NULLIF(values->>'FollowupDate_Time__c','')::timestamptz >= now() AND NULLIF(values->>'FollowupDate_Time__c','')::timestamptz < now() + interval '7 days'), " +
      "'statuses',(SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.total DESC,s.label),'[]'::jsonb) FROM (SELECT coalesce(NULLIF(values->>'Status__c',''),'Unspecified') AS label,count(*) AS total FROM public.orbit_salesforce_enquiries GROUP BY 1) s), " +
      "'regions',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.total DESC,r.label),'[]'::jsonb) FROM (SELECT coalesce(NULLIF(values->>'Region__c',''),'Unspecified') AS label,count(*) AS total FROM public.orbit_salesforce_enquiries GROUP BY 1) r)) " +
      "FROM public.orbit_salesforce_enquiries)) AS payload FROM page";
    return [{ json: { lookup: false, sql } }];
  }
  if (p?.op === 'report') {
    // Full rows of what was saved from the dashboard between two India days (every save is in the requests table), or of everything.
    const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? "'" + value + "'::date" : null;
    const from = day(p.from), to = day(p.to);
    const within = p.all === true ? '' : from && to ? "WHERE created_at >= " + from + "::timestamp AT TIME ZONE 'Asia/Kolkata' AND created_at < (" + to + " + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' " : 'WHERE false ';
    const sql = "WITH changed AS (SELECT enquiry_id, max(created_at) AS changed_at, count(*) AS changes FROM public.orbit_salesforce_enquiry_requests " + within + "GROUP BY enquiry_id), " +
      "report AS (SELECT e.id, e.source_code, e.salesforce_id, e.values, e.sync_state, e.sync_error, c.changed_at, coalesce(c.changes, 0) AS changes " +
      "FROM public.orbit_salesforce_enquiries e " + (p.all === true ? 'LEFT JOIN' : 'JOIN') + " changed c ON c.enquiry_id = e.id ORDER BY c.changed_at DESC NULLS LAST, e.id DESC LIMIT 5000) " +
      "SELECT jsonb_build_object('success',true,'rows',coalesce(jsonb_agg(to_jsonb(report) ORDER BY changed_at DESC NULLS LAST, id DESC),'[]'::jsonb)) AS payload FROM report";
    return [{ json: { lookup: false, sql } }];
  }
  if (p?.op === 'save' && p.values && typeof p.values === 'object') {
    return [{ json: { lookup: false, sql: 'SELECT public.orbit_enquiry_save(' + sqlJSON({ ...p, immediate: true }) + ') AS payload' } }];
  }
  return [{ json: { lookup: false, sql: "SELECT '{\"success\":false,\"status\":400,\"error\":\"Invalid request\"}'::jsonb AS payload" } }];
}

function sourceRows() {
  const [head, ...data] = $json.values || [];
  if (!head) return [{ json: { payload: { success: true, rows: [] } } }];
  const index = Object.fromEntries(head.map((name, position) => [name, position]));
  const rows = data.map((row, i) => ({
    id: i + 2,
    code: String(row[index.Code] || '').trim(),
    name: String(row[index.Company] || row[index.Member] || '').trim(),
    contact: String(row[index['Owner(s)']] || '').trim(),
  })).filter(row => row.code || row.name);
  return [{ json: { payload: { success: true, rows } } }];
}

function results() {
  return [{ json: { payload: { success: true, rows: ($json.records || []).map(r => ({ id: r.Id, name: r.Name })) } } }];
}

function saveResponse() {
  const row = $json.payload?.row;
  if (!$json.payload?.success || !row) return [{ json: $json }];
  if (row.sync_state === 'synced') return [{ json: { payload: { success: true, row } } }];
  const rejected = row.sync_state === 'failed' || row.sync_state === 'conflict';
  return [{ json: { payload: { success: false, status: rejected ? 409 : 503, error: row.sync_error ||
    'Salesforce has not confirmed this save. Refresh the enquiry before trying again.' } } }];
}

const gateway = emit('orbit-salesforce-enquiries', 'Orbit Salesforce Data gateway', {
  request: node('webhook', 2.1, 'Salesforce Data request', { httpMethod: 'POST', path: 'orbit-salesforce-enquiries', authentication: 'headerAuth', responseMode: 'responseNode', options: {} }, key, 'trigger'),
  plan: codeNode('Plan portal request', source(gatewayRequest, ['sqlJSON', sqlJSON.toString()], ['escapeSoql', escapeSoql.toString()])),
  sourceOnly: check('Is source sheet', '={{ $json.source === true }}'),
  sheet: http('List Sheet1 source enquiries', 'https://sheets.googleapis.com/v4/spreadsheets/' + SOURCE_SHEET + '/values/Sheet1%21A1%3AI1000', {}, google),
  sourceOutput: codeNode('Shape Sheet1 enquiries', source(sourceRows)),
  lookup: check('Is Opportunity search', '={{ $json.lookup }}'),
  opportunity: http('Find Opportunities', org + version + '/query', { sendQuery: true, queryParameters: { parameters: [{ name: 'q', value: '={{ $json.soql }}' }] } }),
  shape: codeNode('Shape Opportunities', source(results)),
  db: query('Read or queue enquiry', '={{ $json.sql }}'),
  owned: check('Claimed immediate save', '={{ $json.payload?.claimed === true }}'),
  planReads: codeNode('Plan CRM reads', source(planRead, ...literals, ['immediate', 'true'])),
  readCRM: composite('Read current Salesforce enquiry'),
  planWrites: codeNode('Plan CRM writes', source(planWrite, ...literals, ['immediate', 'true'])),
  needsWrite: check('Ready to write to Salesforce', '={{ $json.needsWrite }}'),
  writeCRM: composite('Write and verify Salesforce enquiry'),
  settle: codeNode('Prepare immediate sync results', source(applyWrites, ...literals, ['sqlJSON', sqlJSON.toString()], ['immediate', 'true'])),
  record: query('Save confirmed Salesforce result', '={{ $json.sql }}'),
  finalRead: query('Read saved enquiry from PostgreSQL', `={{ "SELECT jsonb_build_object('success',true,'row',to_jsonb(e) - 'pending_values') AS payload FROM public.orbit_salesforce_enquiries e WHERE e.id = " + Number($('Read or queue enquiry').first().json.payload.row.id) }}`),
  status: codeNode('Return confirmed save status', source(saveResponse)),
  reply: node('respondToWebhook', 1.4, 'Return enquiry result', {
    respondWith: 'json', responseBody: '={{ JSON.stringify($json.payload) }}', options: { responseCode: '={{ $json.payload.status || 200 }}' }
  })
}, `.add(request.to(plan.to(sourceOnly.onTrue(sheet.to(sourceOutput.to(reply))).onFalse(
  lookup.onTrue(opportunity.to(shape.to(reply))).onFalse(
    db.to(owned.onTrue(planReads.to(readCRM.to(planWrites.to(
      needsWrite.onTrue(writeCRM.to(settle.to(record.to(finalRead.to(status.to(reply)))))).onFalse(settle)
    )))).onFalse(status))
  )
))))`);

const takeSql = `WITH picked AS (
  SELECT id FROM public.orbit_salesforce_enquiries WHERE sync_state = 'pending'
  ORDER BY id LIMIT 5 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE public.orbit_salesforce_enquiries SET sync_state = 'sending', updated_at = now()
  WHERE id IN (SELECT id FROM picked) RETURNING *
)
SELECT * FROM claimed
UNION ALL SELECT * FROM (
  SELECT * FROM public.orbit_salesforce_enquiries WHERE sync_state = 'synced'
  ORDER BY checked_at NULLS FIRST, id LIMIT 15
) linked`;

function planRead() {
  const rows = immediate ? [$json.payload.row].map(row => ({ ...row, values: row.pending_values || row.values }))
    : $input.all().map(item => item.json);
  const keys = ['Id', 'LastModifiedDate', ...fields].join(',');
  const quoted = value => "'" + String(value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  const requests = rows.map((row, index) => {
    const referenceId = 'r' + index;
    if (row.salesforce_id) {
      return { method: 'GET', referenceId, url: object + '/' + row.salesforce_id + '?fields=' + encodeURIComponent(keys) };
    }
    const q = 'SELECT ' + keys + ' FROM SCSCHAMPS__Lead__c WHERE Name = ' + quoted(row.values.Name) +
      ' AND Opportunity_Name__c = ' + quoted(row.values.Opportunity_Name__c) +
      ' AND SCSCHAMPS__Email__c = ' + quoted(row.values.SCSCHAMPS__Email__c) + ' LIMIT 2';
    return { method: 'GET', referenceId, url: version + '/query?q=' + encodeURIComponent(q) };
  });
  return rows.length ? [{ json: { rows, body: { allOrNone: false, compositeRequest: requests } } }] : [];
}

function planWrite() {
  const rows = $('Plan CRM reads').first().json.rows;
  const read = new Map(($json.compositeResponse || []).map(response => [response.referenceId, response]));
  const changes = [], requests = [], pending = [];
  const pull = (row, remote, status) => ({
    id: row.id, status, salesforceId: remote.Id, modified: remote.LastModifiedDate,
    values: Object.fromEntries(fields.map(key => [key, remote[key] ?? null]))
  });
  for (const [index, row] of rows.entries()) {
    const result = read.get('r' + index);
    if (result?.httpStatusCode !== 200) {
      if (row.sync_state === 'sending') changes.push({ id: row.id, status: 'failed', error: 'Salesforce could not verify this record before saving.' });
      continue;
    }
    if (row.sync_state === 'synced') {
      changes.push(pull(row, result.body, 'pull'));
      continue;
    }
    if (row.salesforce_id && row.remote_modified && Date.parse(row.remote_modified) !== Date.parse(result.body.LastModifiedDate)) {
      changes.push({ ...pull(row, result.body, 'conflict'), error: 'The enquiry changed in Salesforce. Reopen it to review the latest fields before retrying.' });
      continue;
    }
    if (!row.salesforce_id && result.body.totalSize) {
      changes.push({ id: row.id, status: 'conflict', error: 'An enquiry with this name, Opportunity and email already exists in Salesforce.' });
      continue;
    }
    const request = { method: row.salesforce_id ? 'PATCH' : 'POST', url: object + (row.salesforce_id ? '/' + row.salesforce_id : ''),
      referenceId: 'w' + index, body: row.values };
    if (row.salesforce_id && result.body.LastModifiedDate) request.httpHeaders = { 'If-Unmodified-Since': new Date(result.body.LastModifiedDate).toUTCString() };
    requests.push(request);
    if (immediate) {
      const target = row.salesforce_id || '@{' + request.referenceId + '.id}';
      requests.push({ method: 'GET', referenceId: 'v' + index,
        url: object + '/' + target + '?fields=' + encodeURIComponent(['Id', 'LastModifiedDate', ...fields].join(',')) });
    }
    pending.push({ id: row.id, salesforceId: row.salesforce_id, referenceId: request.referenceId });
  }
  return [{ json: { changes, pending, needsWrite: requests.length > 0, body: { allOrNone: false, compositeRequest: requests } } }];
}

function applyWrites() {
  const plan = $('Plan CRM writes').first().json;
  const replies = new Map(($json.compositeResponse || []).map(result => [result.referenceId, result]));
  for (const row of plan.pending) {
    const reply = replies.get(row.referenceId);
    if (!reply) continue;
    const status = reply.httpStatusCode;
    const salesforceId = row.salesforceId || reply.body?.id;
    const verified = immediate && replies.get('v' + row.referenceId.slice(1));
    const isVerified = verified?.httpStatusCode === 200 && verified.body.Id === salesforceId;
    if (status >= 200 && status < 300 && salesforceId) {
      if (isVerified) {
        plan.changes.push({ id: row.id, status: 'synced', salesforceId, modified: verified.body.LastModifiedDate,
          values: Object.fromEntries(fields.map(key => [key, verified.body[key] ?? null])) });
      } else plan.changes.push({ id: row.id, status: 'accepted', salesforceId });
    }
    else if (status >= 400 && status < 500 && status !== 429) plan.changes.push({
      id: row.id, status: status === 412 ? 'conflict' : 'failed',
      ...(status === 412 && isVerified ? { modified: verified.body.LastModifiedDate,
        values: Object.fromEntries(fields.map(key => [key, verified.body[key] ?? null])) } : {}),
      error: 'Salesforce rejected the save (' + (reply.body?.[0]?.errorCode || status) + ').'
    });
    // Ambiguous results leave the row in "sending" for review to prevent a duplicate create.
  }
  return [{ json: { sql: 'SELECT count(public.orbit_enquiry_sync_result(value)) AS applied FROM jsonb_array_elements(' + sqlJSON(plan.changes) + ')' } }];
}

const sync = emit('orbit-salesforce-sync', 'Orbit Salesforce Enquiries sync', {
  schedule: node('scheduleTrigger', 1.2, 'Every minute', { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } }, null, 'trigger'),
  claim: query('Claim queued and linked enquiries', takeSql),
  plan: codeNode('Plan CRM reads', source(planRead, ...literals, ['immediate', 'false'])),
  read: composite('Read Salesforce records'),
  writePlan: codeNode('Plan CRM writes', source(planWrite, ...literals, ['immediate', 'false'])),
  needsWrite: check('Enquiries to send', '={{ $json.needsWrite }}'),
  write: composite('Apply Salesforce creates and edits'),
  settle: codeNode('Prepare sync results', source(applyWrites, ['sqlJSON', sqlJSON.toString()], ['immediate', 'false'])),
  db: query('Save verified sync result', '={{ $json.sql }}')
}, '.add(schedule.to(claim.to(plan.to(read.to(writePlan.to(needsWrite.onTrue(write.to(settle.to(db))).onFalse(settle.to(db))))))))');

const migration = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
const bootstrap = emit('orbit-salesforce-bootstrap', 'Orbit Salesforce Enquiries database setup', {
  manual: node('manualTrigger', 1, 'Create enquiry tables', {}, null, 'trigger'),
  db: query('Initialize Salesforce Enquiries schema', migration)
}, '.add(manual.to(db))');

function pilotRows() {
  const config = $('Read approved defaults').first().json;
  const rows = buildPilot($json.values, config.opportunity?.id, config.email_policy);
  return [{ json: { sql: 'WITH ins AS (INSERT INTO public.orbit_salesforce_enquiries(source_code, values) ' +
    "SELECT item->>'code',item->'values' FROM jsonb_array_elements(" + sqlJSON(rows) + ') item ON CONFLICT(source_code) DO NOTHING RETURNING source_code) ' +
    'SELECT count(*)::int AS staged FROM ins' } }];
}

const pilotPath = 'https://sheets.googleapis.com/v4/spreadsheets/' + SOURCE_SHEET + '/values/' + encodeURIComponent(SOURCE_RANGE);
const pilot = emit('orbit-salesforce-pilot', 'Orbit Salesforce first five enquiries', {
  manual: node('manualTrigger', 1, 'Stage approved five enquiries', {}, null, 'trigger'),
  config: query('Read approved defaults', "SELECT (SELECT value FROM public.orbit_salesforce_enquiry_config WHERE key='default_opportunity') AS opportunity,(SELECT value #>> '{}' FROM public.orbit_salesforce_enquiry_config WHERE key='pilot_email_policy') AS email_policy"),
  sheets: http('Read reviewed Sheet rows only', pilotPath, {}, google),
  plan: codeNode('Check exact five reviewed rows', source(pilotRows, ['buildPilot', buildPilot.toString()], ['crmId', crmId.toString()], ['DEFAULT_FIELDS', json(DEFAULT_FIELDS)],
    ['EXPECTED_CODES', json(['CAN-04', 'AUK-09', 'NLD-01', 'AUK-10', 'MBH-01'])],
    ['columns', json(['Code', 'Member', 'Company', 'Owner(s)', 'Main Contact (FOH)', 'Owners Email', 'Address'])],
    ['email', '/^[^\\s@;,]+@[^\\s@;,]+\\.[^\\s@;,]+$/'], ['sqlJSON', sqlJSON.toString()])),
  db: query('Stage no more than five enquiries', '={{ $json.sql }}')
}, '.add(manual.to(config.to(sheets.to(plan.to(db)))))');

const workflow = { bootstrap, gateway, sync, pilot }[process.argv[2]];
if (!workflow) throw new Error('Choose bootstrap, gateway, sync or pilot.');
process.stdout.write(workflow);
