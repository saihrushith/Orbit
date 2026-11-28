const { test } = require('node:test');
const assert = require('node:assert/strict');
const { added } = require('../office-workflows/leads-to-ats.nodes.json');
const { jobs } = require('../sheet-sources');
const atsWorkflow = require('../ats-api-workflow.json');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function workflowNode(name) {
  return new AsyncFunction('$', '$input', added.find(node => node.name === name).parameters.jsCode);
}

const atsRow = { row_number: 9, 'Full Name': 'Test Person', PhoneNumber: '+61400111222', Position: 'Working Holiday visa', References: 'Migration Leads' };
const sourceRow = { full_name: 'Test Person', email: 'test@example.com', phone_number: '61400111222', created_time: '2026-11-28' };
const nodeWith = json => ({ isExecuted: true, first: () => ({ json }), all: () => [{ json }] });

test('the generated workflow inserts each distinct source row even if its content is identical', async () => {
  const changes = { visa_417_form: { exists: true, baseline: false, mark: '3', initialize: true, rows: [4, 5].map(id => ({
    ...sourceRow, __pk: id, __hash: 'same', __new: true
  })) } };
  const legacy = { json: { op: 'update', __update: 'row_edit', row_number: 9, 'Full Name': 'Previously handled' } };
  const getNode = name => nodeWith(name === 'Lead changes' ? { changes } : atsRow);
  const mapped = await workflowNode('Map fresh lead rows')(getNode, { all: () => [legacy] });
  assert.deepEqual(mapped.map(item => item.json.op), ['update', 'append', 'append']);
  assert.equal(mapped[1].json.PhoneNumber, atsRow.PhoneNumber);
  const [{ json: result }] = await workflowNode('Write to DB')(getNode, { all: () => mapped });
  assert.equal(result.summary.appended, 2);
  assert.equal(result.summary.updated, 1);
  assert.match(result.sql, /orbit_lead_watermark/);
  assert.match(result.sql, /orbit_seen_mark/);
  assert.match(result.sql, /orbit_lead_processed/);
  assert.equal(jobs.find(job => job.table === 'visa_417_form').keyTable, '');
});

test('generated ATS edit node rejects a different branch and constrains the SQL write', async () => {
  const check = body => ({ table: 'ats', sheet: { tab: 'ATS', headerFor: {} }, user: { email: 'team@example.com', atsScope: 'migration' }, body });
  const run = (row, body) => {
    const plan = atsWorkflow.nodes.find(node => node.name === 'Plan edit').parameters.jsCode;
    return new Function('$', '$json', plan)(() => nodeWith(check(body)), { columns: ['id', 'References', 'Status'], synced: true, row });
  };
  const body = { id: 9, column: 'Status', value: 'Screening', expected: 'Sourced' };
  assert.equal(run({ References: 'Marketing Leads', Status: 'Sourced' }, body)[0].json.ok, false);
  const [{ json }] = run({ References: 'Migration Leads', Status: 'Sourced' }, body);
  assert.equal(json.ok, true);
  assert.match(json.sql, /regexp_replace\(coalesce\(t\."References"/);
  assert.match(json.sql, /!~\*/);
});
