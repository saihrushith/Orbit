import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createWorker } from './service.mjs';
import * as queue from './queue.mjs';

const schema = await readFile(new URL('./worker.sql', import.meta.url), 'utf8');
const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();
const actor = { actor: '1', actorName: 'Sai' };

async function fixture({ signedIn = true } = {}) {
  const pg = new PGlite();
  await pg.exec(schema);
  await pg.exec(schema); // runs at every start
  if (signedIn) await pg.query('UPDATE orbit_linkedin_state SET signed_in = true');
  const query = async (sql, params) => { const r = await pg.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows || r.rows.length }; };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const add = async (slug, extra = {}) => (await pg.query(
    `INSERT INTO orbit_linkedin_message (profile_url, body, send_at, actor, test_only, state, attempted_at, finished_at, person_name)
     VALUES ($1, 'Hi', now() + $2::interval, '1', $3, $4, $5, $5, $6) RETURNING id`,
    [`https://www.linkedin.com/in/${slug}/`, extra.in ?? '-1 minute', extra.test ?? false, extra.state ?? 'scheduled', extra.at ?? null, extra.name ?? null])).rows[0].id;
  const states = async () => Object.fromEntries((await pg.query('SELECT profile_url, state FROM orbit_linkedin_message')).rows.map(r => [r.profile_url.split('/')[4], r.state]));
  return { pg, pool, add, states };
}

test('reads every way of writing a profile link and refuses other links', () => {
  for (const link of ['https://www.linkedin.com/in/Jane-Doe-1/', 'linkedin.com/in/jane-doe-1?utm=x', 'https://in.linkedin.com/in/jane-doe-1/details/skills', ' http://www.linkedin.com/in/jane-doe-1#a ']) {
    assert.equal(queue.profileUrl(link), 'https://www.linkedin.com/in/jane-doe-1/');
  }
  assert.equal(queue.profileUrl('https://www.linkedin.com/in/ACoAAB12xY'), 'https://www.linkedin.com/in/ACoAAB12xY/');
  for (const link of ['', 'https://www.linkedin.com/company/orbit', 'https://linkedin.com.evil.test/in/jane', 'https://evil.test/in/jane', 'https://user@www.linkedin.com/in/jane', 'https://www.linkedin.com/in/%2e%2e%2fx']) {
    assert.equal(queue.profileUrl(link), null, link);
  }
});

test('schedules, refuses bad input and keeps to the daily limit', async () => {
  const { pool } = await fixture();
  const sendAt = inAnHour();
  const base = { links: ['linkedin.com/in/a1', 'linkedin.com/in/A1/', 'linkedin.com/in/b2'], body: ' Hello ', sendAt, ...actor };
  assert.deepEqual(await queue.schedule(pool, base), { added: 2 });
  assert.deepEqual(await queue.schedule(pool, base), { added: 0 }); // a repeated request adds nothing
  await assert.rejects(queue.schedule(pool, { ...base, links: ['example.com'] }), /Not a LinkedIn profile link/);
  await assert.rejects(queue.schedule(pool, { ...base, body: ' ' }), /Write the message/);
  await assert.rejects(queue.schedule(pool, { ...base, sendAt: '2020-01-01T00:00:00Z' }), /not passed/);
  await queue.settings(pool, { dailyCap: 3 });
  await assert.rejects(queue.schedule(pool, { ...base, links: ['linkedin.com/in/c3', 'linkedin.com/in/d4'] }), /2 of 3 messages. There is room for 1 more/);
  const { messages, account } = await queue.overview(pool);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].body, 'Hello');
  assert.equal(account.daily_cap, 3);
  const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString();
  await queue.edit(pool, { id: messages[0].id, body: 'New', sendAt: tomorrow });
  await queue.cancel(pool, { id: messages[0].id });
  await assert.rejects(queue.cancel(pool, { id: messages[0].id }), /already gone out/);
  await assert.rejects(queue.edit(pool, { id: messages[0].id, body: 'x', sendAt: tomorrow }), /already gone out/);
  await assert.rejects(queue.settings(pool, { dailyCap: 100 }), /1 to 25/);
});

