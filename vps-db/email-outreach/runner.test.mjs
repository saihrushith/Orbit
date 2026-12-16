import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { backfillStages, sendCampaignStep, sendManualMessage, syncInbox } from './runner.mjs';

const schema = await readFile(new URL('./worker.sql', import.meta.url), 'utf8');
const date = new Date('2026-12-07T09:00:00+05:30');
const config = { mailbox: 'maria', address: 'maria@example.test', syncSince: date, classifier: {} };
const draft = { subject: 'Campaign', body: 'Hello' };
const drafts = { lists: { healthcare: { perDay: 20, steps: [draft, draft, draft] } } };

async function fixture() {
  const db = new PGlite();
  await db.exec(schema);
  await db.exec(`
    CREATE TABLE app_settings (key text PRIMARY KEY,value text);
    CREATE TABLE contacts (id bigint PRIMARY KEY, data jsonb NOT NULL);
    CREATE TABLE email_campaign_leads (email text PRIMARY KEY, status text, updated_at timestamptz,
      main_sent_date timestamptz, followup_sent_date timestamptz, responded_date timestamptz,
      reply_type text, reply_snippet text, lead_class text, lead_reason text);
    CREATE TABLE email_messages (
      message_id text PRIMARY KEY, thread_id text, direction text, folder text, sender_email text, sender_name text,
      recipient_email text, subject text, body_html text, body_text text, date timestamptz, is_read bool, lead_class text, lead_reason text, headers jsonb
    );
    CREATE FUNCTION email_list_rows(text, boolean DEFAULT false) RETURNS SETOF jsonb LANGUAGE sql AS 'SELECT data FROM contacts ORDER BY id';
    CREATE FUNCTION email_list_update(text,bigint,jsonb) RETURNS void LANGUAGE sql AS 'UPDATE contacts SET data = data || $3 WHERE id = $2';
  `);
  await db.query("INSERT INTO app_settings VALUES ('email_drafts_maria', $1)", [JSON.stringify(drafts)]);
  return db;
}

const lead = {
  _list: 'healthcare', _table: 'email_contacts', row_number: 1, Email: 'one@example.test',
  Status: 'Not Responded', 'Main Sent Date': '2026-11-30T05:00:00Z',
  'Follow-up 1 Sent Date': '2026-12-02T05:00:00Z', 'Original Message ID': '<first@example.test>'
};

test('records an accepted send in the ledger, contacts and Sent in one transaction, then skips it', async () => {
  const db = await fixture();
  try {
    await db.query('INSERT INTO contacts VALUES (1, $1)', [lead]);
    const smtp = [];
    const send = async message => smtp.push(message);
    assert.equal(await sendCampaignStep(db, config, send, date), 'sent');
    assert.equal(await sendCampaignStep(db, config, send, date), 'idle');
    assert.equal(smtp.length, 1);
    const ledger = (await db.query('SELECT step, state, message_id FROM orbit_outreach_delivery')).rows[0];
    assert.equal(ledger.state, 'sent');
    assert.equal(ledger.step, 2);
    assert.equal((await db.query('SELECT message_id FROM email_messages')).rows[0].message_id, ledger.message_id);
    assert.ok((await db.query('SELECT data FROM contacts')).rows[0].data['Follow-up 2 Sent Date']);
  } finally {
    await db.close();
  }
});

test('holds uncertain SMTP outcomes and survives a worker retry without sending twice', async () => {
  const db = await fixture();
  try {
    await db.query('INSERT INTO contacts VALUES (1, $1)', [lead]);
    let attempts = 0;
    const send = async () => { attempts++; throw Object.assign(new Error('Disconnected'), { code: 'ECONNRESET' }); };
    assert.equal(await sendCampaignStep(db, config, send, date), 'needs_review');
    assert.equal(await sendCampaignStep(db, config, send, date), 'idle');
    assert.equal(attempts, 1);
    assert.equal((await db.query('SELECT state FROM orbit_outreach_delivery')).rows[0].state, 'needs_review');
    assert.equal((await db.query('SELECT count(*) FROM email_messages')).rows[0].count, 0);
  } finally {
    await db.close();
  }
});

test('inbox sync stores the reply once and stops the next campaign step', async () => {
  const db = await fixture();
  try {
    await db.query('INSERT INTO contacts VALUES (1, $1)', [lead]);
    const parsed = { from: 'one@example.test', text: 'Could we book a call?', messageId: '<reply@example.test>',
      inReplyTo: '<first@example.test>', date };
    const inbox = async () => ({ uidValidity: '1', messages: [{ uid: 21, parsed }], backlog: false });
    await syncInbox(db, config, inbox);
    await syncInbox(db, config, inbox);
    assert.equal(await sendCampaignStep(db, config, async () => assert.fail('Unexpected send'), date), 'idle');
    const messages = (await db.query('SELECT folder, message_id FROM email_messages')).rows;
    assert.deepEqual(messages, [{ folder: 'inbox', message_id: 'reply@example.test' }]);
    assert.equal((await db.query('SELECT last_uid FROM orbit_outreach_inbox_cursor')).rows[0].last_uid, 21);
  } finally {
    await db.close();
  }
});

