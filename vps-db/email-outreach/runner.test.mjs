import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { sendCampaignStep, sendManualMessage, syncInbox } from './runner.mjs';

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
