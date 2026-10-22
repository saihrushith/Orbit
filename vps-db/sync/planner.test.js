// Run with: node --test vps-db/sync
const test = require('node:test');
const assert = require('node:assert/strict');
const { planSync } = require('./planner');

const COLUMNS = ['Full Name', 'PhoneNumber', 'Position', 'Status'];
const COL_INDEX = { 'Full Name': 0, PhoneNumber: 1, Position: 2, Status: 3 };
let counter = 0;
const newOid = () => 'new' + (++counter);
const row = (name, phone, position, status, oid = '') => [name, phone, position, status, oid];
const dbRow = (oid, name, phone, position, status) => ({ _orbit_id: oid, 'Full Name': name, PhoneNumber: phone, Position: position, Status: status });
const vals = (name, phone, position, status) => ({ 'Full Name': name, PhoneNumber: phone, Position: position, Status: status });
const plan = (rows, dbRows, base) => planSync({ table: 'ats', columns: COLUMNS, colIndex: COL_INDEX, oidIndex: 4, rows, dbRows, base, newOid });

test('nothing changed: nothing to do', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Sourced', 'a')], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')],
    { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual([r.dbInsert, r.dbUpdate, r.dbDelete, r.cellWrites, r.deleteRows, r.appendRows], [[], [], [], [], [], []]);
});

test('a cell edited in the sheet goes to the database', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Placed', 'a')], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')],
    { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbUpdate, [{ oid: 'a', set: { Status: 'Placed' } }]);
  assert.deepEqual(r.cellWrites, []);
});

test('a cell edited in the database is written to just that sheet cell', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Sourced', 'a')], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Interview')],
    { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.cellWrites, [{ row: 2, col: 3, value: 'Interview' }]);
  assert.deepEqual(r.dbUpdate, []);
});

test('different cells edited on each side are both kept', () => {
  const r = plan([row('Asha K', '61400000001', 'Nurse', 'Sourced', 'a')], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Placed')],
    { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbUpdate, [{ oid: 'a', set: { 'Full Name': 'Asha K' } }]);
  assert.deepEqual(r.cellWrites, [{ row: 2, col: 3, value: 'Placed' }]);
  assert.deepEqual(r.newBase.a, vals('Asha K', '61400000001', 'Nurse', 'Placed'));
});

test('the same cell edited on both sides: the sheet wins and the database value is reported', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Rejected', 'a')], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Placed')],
    { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbUpdate, [{ oid: 'a', set: { Status: 'Rejected' } }]);
  assert.deepEqual(r.conflicts, [{ oid: 'a', column: 'Status', sheet: 'Rejected', db: 'Placed' }]);
});

test('a new sheet row gets an ID written next to it and is added to the database', () => {
  const r = plan([row('Ben', '61400000002', 'Driver', 'Sourced')], [], {});
  assert.deepEqual(r.dbInsert.map(x => x.values['Full Name']), ['Ben']);
  assert.equal(r.cellWrites.length, 1);
  assert.deepEqual({ row: r.cellWrites[0].row, col: r.cellWrites[0].col }, { row: 2, col: 4 });
});

