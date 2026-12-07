import assert from 'node:assert/strict';
import test from 'node:test';
import { planOutreach } from './planner.mjs';
import { matchReplies, normalizeIncoming, parseLeadClass } from './incoming.mjs';

const date = value => new Date(value + 'T08:00:00+05:30');
const draft = { subject: 'Subject', body: 'Message' };
const drafts = { lists: { healthcare: { steps: [draft, draft, draft, draft], perDay: 1 } } };
const contacted = {
  _list: 'healthcare', _table: 'email_contacts', row_number: 1, Email: 'contact@example.test',
  Status: 'Not Responded', 'Main Sent Date': '2026-11-30T05:00:00Z',
  'Follow-up 1 Sent Date': '2026-12-02T05:00:00Z', 'Original Message ID': '<campaign@example.test>'
};
const plan = (day, rows = [contacted], config = drafts) =>
  planOutreach({ mailbox: 'maria', now: date(day), rows, drafts: config });

test('a follow-up is due its gap in working days after the previous email, and weekends are closed', () => {
  const slow = { lists: { healthcare: { steps: [draft, draft, { ...draft, gap: 4 }] } } };
  assert.deepEqual(plan('2026-12-07', [contacted], slow).decisions[0], {
    list: 'healthcare', table: 'email_contacts', row: 1, step: 2, due: '2026-12-08', reason: 'not_due'
  });
  assert.equal(plan('2026-12-05').canSend, false);
  assert.equal(plan('2026-12-07').decisions[0].due, '2026-12-07');
  assert.equal(plan('2026-12-07').decisions[0].reason, 'eligible');
  assert.equal(plan('2026-12-25').canSend, false);
});

test('stops after reply or a gap in the saved draft sequence', () => {
  assert.equal(plan('2026-12-07', [{ ...contacted, Status: 'Responded' }]).decisions[0].reason, 'stopped');
  const gap = { lists: { healthcare: { steps: [draft, draft, {}, draft] } } };
  assert.equal(plan('2026-12-07', [contacted], gap).decisions[0].reason, 'draft_missing');
});

test('counts first sends against the daily limit and excludes duplicate new contacts', () => {
  const fresh = { _list: 'healthcare', _table: 'email_contacts' };
  const rows = [
    { ...contacted, 'Main Sent Date': '2026-12-07T02:00:00Z' },
    { ...fresh, row_number: 2, Email: contacted.Email.toUpperCase() },
    { ...fresh, row_number: 3, Email: 'new@example.test' }
  ];
  assert.deepEqual(plan('2026-12-07', rows).decisions.slice(1).map(row => row.reason), ['duplicate', 'daily_limit']);
});

test('a sector added on the Drafts page sends, and a removed one stops', () => {
  const row = { _list: 'm_schools', _table: 'el_m_schools', row_number: 2, Email: 'head@example.test' };
  const added = { lists: { m_schools: { label: 'Schools', steps: [draft] } } };
  assert.equal(plan('2026-12-07', [row], added).decisions[0].reason, 'eligible');
  added.lists.m_schools.archived = true;
  assert.deepEqual(plan('2026-12-07', [row], added).decisions, []);
});

test('follow-ups beyond the fifth are sent and counted', async () => {
  const { summarizeCampaign } = await import('./maintenance.mjs');
  const row = { ...contacted, _list: 'universities', _table: 'email_universities' };
  for (let step = 1; step <= 7; step++) row[`Follow-up ${step} Sent Date`] = '2026-12-01T05:00:00Z';
  const long = { lists: { universities: { steps: Array(9).fill(draft) } } };
  assert.equal(plan('2026-12-07', [row], long).decisions[0].step, 8);
  assert.equal(plan('2026-12-07', [row], long).decisions[0].reason, 'eligible');
  assert.equal(summarizeCampaign([row], date('2026-12-01'))['Total Mails Sent'], 7);
});

const received = date('2026-12-04');
const incoming = fields => normalizeIncoming([{
  from: 'contact@example.test', messageId: '<reply@example.test>',
  inReplyTo: '<campaign@example.test>', text: 'Can we book a call?', ...fields
}], 'maria@example.test', received);