test('replaying the same manual request returns the recorded Sent item without another SMTP call', async () => {
  const db = await fixture();
  try {
    const outbound = [];
    const send = async message => outbound.push(message);
    const request = { id: '00000000-0000-4000-8000-000000000001', actor: 'admin',
      to: 'one@example.test', cc: [], subject: 'Hello', html: '<p>Hello</p>', text: 'Hello', attachments: [] };
    const first = await sendManualMessage(db, config, send, request);
    const replay = await sendManualMessage(db, config, send, request);
    assert.equal(first.state, 'sent');
    assert.equal(first.message.folder, 'sent');
    assert.equal(replay.messageId, first.messageId);
    assert.equal(outbound.length, 1);
    assert.equal((await db.query('SELECT count(*) FROM email_messages')).rows[0].count, 1);
  } finally {
    await db.close();
  }
});

test('records Sent-folder failures as an archived-copy issue and never re-sends the email', async () => {
  const db = await fixture();
  try {
    await db.query('INSERT INTO contacts VALUES (1, $1)', [lead]);
    let calls = 0;
    const send = async () => { calls++; return { archiveError: 'SENT_FOLDER_APPEND_FAILED' }; };
    assert.equal(await sendCampaignStep(db, config, send, date), 'sent');
    assert.equal(await sendCampaignStep(db, config, send, date), 'idle');
    assert.equal(calls, 1);
    assert.deepEqual((await db.query('SELECT state,error_code FROM orbit_outreach_delivery')).rows,
      [{ state: 'sent', error_code: 'SENT_FOLDER_APPEND_FAILED' }]);
  } finally {
    await db.close();
  }
});

const fresh = (row, email) => ({ _list: 'healthcare', _table: 'email_contacts', row_number: row, Email: email, Status: '' });
const addContact = (db, contact) => db.query('INSERT INTO contacts VALUES ($1, $2)', [contact.row_number, contact]);
const ledgerRows = async db => (await db.query('SELECT recipient, step, state, error_code FROM orbit_outreach_delivery')).rows;
const rejection = (responseCode, command) => async () => { throw Object.assign(new Error('Rejected'), { code: 'EENVELOPE', responseCode, command }); };

test('saves which email of the sequence was sent', async () => {
  const db = await fixture();
  try {
    await addContact(db, lead);
    await sendCampaignStep(db, config, async () => {}, date);
    assert.deepEqual((await db.query('SELECT headers FROM email_messages')).rows[0].headers,
      { sequence_stage: 'Follow-Up 2', followup_number: 2, list: 'healthcare', version: 'A' });
  } finally { await db.close(); }
});

test('fills in the stage of sends that were saved without one', async () => {
  const db = await fixture();
  try {
    await addContact(db, lead);
    await sendCampaignStep(db, config, async () => {}, date);
    await db.query("UPDATE email_messages SET headers = '{}'");
    await backfillStages(db, 'maria');
    assert.equal((await db.query('SELECT headers FROM email_messages')).rows[0].headers.followup_number, 2);
  } finally { await db.close(); }
});

test('a contact keeps the version given with the first email, even after it is switched off', async () => {
  const db = await fixture();
  const steps = [{ ...draft, alt: { B: { subject: 'Other subject' } } }, { ...draft, alt: { B: { body: 'Other follow-up' } } }];
  const save = off => db.query('UPDATE app_settings SET value = $1',
    [JSON.stringify({ lists: { healthcare: { perDay: 5, versions: ['A', 'B'], off, steps } } })]);
  try {
    await save(['A']);
    await addContact(db, fresh(1, 'one@example.test'));
    const sent = [];
    await sendCampaignStep(db, config, async message => sent.push(message), date);
    assert.equal(sent[0].subject, 'Other subject');
    const contact = (await db.query('SELECT data FROM contacts')).rows[0].data;
    assert.equal(contact.Version, 'B');
    steps[0].alt.B.subject = 'Edited after delivery';
    await save(['B']);
    // the send stamps the real clock; move it back so the follow-up is due on the pretend date below
    await db.query(`UPDATE contacts SET data = data || '{"Main Sent Date":"2026-12-07T03:30:00Z"}'`);
    await sendCampaignStep(db, config, async message => sent.push(message), new Date('2026-12-09T09:00:00+05:30'));
    assert.match(sent[1].text, /Other follow-up/);
    assert.ok(sent[1].html.includes(sent[0].html));
    assert.ok(!sent[1].html.includes('Edited after delivery'));
  } finally { await db.close(); }
});

