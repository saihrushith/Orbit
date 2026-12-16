import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { RequestError } from './errors.mjs';

const require = createRequire(import.meta.url);
const { nodes } = require('../ats-api-workflow.json');

const planNames = [
  'Check request', 'Tables SQL', 'Load SQL', 'Version SQL', 'View SQL',
  'Delete SQL', 'Edit SQL', 'Plan edit', 'Check sheet row', 'Columns SQL',
  'Plan new row', 'Check header', 'New row SQL',
];
// Use only the named SQL planners from the checked-in ATS source. HTTP, routing,
// responses and database transactions are handled here, without an n8n runtime.
const planners = new Map(planNames.map(name => {
  const source = name === 'Check request'
    ? readFileSync(new URL('../check-request.sheets-api.js', import.meta.url), 'utf8')
    : nodes.find(node => node.name === name)?.parameters?.jsCode;
  if (!source) throw new Error('Missing ATS planner: ' + name);
  return [name, new Function('$json', '$', source)];
}));

function plan(name, json, dependencies = {}) {
  const previous = node => ({ first: () => ({ json: dependencies[node] }) });
  return planners.get(name)(json, previous)[0].json;
}

function prepare(body) {
  const { user, table = 'ats', action } = body;
  if (!user || typeof user.id !== 'string' || !user.id || typeof user.email !== 'string' || !user.email ||
      typeof table !== 'string' || !/^[a-z0-9_]{1,63}$/.test(table)) {
    throw new RequestError(400, 'Invalid ATS request');
  }
  let request;
  try {
    request = plan('Check request', { body });
  } catch (error) {
    throw new RequestError(400, error.message);
  }
  if (action === 'update' && (!Number.isSafeInteger(body.id) || body.id < 2 ||
      typeof body.column !== 'string' || typeof body.value !== 'string' || typeof (body.expected ?? '') !== 'string')) {
    throw new RequestError(400, 'Invalid cell edit');
  }
  if (action === 'append' && (!Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > 2_000 ||
      body.rows.some(row => !row || typeof row !== 'object' || Array.isArray(row) || Object.values(row).some(value => typeof value !== 'string')))) {
    throw new RequestError(400, 'Invalid rows');
  }
  if (action === 'delete' && (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 1_000 ||
      body.ids.some(id => !Number.isSafeInteger(id) || id < 2))) {
    throw new RequestError(400, 'Invalid rows');
  }
  return request;
}

async function first(db, sql) {
  const { rows } = await db.query(sql);
  return rows[0];
}

function confirmed(result) {
  if (!result?.ok) throw new RequestError(409, result?.error || 'The row changed. Refresh and try again.');
  return result;
}

async function edit(db, sheets, request) {
  const checked = { 'Check request': request };
  const row = await first(db, plan('Edit SQL', {}, checked).sql);
  let editPlan = confirmed(plan('Plan edit', row, checked));
  if (!editPlan.synced) {
    if (!sheets) throw new RequestError(424, 'This tab writes to Google Sheets first.', 'SHEETS_FIRST');
    const live = await sheets('GET', editPlan.url);
    editPlan = confirmed(plan('Check sheet row', live, { ...checked, 'Plan edit': editPlan }));
    await sheets('PUT', editPlan.url, editPlan.payload);
  }
  const result = confirmed(await first(db, editPlan.sql));
  return { success: true, row: result.row };
}

async function append(db, sheets, request) {
  const checked = { 'Check request': request };
  const columns = await first(db, plan('Columns SQL', {}, checked).sql);
  if (!columns?.columns?.length) throw new RequestError(400, 'Unknown sheet');
  let addPlan = confirmed(plan('Plan new row', columns, checked));
  if (!addPlan.synced) {
    if (!sheets) throw new RequestError(424, 'This tab writes to Google Sheets first.', 'SHEETS_FIRST');
    const dependencies = { ...checked, 'Plan new row': addPlan };
    const header = await sheets('GET', addPlan.url);
    const write = confirmed(plan('Check header', header, dependencies));
    const added = await sheets('POST', write.url, write.payload);
    addPlan = plan('New row SQL', added, dependencies);
  }
  const result = await first(db, addPlan.sql);
  return { success: true, added: result.added, merged: result.merged || 0, firstRow: result.first_row, lastRow: result.last_row };
}

async function inSheetTransaction(pool, table, operation) {
  const db = await pool.connect();
  let discard = false;
  try {
    await db.query('BEGIN');
    // Serialize dashboard writes to the same table, including append/dedup and Sheet-first changes.
    await db.query("SELECT pg_advisory_xact_lock(hashtext('orbit_direct_ats'), hashtext($1))", [table]);
    const result = await operation(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    db.release(discard);
  }
}

const lists = new Map([
  ['maria', ['email_contacts', 'email_universities', 'email_teaching', 'email_contacts_all', 'email_contacts_completed']],
  ['sales', ['sl_it_companies', 'sl_construction', 'sl_hospitality', 'sl_completed']],
]);

export async function runAts(pool, sheets, body, outreachOnly = false) {
  const request = prepare(body);
  if (outreachOnly) {
    if (request.action === 'tables' && lists.has(body.outreach)) {
      request.sheets = request.sheets.filter(s => lists.get(body.outreach).includes(s.table));
    } else if (request.action === 'tables' || (![...lists.values()].flat().includes(request.table) &&
               !/^el_[ms]_[a-z0-9_]{1,30}$/.test(request.table))) {
      throw new RequestError(403, 'Unknown outreach sheet');
    }
  }
  const checked = { 'Check request': request };
  switch (request.action) {
    case 'tables': {
      const { sql, labels } = plan('Tables SQL', {}, checked);
      const result = await first(pool, sql);
      return { success: true, ...result, tables: result.tables.map(row => ({ ...row, label: labels[row.table_name] })) };
    }
    case 'load':
    case 'version': {
      const name = request.action === 'load' ? 'Load SQL' : 'Version SQL';
      return { success: true, ...await first(pool, plan(name, {}, checked).sql) };
    }
    case 'saveView':
      await first(pool, plan('View SQL', {}, checked).sql);
      return { success: true };
    case 'update':
      return inSheetTransaction(pool, request.table, db => edit(db, sheets, request));
    case 'append':
      return inSheetTransaction(pool, request.table, db => append(db, sheets, request));
    case 'delete': {
      const result = await inSheetTransaction(pool, request.table, db => first(db, plan('Delete SQL', {}, checked).sql));
      if (!result.synced) throw new RequestError(400, 'Rows can only be deleted from sheets that are in two-way sync.');
      return { success: true, deleted: result.deleted };
    }
    default:
      throw new RequestError(400, 'Unknown action');
  }
}
