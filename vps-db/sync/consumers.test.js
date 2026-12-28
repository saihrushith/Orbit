const test = require('node:test');
const assert = require('node:assert/strict');
const { setupSql } = require('./consumers');

test('shared consumer setup takes one transaction lock before checking or modifying functions', () => {
  const sql = setupSql();
  assert.match(sql, /^DO .*pg_advisory_xact_lock.*to_regclass.*to_regprocedure.*CREATE TABLE/s);
  assert.equal(sql.match(/to_regprocedure/g).length, 6);
  assert.equal(sql.match(/CREATE OR REPLACE FUNCTION/g).length, 6);
});

test('setup bootstraps once, preserves data and repairs missing functions', {
  skip: !process.env.PGLITE_MODULE,
}, async () => {
  const { PGlite } = await import(process.env.PGLITE_MODULE);
  const db = new PGlite();
  try {
    const revisions = async () => (await db.query(
      "SELECT proname, xmin::text FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'orbit_%' ORDER BY proname"
    )).rows;
    await db.exec(setupSql());
    const first = await revisions();
    assert.equal(first.length, 6);
    await db.exec("INSERT INTO orbit_seen VALUES ('reports','ats','test')");
    await db.exec(setupSql());
    assert.deepEqual(await revisions(), first);
    await db.exec('DROP FUNCTION public.orbit_seen_mark(text,text,jsonb)');
    await db.exec(setupSql());
    assert.equal((await revisions()).length, 6);
    assert.equal((await db.query('SELECT * FROM orbit_seen')).rows.length, 1);
  } finally {
    await db.close();
  }
});