test('matches forwarded replies by thread and stops outreach before AI classification', () => {
  const matches = matchReplies([contacted], incoming({ from: 'other@example.test' }), received);
  assert.equal(matches[0].Status, 'Responded');
  assert.equal(matches[0].replyText, 'Can we book a call?');
});

test('distinguishes opt-outs, bounces, auto-replies and unmatched messages', () => {
  const check = fields => matchReplies([contacted], incoming(fields), received)[0];
  assert.equal(check({ text: 'Please unsubscribe me' }).Status, 'Do Not Contact');
  assert.equal(check({ subject: 'Out of office' }).Status, undefined);
  assert.equal(check({ subject: 'Delivery failure', text: contacted.Email }).Status, 'Bounced');
  assert.equal(check({ from: 'unrelated@example.test', inReplyTo: '' }), undefined);
});

test('retains the existing classifier fallback and identifies it for review', () => {
  assert.deepEqual(parseLeadClass({ text: '{"class":"Hot","reason":"Asked for a call"}' }),
    { 'Lead Class': 'Hot', 'Lead Reason': 'Asked for a call', needsReview: false });
  assert.equal(parseLeadClass({ text: 'invalid' }).needsReview, true);
});

test('calls the model only for human replies and parses the response', async () => {
  const { classifyReply } = await import('./classifier.mjs');
  let calls = 0;
  const config = { apiKey: 'test-key', model: 'fixture', fetchReply: async (_url, request) => {
    calls++;
    const body = JSON.parse(request.body);
    assert.equal(body.model, 'fixture');
    assert.match(body.messages[1].content, /book a call/);
    return Response.json({ choices: [{ message: { content: '{"class":"Hot","reason":"Asked for a call"}' } }] });
  } };
  await assert.rejects(classifyReply({ kind: 'auto' }, config), /human replies/);
  assert.equal(calls, 0);
  assert.equal((await classifyReply({ kind: 'reply', replyText: 'Can we book a call?' }, config))['Lead Class'], 'Hot');
  assert.equal(calls, 1);
  const failure = await classifyReply({ kind: 'reply' }, { ...config, fetchReply: async () => new Response(null, { status: 503 }) });
  assert.equal(failure.needsReview, true);
});

test('mailbox settings change eligibility and support pausing', async () => {
  const { outreachScheduleDefaults } = await import('../../dashboard/src/lib/outreachAutomation.js');
  const automation = { ...outreachScheduleDefaults('maria'), gaps: [1, 1, 3, 3, 3], cadenceSeconds: 180 };
  const input = { mailbox: 'maria', rows: [contacted], drafts, now: date('2026-12-04'), automation };
  const result = planOutreach(input);
  assert.equal(result.cadenceSeconds, 180);
  assert.equal(result.decisions[0].due, '2026-12-03');
  assert.equal(result.decisions[0].reason, 'eligible');
  assert.equal(planOutreach({ ...input, automation: { ...automation, paused: true } }).canSend, false);
  assert.throws(() => planOutreach({ ...input, automation: { ...automation, gaps: [0] } }), /gap/);
});

test('recipient verification distinguishes invalid addresses, DNS failures and null MX', async () => {
  const { checkRecipient } = await import('./recipient.mjs');
  assert.equal(await checkRecipient('malformed'), 'INVALID_ADDRESS');
  assert.equal(await checkRecipient('lead@example.test', { skip: true }), 'CHECK_SKIPPED');
  const address = 'lead@example.test';
  assert.equal(await checkRecipient(address, { lookup: async () => [{ exchange: '.', priority: 0 }] }), 'DOMAIN_REFUSES_MAIL');
  assert.equal(await checkRecipient(address, { lookup: async () => [{ exchange: 'mx.example.test', priority: 10 }] }), 'DOMAIN_ACCEPTS_MAIL');
  assert.equal(await checkRecipient(address, { lookup: async () => { throw Object.assign(new Error(), { code: 'ETIMEOUT' }); } }), 'DOMAIN_UNCONFIRMED');
});
