import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import test from 'node:test';
import pg from 'pg';
import { createOrbitServer } from './server.mjs';
import { RequestError } from './errors.mjs';
import authHandler from '../../dashboard/api/auth.js';
import atsHandler from '../../dashboard/api/ats.js';
import tasksHandler from '../../dashboard/api/tasks.js';
import dbHandler from '../../dashboard/api/db.js';
import salesBoardHandler from '../../dashboard/api/sales-board.js';

const key = 'fixture-direct-database-key-000000000000';
const password = 'fixture-test-password';
const email = 'db-fixture@example.invalid';
const user = { id: 'fixture', email, name: 'Database Fixture' };
const connectionString = process.env.ORBIT_TEST_DATABASE_URL;

async function listen(server, t) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return 'http://127.0.0.1:' + server.address().port;
}

async function post(base, path, body, token) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

test('rejects unauthorized, malformed and unknown HTTP requests', async t => {
  const server = createOrbitServer({ key, pool: { query: async () => assert.fail('Unexpected query') } });
  const base = await listen(server, t);
  assert.equal((await post(base, '/data', {}, 'wrong')).status, 401);
  assert.equal((await post(base, '/data', [], key)).status, 400);
  assert.equal((await post(base, '/data', { op: 'arbitrary_sql' }, key)).status, 400);
  assert.equal((await post(base, '/ats', { action: 'load', table: 'constructor', user }, key)).status, 400);
  assert.equal((await post(base, '/content', { action: 'update', id: 2, changes: { constructor: 'x' } }, key)).status, 400);
  assert.equal((await post(base, '/missing', {}, key)).status, 404);
});

