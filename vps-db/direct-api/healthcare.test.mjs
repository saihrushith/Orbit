import assert from 'node:assert/strict';
import test from 'node:test';
import { syncOnce } from './healthcare.mjs';
import engine from '../sync/engine.js';

const response = { sheets: ['Sheet6', 'Summary', 'Contact Pool', 'Completed Contact'].map((title, sheetId) =>
  ({ properties: { title, sheetId, gridProperties: {} }, data: [] })) };
const planner = () => ({ requests: [{}], summary: {}, write_titles: ['Sheet6'],
  verify_hash: engine.tabsHash(engine.extractTabs(response), ['Sheet6']), apply_sql: 'apply' });
for (const scenario of ['verify', 'live', 'changed', 'failure']) {
  test('Healthcare sync ' + scenario, async () => {
    const calls = [];
    const db = { query: async sql => {
      calls.push(sql.startsWith('SELECT jsonb') ? 'state' : sql === 'apply' ? 'apply' : 'status');
      return { rows: [{ state: {} }], rowCount: 0 };
    }};
    const google = async method => {
      calls.push(method);
      if (method === 'POST' && scenario === 'failure') throw new Error('write timeout');
      if (scenario === 'changed' && calls.length === 3) {
        const changed = structuredClone(response);
        changed.sheets[0].properties.sheetId++;
        return changed;
      }
      return response;
    };
    const run = syncOnce(db, google, scenario === 'verify' ? 'verify' : 'live', planner);
    if (['changed','failure'].includes(scenario)) await assert.rejects(run);
    else await run;
    assert.deepEqual(calls, ['GET', 'state', ...({
      verify: [], live: ['GET','POST','apply','status'], changed: ['GET'], failure: ['GET','POST']
    })[scenario]]);
  });
}