test('never sends a first email to an address that was emailed before', async () => {
  const db = await fixture();
  try {
    await db.query(`INSERT INTO email_messages (message_id, direction, recipient_email) VALUES ('old', 'outbound', 'One@Example.test')`);
    await addContact(db, fresh(1, 'one@example.test'));
    assert.equal(await sendCampaignStep(db, config, async () => assert.fail('Unexpected send'), date), 'idle');
  } finally { await db.close(); }
});

test('an address held for review does not use up the daily first-email limit', async () => {
  const db = await fixture();
  try {
    await db.query("UPDATE app_settings SET value = $1", [JSON.stringify({ lists: { healthcare: { perDay: 1, steps: [draft] } } })]);
    await addContact(db, fresh(1, 'bad@example.test'));
    assert.equal(await sendCampaignStep(db, config, rejection(550, 'RCPT TO'), date), 'needs_review');
    await addContact(db, fresh(2, 'good@example.test'));
    assert.equal(await sendCampaignStep(db, config, async () => {}, date), 'sent');
  } finally { await db.close(); }
});

test('a mailbox that cannot connect leaves the contact due', async () => {
  const db = await fixture();
  try {
    await addContact(db, lead);
    const down = async () => { throw Object.assign(new Error('Invalid login'), { code: 'EAUTH', command: 'AUTH PLAIN' }); };
    assert.equal(await sendCampaignStep(db, config, down, date), 'send_deferred');
    assert.deepEqual(await ledgerRows(db), []);
    assert.equal(await sendCampaignStep(db, config, async () => {}, date), 'sent');
  } finally { await db.close(); }
});

test('a temporary rejection is retried an hour later, three tries at most', async () => {
  const db = await fixture();
  try {
    await addContact(db, lead);
    const after = hours => new Date(date.getTime() + hours * 3600000);
    assert.equal(await sendCampaignStep(db, config, rejection(451, 'DATA'), date), 'send_deferred');
    assert.equal(await sendCampaignStep(db, config, async () => assert.fail('Too soon'), after(0.5)), 'idle');
    assert.equal(await sendCampaignStep(db, config, rejection(451, 'DATA'), after(1.1)), 'send_deferred');
    assert.equal(await sendCampaignStep(db, config, rejection(451, 'DATA'), after(2.2)), 'send_deferred');
    assert.equal(await sendCampaignStep(db, config, async () => assert.fail('Gave up'), after(3.5)), 'idle');
  } finally { await db.close(); }
});

test('records a reply from a contact whose sequence has completed', async () => {
  const db = await fixture();
  try {
    await addContact(db, { ...lead, Status: 'Completed' });
    const parsed = { from: 'one@example.test', text: 'Please remove me', messageId: '<late@example.test>', date };
    await syncInbox(db, config, async () => ({ uidValidity: '1', messages: [{ uid: 5, parsed }], backlog: false }));
    assert.equal((await db.query('SELECT data FROM contacts')).rows[0].data.Status, 'Do Not Contact');
  } finally { await db.close(); }
});

test('mail the database cannot store never stops the inbox', async () => {
  const db = await fixture();
  try {
    const bad = { from: 'a@example.test', text: 'Hi\u0000there', subject: 'x\u0000', messageId: '<nul@example.test>', date };
    const huge = { from: 'b@example.test', text: 'Hello', messageId: '<broken@example.test>', date };
    await db.query("ALTER TABLE email_messages ADD CHECK (message_id <> 'broken@example.test')");
    await syncInbox(db, config, async () => ({ uidValidity: '1', messages: [{ uid: 5, parsed: bad }, { uid: 6, parsed: huge }], backlog: false }));
    assert.equal((await db.query('SELECT count(*) FROM email_messages')).rows[0].count, 1);
    assert.equal((await db.query('SELECT last_uid FROM orbit_outreach_inbox_cursor')).rows[0].last_uid, 6);
    assert.equal((await db.query('SELECT event_code FROM orbit_outreach_run_events')).rows[0].event_code, 'INBOX_MESSAGE_SKIPPED');
  } finally { await db.close(); }
});

test('a draft test is sent but not saved to Sent', async () => {
  const db = await fixture();
  try {
    const result = await sendManualMessage(db, config, async () => {}, { id: '00000000-0000-4000-8000-000000000002',
      actor: 'admin', to: 'one@example.test', cc: [], subject: 'Test', html: '<p>Test</p>', text: 'Test', attachments: [], exact: true });
    assert.equal(result.state, 'sent');
    assert.equal((await db.query('SELECT count(*) FROM email_messages')).rows[0].count, 0);
  } finally { await db.close(); }
});
