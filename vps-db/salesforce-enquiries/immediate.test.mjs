import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const generator = fileURLToPath(new URL('./build-workflows.mjs', import.meta.url));
const workflow = execFileSync(process.execPath, [generator, 'gateway'], { encoding: 'utf8' });
const programs = Object.fromEntries(workflow.split('\n').flatMap(line => {
  const match = line.match(/^const (\w+)=.*"jsCode":("(?:\\.|[^"\\])*")/);
  return match ? [[match[1], new Function('$json', '$', '$input', JSON.parse(match[2]))]] : [];
}));
const run = (node, input, previous = {}) => programs[node](input, name => ({
  first: () => ({ json: previous[name] })
}), { all: () => [{ json: input }] })[0].json;

const id = 'a0FT100000fcLVGMA2';
const modified = '2026-12-03T06:15:00.000Z';
const crm = { Id: id, LastModifiedDate: modified, Name: 'Before' };

function prepare(row, preflight) {
  const plan = run('planReads', { payload: { row } });
  return run('planWrites', { compositeResponse: [preflight] }, { 'Plan CRM reads': plan });
}
function settle(plan, replies) {
  const out = run('settle', { compositeResponse: replies }, { 'Plan CRM writes': plan });
  const token = out.sql.match(/decode\('([^']+)'/)[1];
  return JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
}

test('uses pending fields to patch the linked record and verifies Salesforce readback', () => {
  const row = { id: 21, salesforce_id: id, sync_state: 'sending', remote_modified: modified,
    values: { Name: 'Before' }, pending_values: { Name: 'Updated' } };
  const plan = prepare(row, { referenceId: 'r0', httpStatusCode: 200, body: crm });
  const [patch, verify] = plan.body.compositeRequest;
  assert.equal(patch.method, 'PATCH');
  assert.equal(patch.url.split('/').at(-1), id);
  assert.deepEqual(patch.body, { Name: 'Updated' });
  assert.equal(patch.httpHeaders['If-Unmodified-Since'], new Date(modified).toUTCString());
  assert.equal(verify.method, 'GET');
  assert(verify.url.includes(id + '?fields='));
  const [saved] = settle(plan, [{ referenceId: 'w0', httpStatusCode: 204 }, {
    referenceId: 'v0', httpStatusCode: 200, body: { ...crm, Name: 'Normalized by Salesforce' }
  }]);
  assert.equal(saved.status, 'synced');
  assert.equal(saved.values.Name, 'Normalized by Salesforce');
});

test('blocks stale updates and stops a rejected Salesforce change from looking synced', () => {
  const row = { id: 21, salesforce_id: id, sync_state: 'sending', remote_modified: modified,
    values: { Name: 'Before' }, pending_values: { Name: 'Updated' } };
  const stale = prepare(row, { referenceId: 'r0', httpStatusCode: 200,
    body: { ...crm, LastModifiedDate: '2026-12-03T07:30:00.000Z' } });
  assert.equal(stale.needsWrite, false);
  assert.equal(settle(stale, [])[0].status, 'conflict');
  const plan = prepare(row, { referenceId: 'r0', httpStatusCode: 200, body: crm });
  assert.deepEqual(settle(plan, [{ referenceId: 'w0', httpStatusCode: 503 }]), []);
  assert.equal(settle(plan, [{ referenceId: 'w0', httpStatusCode: 412 }])[0].status, 'conflict');
  assert.equal(run('status', { payload: { success: true, row: { sync_state: 'conflict', sync_error: 'CRM changed' } } }).payload.success, false);
});

test('creates only once and reads the new record through its composite reference', () => {
  const row = { id: 22, sync_state: 'sending', values: { Name: 'New' } };
  const plan = prepare(row, { referenceId: 'r0', httpStatusCode: 200, body: { totalSize: 0 } });
  assert.deepEqual(plan.body.compositeRequest.map(r => r.method), ['POST', 'GET']);
  assert(plan.body.compositeRequest[1].url.includes('@{w0.id}'));
  const duplicate = prepare(row, { referenceId: 'r0', httpStatusCode: 200, body: { totalSize: 1 } });
  assert.equal(duplicate.needsWrite, false);
});