test('sends one at a time, in order, with a gap', async () => {
  const { pg, pool, add, states } = await fixture();
  await add('later', { in: '1 hour' });
  await add('second', { in: '-1 minute' });
  await add('first', { in: '-5 minutes' });
  const job = await queue.claim(pool);
  assert.match(job.profile_url, /first/);
  assert.equal(await queue.claim(pool), null); // the gap
  await queue.finish(pool, job.id, { state: 'sent', name: 'First' });
  await pg.query(`UPDATE orbit_linkedin_message SET attempted_at = now() - interval '4 minutes' WHERE id = $1`, [job.id]);
  assert.match((await queue.claim(pool)).profile_url, /second/);
  assert.deepEqual(await states(), { later: 'scheduled', second: 'sending', first: 'sent' });
});

test('nothing goes out while signed out or paused, over the limit or long overdue', async () => {
  const signedOut = await fixture({ signedIn: false });
  await signedOut.add('a1');
  assert.equal(await queue.claim(signedOut.pool), null);
  const { pg, pool, add, states } = await fixture();
  await add('old', { in: '-7 hours' });
  await add('now');
  await queue.settings(pool, { paused: true });
  assert.equal(await queue.claim(pool), null);
  await queue.settings(pool, { paused: false, dailyCap: 1 });
  const done = await add('done', { state: 'sent', at: new Date().toISOString() });
  await pg.query(`UPDATE orbit_linkedin_message SET attempted_at = now() - interval '4 minutes' WHERE id = $1`, [done]);
  // the 4 minutes can fall on the previous day just after midnight, so the limit is checked against the same clock
  const sameDay = (await pg.query(`SELECT ((now() - interval '4 minutes') AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date AS y`)).rows[0].y;
  if (sameDay) assert.equal(await queue.claim(pool), null);
  assert.equal((await states()).old, 'missed');
});

test('a message cut off by a restart is never sent again by itself', async () => {
  const { pool, add, states } = await fixture();
  await add('a1', { state: 'sending' });
  await queue.recover(pool);
  assert.equal(await queue.claim(pool), null);
  assert.deepEqual(await states(), { a1: 'needs_review' });
});

test('matches replies by name, but not when two people share it', async () => {
  const { pool, add } = await fixture();
  const at = new Date(Date.now() - 3_600_000).toISOString();
  await add('a1', { state: 'sent', at, name: 'Asha Rao' });
  await add('b1', { state: 'sent', at, name: 'Same Name' });
  await add('b2', { state: 'sent', at, name: 'Same Name' });
  assert.deepEqual((await queue.awaitingReply(pool)).map(p => p.name), ['Asha Rao']);
  assert.deepEqual(await queue.awaitingReply(pool), []); // once an hour
  await queue.markReplied(pool, ['Asha Rao']);
  assert.equal((await queue.overview(pool)).messages.filter(m => m.replied_at).length, 1);
});

test('a security check puts the message back and stops everything until someone signs in', async () => {
  const { pool, add, states } = await fixture();
  await add('a1');
  const page = { // a page that lands on LinkedIn's check
    goto: async () => {}, url: () => 'https://www.linkedin.com/checkpoint/challenge/x',
    locator: () => ({ first: () => ({ waitFor: async () => { throw new Error('timeout'); } }) })
  };
  const worker = createWorker({ pool, browser: { use: work => work(page) }, log: { error() {} } });
  assert.equal(await worker.tick(), 'blocked');
  assert.deepEqual(await states(), { a1: 'scheduled' });
  assert.equal((await queue.overview(pool)).account.paused_reason, 'checkpoint');
  assert.equal(await queue.claim(pool), null);
  await queue.signedIn(pool);
  assert.equal((await queue.overview(pool)).account.paused_reason, null);
  await queue.setState(pool, { paused: 'restricted' });
  await queue.signedIn(pool);
  assert.equal((await queue.overview(pool)).account.paused_reason, 'restricted');
});
