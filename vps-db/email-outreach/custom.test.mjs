import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { sendCampaignStep } from './runner.mjs';
import { cancelCustom, customCandidatesFor, customJobs, queueCustom, sendCustomStep, takeFromPool } from './custom.mjs';

const schema = await readFile(new URL('./worker.sql', import.meta.url), 'utf8');
// a Sunday at 23:00 IST: outside the campaign's days, so only the Custom engine can send
const sunday = new Date('2026-12-06T23:00:00+05:30');
const monday = new Date('2026-12-07T09:00:00+05:30');
const config = { mailbox: 'maria', address: 'maria@example.test', campaignEnabled: true };
const draft = { subject: 'Campaign', body: 'Hello' };
const drafts = { lists: { healthcare: { perDay: 1, steps: [draft, { ...draft, gap: 30 }, draft] } } };
const job = n => `00000000-0000-4000-8000-00000000000${n}`;
const schedule = changes => JSON.stringify({ paused: false, cadenceSeconds: 100, startHour: 0, endHour: 24,
  weekdays: [0, 1, 2, 3, 4, 5, 6], gaps: [2, 3, 3, 3, 3], holidays: [], dailyLimits: {}, ...changes });

async function fixture(contacts) {
  const db = new PGlite();
  await db.exec(schema);
  await db.exec(`
    CREATE TABLE app_settings (key text PRIMARY KEY,value text);
    CREATE TABLE contacts (id bigint PRIMARY KEY, data jsonb NOT NULL);
    CREATE TABLE email_campaign_leads (email text PRIMARY KEY, status text, updated_at timestamptz,
      main_sent_date timestamptz, followup_sent_date timestamptz);
    CREATE TABLE email_messages (
      message_id text PRIMARY KEY, thread_id text, direction text, folder text, sender_email text, sender_name text,
      recipient_email text, subject text, body_html text, body_text text, date timestamptz, is_read bool, lead_class text, lead_reason text, headers jsonb
    );
    CREATE FUNCTION email_list_rows(text, boolean DEFAULT false) RETURNS SETOF jsonb LANGUAGE sql AS 'SELECT data FROM contacts ORDER BY id';
    CREATE FUNCTION email_list_update(text,bigint,jsonb) RETURNS void LANGUAGE sql AS 'UPDATE contacts SET data = data || $3 WHERE id = $2';
  `);
  await db.query("INSERT INTO app_settings VALUES ('email_drafts_maria', $1)", [JSON.stringify(drafts)]);
  for (const [i, data] of contacts.entries()) {
    await db.query('INSERT INTO contacts VALUES ($1, $2)', [i + 1, { _list: 'healthcare', _table: 'email_contacts', row_number: i + 1, ...data }]);
  }
  return db;
}

const fresh = email => ({ Email: email });
const contacted = email => ({ Email: email, Status: 'Not Responded', 'Main Sent Date': '2026-12-04T05:00:00Z' });
const pick = (row, recipient, step) => ({ table: 'email_contacts', row, recipient, step });
const states = async db => (await db.query('SELECT recipient, step, state, reason FROM orbit_outreach_custom_send ORDER BY id')).rows;

test('sends a picked follow-up and first email on a closed day, ignoring the gap and the daily limit', async () => {
  const db = await fixture([contacted('one@example.test'), fresh('two@example.test'), fresh('three@example.test')]);
  try {
    const offered = await customCandidatesFor(db, config, {}, sunday);
    assert.deepEqual(offered.candidates.map(item => [item.recipient, item.step]),
      [['one@example.test', 1], ['two@example.test', 0], ['three@example.test', 0]]);
    const request = { jobId: job(1), actor: 'admin', items: [pick(1, 'one@example.test', 1), pick(2, 'two@example.test', 0)] };
    assert.equal((await queueCustom(db, config, request, sunday)).queued, 2);
    assert.equal((await queueCustom(db, config, request, sunday)).queued, 2);
    const smtp = [];
    const send = async message => smtp.push(message.to);
    assert.equal(await sendCustomStep(db, config, send, sunday), 'sent');
    assert.equal(await sendCustomStep(db, config, send, sunday), 'sent');
    assert.equal(await sendCustomStep(db, config, send, sunday), null);
    assert.deepEqual(smtp, ['one@example.test', 'two@example.test']);
    assert.deepEqual((await states(db)).map(row => row.state), ['sent', 'sent']);
  } finally {
    await db.close();
  }
});

