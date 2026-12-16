import engine from '../sync/engine.js';
import sources from '../sheet-sources.js';
import { createSheetsClient } from './sheets.mjs';

const names = ['email_contacts', 'email_summary', 'email_contacts_all', 'email_contacts_completed'];
const tabs = names.map(name => sources.jobs.find(job => job.table === name));
const doc = tabs[0].doc;
if (tabs.some(tab => tab.doc !== doc || tab.mode !== 'sync')) throw new Error('Check Healthcare mappings');

export async function syncOnce(db, google, mode, planner = engine.planDoc) {
  if (!['verify', 'live'].includes(mode)) throw new Error('Invalid sync mode');
  const read = () => google('GET', engine.readUrl(doc, tabs));
  const response = await read();
  if (!response?.sheets || tabs.some(t => !response.sheets.some(s => s.properties.title === t.tab))) {
    throw new Error('Missing Healthcare tab');
  }
  const { rows: [{ state }] } = await db.query(engine.stateSql(names));
  const plan = planner({ doc, tabs, response, state });
  if (Object.values(plan.summary).some(s => s.note)) throw new Error('Unsafe sync plan');
  if (mode === 'verify') return { planned: plan.requests.length };
  if (plan.requests.length) {
    const latest = await read();
    if (engine.tabsHash(engine.extractTabs(latest), plan.write_titles) !== plan.verify_hash ||
        tabs.some(t => response.sheets.find(s => s.properties.title === t.tab).properties.sheetId !==
          latest.sheets.find(s => s.properties.title === t.tab)?.properties.sheetId)) {
      throw new Error('Google Sheet changed during sync');
    }
    await google('POST', 'https://sheets.googleapis.com/v4/spreadsheets/' + doc + ':batchUpdate',
      { requests: plan.requests });
  }
  await db.query(plan.apply_sql);
  const result = await db.query('SELECT 1 FROM public.sync_status WHERE table_name = ANY($1) AND note IS NOT NULL', [names]);
  if (result.rowCount) throw new Error('Check Healthcare sync status');
  return { applied: plan.requests.length };
}

export function startSync(pool) {
  const mode = process.env.HEALTHCARE_SYNC_MODE;
  const encoded = process.env.HEALTHCARE_GOOGLE_JSON_BASE64;
  const credentials = encoded && JSON.parse(Buffer.from(encoded, 'base64').toString());
  if (credentials?.type !== 'service_account' || !credentials.private_key || !credentials.client_email) {
    throw new Error('Missing Google service account');
  }
  const google = createSheetsClient({ type: 'service_account', client_email: credentials.client_email, private_key: credentials.private_key });
  async function tick() {
    let db;
    try {
      db = await pool.connect();
      // Same document lock as the SQL planner. Release by closing the session even on failure.
      const lock = await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS acquired', ['sync:' + doc]);
      if (lock.rows[0].acquired) console.info('Healthcare sync', mode, await syncOnce(db, google, mode));
    } catch (error) {
      console.error('Healthcare sync failed', error.name, error.code ?? error.status);
    } finally {
      db?.release(true);
      setTimeout(tick, 60000).unref();
    }
  }
  void tick();
}
