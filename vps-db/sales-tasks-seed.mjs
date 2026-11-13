// Switches the sales tasks on (run once; safe to run again): turns the leads that exist today into lead_tasks rows.
//   node vps-db/sales-tasks-seed.mjs            shows what it would do
//   node vps-db/sales-tasks-seed.mjs --apply    writes it
// Rules: dashboard/src/lib/taskRules.js. Needs ORBIT_ATS_WEBHOOK_KEY in vps-db/.env (the same key the dashboard uses).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { assignExistingLead, DEFAULT_DRIP_PER_DAY } from '../dashboard/src/lib/taskRules.js';

const here = dirname(fileURLToPath(import.meta.url));
const env = readFileSync(join(here, '.env'), 'utf8');
const KEY = (env.match(/^ORBIT_ATS_WEBHOOK_KEY=(.*)$/m) || [])[1]?.trim();
if (!KEY) throw new Error('ORBIT_ATS_WEBHOOK_KEY is missing in vps-db/.env');
const BASE = 'https://n8n.srv2003019.hstgr.cloud/webhook';
const apply = process.argv.includes('--apply');

async function post(path, body) {
  const res = await fetch(`${BASE}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': KEY }, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) throw new Error(`${path}: ${payload?.error || res.status}`);
  return payload;
}
const data = (request) => post('orbit-data', { op: 'query', request }).then(p => p.data?.rows || []);

const sheet = await post('orbit-ats', { action: 'load', table: 'ats', user: { id: '00000000-0000-0000-0000-000000000000', email: 'seed@local', name: 'seed' } });
const rows = [...sheet.rows].sort((a, b) => a.id - b.id);
const tasks = [];
let split = 0;
for (const r of rows) {
  const a = assignExistingLead({ reference: r.References, comment: r['Latest Comments'] }, split);
  if (!a) continue;
  if (a.counted) split += 1;
  tasks.push({ lead_id: r.id, owner: a.owner, pool: a.pool, state: a.pool === 'nurses' ? 'active' : 'queued', due_date: null, step: 0 });
}
const tally = {};
for (const t of tasks) { const k = `${t.owner} / ${t.pool} / ${t.state}`; tally[k] = (tally[k] || 0) + 1; }
console.log(`${rows.length} leads in the ATS, ${tasks.length} become tasks:`);
console.table(tally);
if (!apply) { console.log('Dry run. Add --apply to write.'); process.exit(0); }

for (let i = 0; i < tasks.length; i += 1000) {
  await data({ op: 'upsert', table: 'lead_tasks', values: tasks.slice(i, i + 1000), onConflict: 'lead_id', ignoreDuplicates: true, returning: false });
}
const latest = await data({ op: 'select', table: 'ats_lead_events', columns: 'id', order: [{ col: 'id', ascending: false }], limit: 1 });
const existing = await data({ op: 'select', table: 'app_settings', columns: 'value', filters: [{ col: 'key', op: 'eq', value: 'tasks_last_event_id' }], limit: 1 });
if (!existing.length) {
  await data({ op: 'upsert', table: 'app_settings', values: [{ key: 'tasks_last_event_id', value: String(latest[0]?.id ?? 0), description: 'Sales tasks: the last "added" lead event that was turned into a task' }], onConflict: 'key', returning: false });
  await data({ op: 'upsert', table: 'app_settings', values: [{ key: 'tasks_drip_per_day', value: String(DEFAULT_DRIP_PER_DAY), description: 'Sales tasks: older leads fed in per person per working day' }], onConflict: 'key', ignoreDuplicates: true, returning: false });
  console.log(`Switched on. New leads after event ${latest[0]?.id} become tasks.`);
} else console.log('Already switched on; only missing tasks were added.');