test('the campaign leaves queued contacts alone and extra first emails do not use up its daily limit', async () => {
  const db = await fixture([fresh('one@example.test'), fresh('two@example.test'), fresh('three@example.test')]);
  try {
    const now = new Date();
    await queueCustom(db, config, { jobId: job(1), actor: 'admin', items: [pick(1, 'one@example.test', 0)] }, now);
    await queueCustom(db, config, { jobId: job(2), actor: 'admin', sendAt: new Date(now.getTime() + 3600e3).toISOString(),
      items: [pick(2, 'two@example.test', 0)] }, now);
    const smtp = [];
    const send = async message => smtp.push(message.to);
    assert.equal(await sendCustomStep(db, config, send, now), 'sent');
    assert.equal(await sendCustomStep(db, config, send, now), null);
    await db.query("INSERT INTO app_settings VALUES ('email_automation_maria', $1)", [schedule()]);
    assert.equal(await sendCampaignStep(db, config, send, now), 'sent');
    assert.deepEqual(smtp, ['one@example.test', 'three@example.test']);
  } finally {
    await db.close();
  }
});

test('refuses replied and changed picks, and skips a contact who replied after queueing', async () => {
  const db = await fixture([contacted('one@example.test'), { ...contacted('two@example.test'), Status: 'Responded' }]);
  try {
    const result = await queueCustom(db, config, { jobId: job(1), actor: 'admin',
      items: [pick(1, 'one@example.test', 1), pick(2, 'two@example.test', 1), pick(1, 'one@example.test', 0)] }, monday);
    assert.equal(result.queued, 1);
    assert.deepEqual(result.rejected, { stopped: 1, changed: 1 });
    await db.query(`UPDATE contacts SET data = data || '{"Status":"Responded"}' WHERE id = 1`);
    assert.equal(await sendCustomStep(db, config, async () => assert.fail('Unexpected send'), monday), null);
    assert.deepEqual(await states(db), [{ recipient: 'one@example.test', step: 1, state: 'skipped', reason: 'stopped' }]);
  } finally {
    await db.close();
  }
});

test('a turned-away email waits an hour, pause holds the queue and cancel empties it', async () => {
  const db = await fixture([fresh('one@example.test')]);
  try {
    await queueCustom(db, config, { jobId: job(1), actor: 'admin', items: [pick(1, 'one@example.test', 0)] }, monday);
    const busy = async () => { throw Object.assign(new Error('Try later'), { responseCode: 451 }); };
    assert.equal(await sendCustomStep(db, config, busy, monday), 'send_deferred');
    assert.equal(await sendCustomStep(db, config, busy, new Date(monday.getTime() + 60e3)), null);
    assert.equal((await states(db))[0].state, 'queued');
    await db.query("INSERT INTO app_settings VALUES ('email_automation_maria', $1)", [schedule({ paused: true })]);
    const later = new Date(monday.getTime() + 62 * 60e3);
    assert.equal(await sendCustomStep(db, config, async () => assert.fail('Unexpected send'), later), null);
    assert.deepEqual(await cancelCustom(db, config, { jobId: job(1) }), { cancelled: 1 });
    const [summary] = (await customJobs(db, config)).jobs;
    assert.equal(summary.cancelled, 1);
    assert.equal(summary.queued, 0);
  } finally {
    await db.close();
  }
});

test('takes extra pool contacts on top of the ones already picked today', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE email_contacts_all ("Picked Date" text);
      INSERT INTO email_contacts_all VALUES ('07/12/2026'), ('07/12/2026');
      CREATE FUNCTION email_pool_take(n integer) RETURNS integer LANGUAGE sql AS 'SELECT n - 2';`);
    assert.deepEqual(await takeFromPool(db, config, { count: 25 }, monday), { added: 25 });
    await assert.rejects(takeFromPool(db, { mailbox: 'sales' }, { count: 25 }), /Maria/);
  } finally {
    await db.close();
  }
});
