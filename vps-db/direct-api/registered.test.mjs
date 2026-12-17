import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRegistered, selectWriter } from './database.mjs';
import engine from '../sync/engine.js';
const doc = 'example_document_12345';
test('registered preflight uses OAuth for missing edit permission, rejects unrelated and renamed tabs', async () => {
  const service = { canEdit: async () => false };
  const client = async (method) => {
    assert.equal(method, 'GET');
    return { sheets: [{ properties: { title: 'Sample', sheetId: 1 } }] };
  };
  client.canEdit = async () => true;
  const drive = { registeredAccount: async () => client };
  const pool = {
    query: async () => ({ rows: [1, 2].map((sheet_id) => ({ sheet_id, tab: 'Sample', synced_at: 'today' })) }),
  };
  const result = await checkRegistered(pool, service, drive, doc);
  assert.equal(result.writer, 'OAuth');
  assert.deepEqual(
    result.tabs.map((t) => t.ready),
    [true, false],
  );
  service.canEdit = async () => true;
  assert.equal((await selectWriter(doc, service, drive)).client, service);
  await assert.rejects(checkRegistered({ query: async () => ({ rows: [] }) }, service, drive, doc));
  await assert.rejects(selectWriter(doc, null, null));
});
test(
  'registered sync merges sheet edits and plans DB writeback once',
  { skip: !process.env.PGLITE_MODULE },
  async () => {
    const { PGlite } = await import(process.env.PGLITE_MODULE);
    const db = new PGlite();
    try {
      await db.exec(engine.ensureSql());
      await db.exec(`CREATE TABLE sample (id bigint generated always as identity primary key,"Name" text,_orbit_id text unique);
 INSERT INTO sample ("Name",_orbit_id) VALUES ('A','abc');
 INSERT INTO sync_rows VALUES ('sample','abc','{"Name":"A"}');
 INSERT INTO sync_tabs(table_name,doc,tab,sheet_id,synced_at) VALUES ('sample','example_document_12345','Sample',1,now());`);
      const tabs = [{ table: 'sample', tab: 'Sample', mode: 'sync', keyTable: '', longHeaderNames: {} }];
      async function plan(name) {
        const { state } = (await db.query(engine.stateSql(['sample']))).rows[0];
        const response = {
          sheets: [
            {
              properties: { title: 'Sample', sheetId: 1, gridProperties: { rowCount: 20, columnCount: 2 } },
              data: [
                {
                  rowData: [
                    ['Name', '_orbit_id'],
                    [name, 'abc'],
                  ].map((row) => ({ values: row.map((formattedValue) => ({ formattedValue })) })),
                },
              ],
            },
          ],
        };
        return engine.planDoc({ doc, tabs, response, state });
      }
      await db.exec((await plan('B')).apply_sql);
      assert.deepEqual((await db.query('SELECT "Name" FROM sample')).rows, [{ Name: 'B' }]);
      await db.exec('UPDATE sample SET "Name"=\'C\'');
      const outgoing = await plan('B');
      assert.match(JSON.stringify(outgoing.requests), /"stringValue":"C"/);
      const retry = await plan('C');
      assert.equal(retry.requests.length, 0);
      await db.exec(retry.apply_sql);
      assert.deepEqual((await db.query('SELECT "Name" FROM sample')).rows, [{ Name: 'C' }]);
    } finally {
      await db.close();
    }
  },
);