test('a new sheet row duplicating an existing candidate is merged into it, not added twice', () => {
  const r = plan([
    row('Asha', '61400000001', 'Nurse', 'Sourced', 'a'),
    row('', '+61 400 000 001', 'nurse', 'Screening'),
  ], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')], { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbInsert, []);
  assert.deepEqual(r.dbUpdate, [{ oid: 'a', set: { PhoneNumber: '+61 400 000 001', Position: 'nurse', Status: 'Screening' } }]);
  assert.deepEqual(r.deleteRows, [3]);
  assert.equal(r.merged.length, 1);
});

test('the same phone for a different position is a separate application, not a duplicate', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Sourced', 'a'), row('Asha', '61400000001', 'Radiographer', '')],
    [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')], { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.equal(r.dbInsert.length, 1);
  assert.deepEqual(r.deleteRows, []);
});

test('a row copied in the sheet (repeating an ID) counts as new and is deduplicated', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Sourced', 'a'), row('Asha', '61400000001', 'Nurse', 'Sourced', 'a')],
    [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')], { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbInsert, []);
  assert.deepEqual(r.deleteRows, [3]);
});

test('a row deleted in the sheet is deleted in the database', () => {
  const r = plan([], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')], { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbDelete, ['a']);
});

test('a row deleted in the sheet but changed in the database is put back, not lost', () => {
  const r = plan([], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Placed')], { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbDelete, []);
  assert.deepEqual(r.appendRows, [{ oid: 'a', values: vals('Asha', '61400000001', 'Nurse', 'Placed') }]);
});

test('a row added in the database (dashboard, workflow) is appended to the sheet', () => {
  const r = plan([], [dbRow('n1', 'Cara', '61400000003', 'Welder', 'Sourced')], {});
  assert.deepEqual(r.appendRows, [{ oid: 'n1', values: vals('Cara', '61400000003', 'Welder', 'Sourced') }]);
});

test('a row deleted in the database is removed from the sheet', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Sourced', 'a'), row('Ben', '61400000002', 'Driver', 'Sourced', 'b')],
    [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')],
    { a: vals('Asha', '61400000001', 'Nurse', 'Sourced'), b: vals('Ben', '61400000002', 'Driver', 'Sourced') });
  assert.deepEqual(r.deleteRows, [3]);
});

test('rows moved around in the sheet are still matched by ID', () => {
  const base = { a: vals('Asha', '61400000001', 'Nurse', 'Sourced'), b: vals('Ben', '61400000002', 'Driver', 'Sourced') };
  const r = plan([row('Ben', '61400000002', 'Driver', 'Sourced', 'b'), row('Asha', '61400000001', 'Nurse', 'Sourced', 'a')],
    [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Interview'), dbRow('b', 'Ben', '61400000002', 'Driver', 'Sourced')], base);
  assert.deepEqual(r.cellWrites, [{ row: 3, col: 3, value: 'Interview' }]);
});

test('blank rows are ignored and deletions are listed bottom-up', () => {
  const r = plan([row('', '', '', ''), row('Ben', '61400000002', 'Driver', 'Sourced', 'b'), row('Cy', '61400000004', 'Cook', '', 'c')], [],
    { b: vals('Ben', '61400000002', 'Driver', 'Sourced'), c: vals('Cy', '61400000004', 'Cook', '') });
  assert.deepEqual(r.deleteRows, [4, 3]);
});

test('columns are matched by their position in the sheet, wherever the ID column is', () => {
  const r = planSync({ table: 'meta_leads', columns: ['id', 'q_short'], colIndex: { q_short: 0, id: 2 }, oidIndex: 1,
    rows: [['yes', 'm', 'l:1']], dbRows: [{ _orbit_id: 'm', id: 'l:1', q_short: 'no' }], base: { m: { id: 'l:1', q_short: 'no' } }, newOid });
  assert.deepEqual(r.dbUpdate, [{ oid: 'm', set: { q_short: 'yes' } }]);
});

test('a row whose contents were cleared is deleted, and its leftover ID cleared', () => {
  const r = plan([row('', '', '', '', 'a')], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')], { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual(r.dbDelete, ['a']);
  assert.deepEqual(r.cellWrites, [{ row: 2, col: 4, value: '' }]);
});

test('rows pasted back without their IDs are matched to their records by key, not deleted and re-added', () => {
  const r = plan([row('Asha', '61400000001', 'Nurse', 'Placed')], [dbRow('a', 'Asha', '61400000001', 'Nurse', 'Sourced')],
    { a: vals('Asha', '61400000001', 'Nurse', 'Sourced') });
  assert.deepEqual([r.dbInsert, r.dbDelete], [[], []]);
  assert.deepEqual(r.dbUpdate, [{ oid: 'a', set: { Status: 'Placed' } }]);
  assert.deepEqual(r.cellWrites, [{ row: 2, col: 4, value: 'a' }]);
});