test('dashboard reads and writes through HTTP to PostgreSQL without n8n', { skip: !connectionString }, async t => {
  const pool = new pg.Pool({ connectionString });
  t.after(() => pool.end());
  const { rows: [fixture] } = await pool.query("SELECT current_database() AS name, to_regclass('public.ats') AS ats");
  assert.equal(fixture.name, 'orbit_test', 'Use a disposable database named orbit_test');
  assert.equal(fixture.ats, null, 'Use an empty test database');
  for (const name of ['schema.sql', 'data-api/tables.sql', 'data-api/functions.sql', 'data-api/sales-tasks.sql', 'data-api/customers-followup.sql', 'data-api/lead-followups.sql']) {
    await pool.query(await readFile(new URL('../' + name, import.meta.url), 'utf8'));
  }
  const workflow = JSON.parse(await readFile(new URL('../ats-api-workflow.json', import.meta.url), 'utf8'));
  await pool.query(workflow.nodes.find(node => node.name === 'Ensure support tables').parameters.query);
  await pool.query(`
    ALTER TABLE ats DROP COLUMN created_at, DROP COLUMN updated_at;
    DROP TRIGGER ats_updated_at ON ats;
    ALTER TABLE ats ADD COLUMN _orbit_id text DEFAULT gen_random_uuid()::text;
    ALTER TABLE ats ADD COLUMN "Lead Status" text, ADD COLUMN "Top Priority" text;

    ALTER TABLE ats ADD COLUMN "Assigned To" text, ADD COLUMN "Category" text, ADD COLUMN "Lead Relevancy" text,
      ADD COLUMN "Qualified Lead" text, ADD COLUMN "Sales Qualified Lead" text;
    ALTER TABLE ats ALTER COLUMN id RESTART WITH 2;
    CREATE TABLE content_items (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text NOT NULL,
      title text, body text, status text, stage text, post_at timestamptz,
      error text, updated_at timestamptz DEFAULT now()
    );
    CREATE TABLE sl_it_companies (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "Company Name" text,
      _orbit_id text DEFAULT gen_random_uuid()::text);
    CREATE TABLE sl_hospitality (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE sl_construction (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE sl_completed (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE email_universities (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE marketing_organic_leads (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE annie_leads (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE durgaprasad_leads (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE working_holiday_417 (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE skilled_migration (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE organic_form_leads (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE visa_417_form (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE au_candidates_form (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE email_contacts_all (LIKE sl_it_companies INCLUDING ALL);
    CREATE TABLE email_contacts_completed (LIKE sl_it_companies INCLUDING ALL);
    DROP TABLE email_summary;
    CREATE TABLE email_summary (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "Date" text, "Note" text);
    INSERT INTO email_summary OVERRIDING SYSTEM VALUE VALUES (2, '01/12/2026', 'Before');
    INSERT INTO team_members (email, name, role, status, is_active, password_hash)
      VALUES ('db-fixture@example.invalid', 'Database Fixture', 'admin', 'approved', true, crypt('fixture-test-password', gen_salt('bf')));
  `);
  const sheetCalls = [];
  let failSheetWrite = false;
  let liveNote = 'Before';
  const sheets = async (method, url, payload) => {
    sheetCalls.push(method);
    if (method === 'GET') {
      return url.includes('batchGet')
        ? { valueRanges: [{ values: [['Date', 'Note']] }, { values: [['01/12/2026', liveNote]] }] }
        : { values: [['Date', 'Note']] };
    }
    if (failSheetWrite) throw new RequestError(502, 'Fixture Sheets write failure');
    if (method === 'PUT') {
      liveNote = payload.values[0][0];
      return {};
    }
    assert.deepEqual(payload.values, [['02/12/2026', 'New']]);
    return { updates: { updatedRange: 'Summary!A3:B3' } };
  };
  const direct = await listen(createOrbitServer({ key, pool, sheets }), t);
  const routes = new Map([
    ['/api/auth', authHandler], ['/api/db', dbHandler], ['/api/ats', atsHandler], ['/api/sales-board', salesBoardHandler], ['/api/tasks', tasksHandler],
  ]);
  const oldEnv = Object.fromEntries(['ORBIT_DIRECT_DB_URL', 'ORBIT_DIRECT_DB_KEY', 'ORBIT_AUTH_SECRET'].map(k => [k, process.env[k]]));
  Object.assign(process.env, { ORBIT_DIRECT_DB_URL: direct, ORBIT_DIRECT_DB_KEY: key, ORBIT_AUTH_SECRET: key });
  t.after(() => {
    for (const [name, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const dashboard = await listen(createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    req.body = JSON.parse(Buffer.concat(chunks));
    res.status = code => { res.statusCode = code; return res; };
    res.json = body => res.end(JSON.stringify(body));
    await routes.get(req.url)(req, res);
  }), t);
  assert.equal((await fetch(direct + '/health')).status, 200);
  const login = await post(dashboard, '/api/auth', { action: 'login', email, password });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const token = login.body.session.access_token;
  const invoke = (path, body) => post(dashboard, path, body, token);
  const lead = { 'Full Name': 'Test Lead', PhoneNumber: '+61400000001', Position: 'Visitor Visa', References: 'Migration Leads' };
  const save = await invoke('/api/ats', { action: 'append', rows: [lead] });
  assert.equal(save.status, 200, JSON.stringify(save.body));
  assert.equal(save.body.added, 1);
  const tables = await invoke('/api/ats', { action: 'tables' });
  assert.equal(tables.status, 200, JSON.stringify(tables.body));
  assert(tables.body.tables.some(row => row.table_name === 'sl_it_companies'));
  const list = await invoke('/api/ats', { action: 'load' });
  const [row] = list.body.rows;
  assert.equal(row['Full Name'], 'Test Lead');
  assert.equal('_orbit_id' in row, false);
  const version = await invoke('/api/ats', { action: 'version' });
  assert.equal(version.body.version, list.body.version);

  const updates = await Promise.all(['First', 'Second'].map(value => invoke('/api/ats', {
    action: 'update', id: row.id, column: 'Latest Comments', expected: '', value,
  })));
  assert.deepEqual(updates.map(r => r.status).sort(), [200, 409]);
  const updateHistory = await pool.query("SELECT new_value FROM ats_edit_log WHERE action = 'edit'");
  assert.equal(updateHistory.rowCount, 1);
  assert.equal((await invoke('/api/ats', { action: 'update', id: row.id, column: 'Lead Status', value: 'Qualified Lead' })).status, 200);
  const [duplicate, duplicateAgain] = await Promise.all([1, 2].map(() => invoke('/api/ats', { action: 'append', rows: [lead] })));
  assert.deepEqual([duplicate.body.merged, duplicateAgain.body.merged], [1, 1]);
  assert.equal((await invoke('/api/ats', { action: 'saveView', view: { filters: ['example'] } })).status, 200);
  assert.deepEqual((await invoke('/api/ats', { action: 'load' })).body.view, { filters: ['example'] });

  const db = request => invoke('/api/db', { request });
  const setting = { op: 'upsert', table: 'app_settings', onConflict: 'key', values: { key: 'fixture', value: 'hello' } };
  assert.equal((await db(setting)).status, 200);
  assert.equal((await db({ op: 'select', table: 'app_settings', filters: [{ col: 'key', op: 'eq', value: 'fixture' }] })).body.data.rows[0].value, 'hello');
  assert.equal((await db({ op: 'select', table: 'team_members', columns: 'password_hash' })).status, 400);

  await pool.query("INSERT INTO content_items (id,kind,title,status,stage,body) OVERRIDING SYSTEM VALUE VALUES (10,'post','Idea','Ready','idea','Draft'), (11,'blog','Blog idea','Waiting for approval','idea','Blog body')");
  const content = body => invoke('/api/sales-board', { action: 'content', ...body });
  assert.equal((await content({ op: 'list', which: 'social' })).body.rows.length, 1);
  const approved = await content({ op: 'approve', row: 10, postAt: '2099-01-01T12:00:00Z' });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal((await content({ op: 'approve', row: 10, postAt: '2099-01-01T12:00:00Z' })).status, 409);
  assert.equal((await content({ op: 'reject', row: 11 })).status, 200);
  assert.equal((await content({ op: 'list', which: 'blogs' })).body.rows.length, 0);

  const created = await content({ op: 'create', which: 'blogs', values: { Title: 'Example', Status: 'New' } });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const blogId = (await content({ op: 'list', which: 'blogs' })).body.rows[0].row;
  assert.equal((await content({ op: 'update', which: 'blogs', row: blogId, expectStatus: 'New', changes: { Title: 'Updated example' } })).status, 200);
  assert.equal((await content({ op: 'list', which: 'blogs' })).body.rows[0].Title, 'Updated example');

  await pool.query("INSERT INTO lead_tasks (lead_id,owner,pool,state) VALUES ($1,'Deeksha','new','active')", [row.id]);
  const current = updates.find(update => update.status === 200).body.row['Latest Comments'];
  const comment = await invoke('/api/tasks', { action: 'save', leadId: row.id, kind: 'dead', text: 'Fixture outcome', current });
  assert.equal(comment.status, 200, JSON.stringify(comment.body));
  assert.equal(comment.body.task.closed_reason, 'dead');
  const queue = await invoke('/api/tasks', { action: 'marketingList' });
  assert.equal(queue.body.rows[0].reason, 'Dead lead');
  const review = await invoke('/api/tasks', { action: 'marketingReview', leadId: row.id, operation: 'verify', note: 'Fixture review' });
  assert.equal(review.status, 200, JSON.stringify(review.body));
  assert.equal((await invoke('/api/tasks', { action: 'marketingList' })).body.rows[0].bucket, 'reviewed');

  const noGoogle = await listen(createOrbitServer({ key, pool, sheets: null }), t);
  const legacy = { action: 'update', table: 'email_summary', id: 2, column: 'Note', expected: 'Before', value: 'After', user };
  const delegation = await post(noGoogle, '/ats', legacy, key);
  assert.equal(delegation.status, 424);
  assert.equal(delegation.body.code, 'SHEETS_FIRST');
  assert.equal((await pool.query('SELECT "Note" FROM email_summary WHERE id = 2')).rows[0].Note, 'Before');
  failSheetWrite = true;
  assert.equal((await post(direct, '/ats', legacy, key)).status, 502);
  assert.equal((await pool.query('SELECT "Note" FROM email_summary WHERE id = 2')).rows[0].Note, 'Before');
  failSheetWrite = false;
  assert.equal((await post(direct, '/ats', legacy, key)).status, 200);
  assert.equal((await pool.query('SELECT "Note" FROM email_summary WHERE id = 2')).rows[0].Note, 'After');
  assert.equal((await post(direct, '/ats', legacy, key)).status, 409);
  const sheetAdd = await post(direct, '/ats', { action: 'append', table: 'email_summary', rows: [{ Date: '02/12/2026', Note: 'New' }], user }, key);
  assert.equal(sheetAdd.status, 200, JSON.stringify(sheetAdd.body));
  assert.equal(sheetAdd.body.firstRow, 3);
  assert.deepEqual(sheetCalls, ['GET', 'PUT', 'GET', 'PUT', 'GET', 'GET', 'POST']);
  assert.equal((await post(direct, '/ats', { action: 'delete', ids: [2], table: 'email_summary', user }, key)).status, 400);
  const removed = await invoke('/api/ats', { action: 'delete', ids: [row.id] });
  assert.equal(removed.body.deleted, 1);
  assert.equal((await pool.query("SELECT 1 FROM ats_edit_log WHERE action = 'delete'")).rowCount, 1);
});

test('outreach instance limits the API and directory to marketing tables', async t => {
  const pool = { query: async sql => {
    assert.match(sql, /email_teaching|el_s_pilot/);
    assert.doesNotMatch(sql, /sl_it_companies|public\."ats"/);
    return { rows: [{ tables: [] }] };
  }};
  const base = await listen(createOrbitServer({ key, pool, outreachOnly: true }), t);
  assert.equal((await post(base, '/data', {}, key)).status, 404);
  assert.equal((await post(base, '/ats', { action: 'load', table: 'ats', user }, key)).status, 403);
  assert.equal((await post(base, '/ats', { action: 'tables', user }, key)).status, 403);
  assert.equal((await post(base, '/ats', { action: 'tables', outreach: 'maria', user }, key)).status, 200);
  assert.equal((await post(base, '/ats', { action: 'version', table: 'el_s_pilot', user }, key)).status, 200);
});
