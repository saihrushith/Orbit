import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { finishEstimate, todayReport } from './today.mjs';

const schema = await readFile(new URL('./worker.sql', import.meta.url), 'utf8');
const monday = new Date('2026-12-07T10:00:00+05:30'); // the sender's hours are 9:00 to 18:00
const config = { mailbox: 'maria' };
const draft = { subject: 'Campaign', body: 'Hello' };
const drafts = { lists: { healthcare: { perDay: 2, steps: [draft, { ...draft, gap: 1 }, { ...draft, gap: 1 }] } } };
const automation = { paused: false, cadenceSeconds: 58, startHour: 9, endHour: 18, weekdays: [1, 2, 3, 4, 5, 6], gaps: [1, 1, 1, 1, 1], holidays: [], dailyLimits: {} };

async function fixture(contacts) {
  const db = new PGlite();
  await db.exec(schema);
  await db.exec(`
    CREATE TABLE app_settings (key text PRIMARY KEY, value text);
    CREATE TABLE contacts (id bigint PRIMARY KEY, data jsonb NOT NULL);
    CREATE TABLE email_messages (message_id text PRIMARY KEY, direction text, recipient_email text);
    CREATE FUNCTION email_list_rows(text, boolean DEFAULT false) RETURNS SETOF jsonb LANGUAGE sql
      AS 'SELECT data FROM contacts WHERE $2 OR coalesce(data->>''done'', '''') = '''' ORDER BY id';
  `);
  await db.query("INSERT INTO app_settings VALUES ('email_drafts_maria', $1), ('email_automation_maria', $2)", [JSON.stringify(drafts), JSON.stringify(automation)]);
  for (const [i, data] of contacts.entries()) {
    await db.query('INSERT INTO contacts VALUES ($1, $2)', [i + 1, { _list: 'healthcare', _table: 'email_contacts', row_number: i + 1, ...data }]);
  }
  return db;
}
const friday = '2026-12-04T05:00:00Z';
const todayAt = '2026-12-07T04:00:00Z'; // 9:30 IST today

test('counts what is due today, what went, what is left, and the all-time steps', async () => {
  const db = await fixture([
    { Email: 'a@x.test' }, { Email: 'b@x.test' }, { Email: 'c@x.test' }, // three new contacts, two a day
    { Email: 'd@x.test', Status: 'Not Responded', 'Main Sent Date': todayAt }, // first email went today
    { Email: 'e@x.test', Status: 'Not Responded', 'Main Sent Date': friday }, // follow-up 1 due today
    { Email: 'f@x.test', Status: 'Not Responded', 'Main Sent Date': friday, 'Follow-up 1 Sent Date': todayAt }, // went today
    { Email: 'g@x.test', Status: 'Responded', 'Responded Date': todayAt, 'Main Sent Date': friday },
    { Email: 'h@x.test', Status: 'Bounced', 'Bounce Date': todayAt, 'Main Sent Date': friday, 'Follow-up 1 Sent Date': friday, done: 'x' }
  ]);
  try {
    const report = await todayReport(db, config, {}, monday);
    assert.equal(report.today, '2026-12-07');
    assert.equal(report.sendsToday, true);
    const pick = (step) => report.rows.find(r => r.step === step);
    // first emails: limit 2 a day, one already went, so one more of the three new ones
    assert.deepEqual(pick(0), { list: 'healthcare', step: 0, toSend: 2, sent: 1, pending: 1, failed: 0, sentAll: 5, toCome: 3, replied: 1, bounced: 0 });
    assert.deepEqual(pick(1), { list: 'healthcare', step: 1, toSend: 2, sent: 1, pending: 1, failed: 1, sentAll: 2, toCome: 2, replied: 0, bounced: 1 });
    assert.equal(report.finish.left, 0);
    assert.equal(report.finish.at, new Date(monday.getTime() + 2 * 60_000).toISOString());
    assert.deepEqual(report.lists, [{ key: 'healthcare', label: 'Healthcare', total: 3 }]);

    // before the sending hours start, today's plan is already shown
    const early = await todayReport(db, config, {}, new Date('2026-12-07T07:00:00+05:30'));
    assert.equal(early.rows.find(r => r.step === 0).pending, 1);
    assert.equal(early.finish.at, '2026-12-07T03:32:00.000Z');

    const sunday = await todayReport(db, config, {}, new Date('2026-12-06T10:00:00+05:30'));
    assert.equal(sunday.sendsToday, false);
    assert.equal(sunday.rows.reduce((n, r) => n + r.pending, 0), 0);
  } finally { await db.close(); }
});

test('says how many are left when the sending hours end first', () => {
  const now = new Date('2026-12-07T17:50:00+05:30');
  assert.deepEqual(finishEstimate({ pending: 30, now, startHour: 9, endHour: 18, cadenceSeconds: 58, sendsToday: true }),
    { at: '2026-12-07T12:30:00.000Z', left: 20, reason: 'hours_end' });
  assert.deepEqual(finishEstimate({ pending: 0, now, startHour: 9, endHour: 18, cadenceSeconds: 58, sendsToday: true }), { done: true });
  assert.deepEqual(finishEstimate({ pending: 5, now, startHour: 9, endHour: 18, cadenceSeconds: 58, sendsToday: false }), { at: null, left: 5, reason: 'not_today' });
});

test('counts Healthcare contacts still in the contact pool as still to come for the first email', async () => {
  const db = await fixture([{ Email: 'a@x.test' }]);
  try {
    await db.exec(`
      CREATE TABLE email_contacts ("Email" text);
      CREATE TABLE email_contacts_completed ("Email" text);
      CREATE TABLE email_contacts_all (id serial, "Email" text, "Picked Date" text);
      INSERT INTO email_contacts VALUES ('a@x.test');
      INSERT INTO email_contacts_completed VALUES ('done@x.test');
      INSERT INTO email_contacts_all ("Email", "Picked Date") VALUES
        ('p1@x.test', NULL), ('P1@x.test ', ''), ('p2@x.test', ''), -- two people waiting (one listed twice)
        ('picked@x.test', '04/12/2026'), ('A@x.test', ''), ('done@x.test', ''), ('not an email', '');
    `);
    const report = await todayReport(db, config, {}, monday);
    assert.equal(report.pool, 2);
    assert.equal(report.rows.find(r => r.step === 0).toCome, 3);
    assert.equal((await todayReport(db, { mailbox: 'sales' }, {}, monday)).pool ?? 0, 0);
  } finally { await db.close(); }
});
