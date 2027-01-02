import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { apiKey } from './keys.mjs';
import * as queue from './queue.mjs';
import { createApi } from './service.mjs';

const schema = await readFile(new URL('./worker.sql', import.meta.url), 'utf8');
const soon = () => new Date(Date.now() + 3_600_000).toISOString();

async function fixture(before = '') {
  const pg = new PGlite();
  await pg.exec('CREATE TABLE IF NOT EXISTS work_holidays (day date PRIMARY KEY, name text)');
  if (before) await pg.exec(before);
  await pg.exec(schema);
  await pg.exec(schema); // runs at every start
  const query = async (sql, params) => { const r = await pg.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows || r.rows.length }; };
  return { pg, pool: { query } };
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

test('schedules, reminds only the person who scheduled it, and keeps what they did', async () => {
  const { pg, pool } = await fixture();
  const base = { links: ['linkedin.com/in/a1', 'linkedin.com/in/A1/', 'linkedin.com/in/b2'], body: ' Hello ', sendAt: soon(), actor: '1', actorName: 'Sai' };
  assert.deepEqual(await queue.schedule(pool, base), { added: 2 });
  assert.deepEqual(await queue.schedule(pool, base), { added: 0 }); // a repeated request adds nothing
  await assert.rejects(queue.schedule(pool, { ...base, links: ['example.com'] }), /Not a LinkedIn profile link/);
  await assert.rejects(queue.schedule(pool, { ...base, body: ' ' }), /Write the message/);
  await assert.rejects(queue.schedule(pool, { ...base, sendAt: '2020-01-01T00:00:00Z' }), /not passed/);
  const [a, b] = (await queue.list(pool)).messages;
  assert.equal(a.body, 'Hello');
  assert.deepEqual(await queue.due(pool, { actor: '1' }), { due: [] });
  await pg.query(`UPDATE orbit_linkedin_message SET send_at = now() - interval '1 minute' WHERE id = $1`, [a.id]);
  await pg.query("UPDATE orbit_linkedin_message SET review_day=(now() AT TIME ZONE 'Asia/Kolkata')::date WHERE id=$1",[a.id]);
  await queue.reviewSettings(pool,{actor:'1',paused:false,opens:'09:30',closes:'18:30',dailyLimit:30});
  assert.deepEqual((await queue.due(pool, { actor: '1' })).due.map(m => m.id), [a.id]);
  assert.deepEqual(await queue.due(pool, { actor: '2' }), { due: [] });

  await assert.rejects(queue.replied(pool, { id: a.id }), /has changed/);
  await queue.sent(pool, { id: a.id });
  await queue.replied(pool, { id: a.id });
  assert.deepEqual(await queue.due(pool, { actor: '1' }), { due: [] });
  await assert.rejects(queue.sent(pool, { id: a.id }), /has changed/);
  await queue.edit(pool, { id: b.id, body: 'New', sendAt: soon() });
  await queue.cancel(pool, { id: b.id });
  await assert.rejects(queue.edit(pool, { id: b.id, body: 'x', sendAt: soon() }), /has changed/);
});

const istDay = (ms) => new Date(ms + 19_800_000).toISOString().slice(0, 10);

test('a saved set follows up on working days until they reply', async () => {
  const { pg, pool } = await fixture();
  const steps = [{ body: 'First' }, { body: 'Second', days: 2 }, { body: 'Third', days: 5 }];
  const { id: planId } = await queue.savePlan(pool, { name: ' Nurses ', steps });
  for (const wrong of [[], [{ body: ' ' }], [{ body: 'a' }, { body: 'b' }], [{ body: 'a' }, { body: 'b', days: 0 }], Array(6).fill({ body: 'a', days: 1 })]) {
    await assert.rejects(queue.savePlan(pool, { name: 'x', steps: wrong }), { status: 400 });
  }
  const sendAt = soon();
  const job = { links: ['linkedin.com/in/a1', 'linkedin.com/in/b2'], planId, sendAt, actor: '1', actorName: 'Sai' };
  assert.deepEqual(await queue.schedule(pool, job), { added: 2 });
  assert.deepEqual(await queue.schedule(pool, { ...job, sendAt: new Date(Date.parse(sendAt) + 60_000).toISOString() }), { added: 0 }); // already waiting
  await queue.savePlan(pool, { id: planId, name: 'Nurses', steps: [{ body: 'Changed' }] }); // people already started keep their messages

  // The second day from now is a holiday, so the follow-up comes on the next day that is neither that nor a Sunday.
  const day = 86_400_000;
  await pg.query('INSERT INTO work_holidays VALUES ($1)', [istDay(Date.now() + 2 * day)]);
  let wanted = Date.now() + 3 * day;
  if (new Date(wanted + 19_800_000).getUTCDay() === 0) wanted += day;
  const of = async (slug) => (await queue.list(pool)).messages.filter(m => m.profile_url.includes(slug)).sort((x, y) => x.id - y.id);
  const [a] = await of('a1');
  const [b] = await of('b2');
  assert.deepEqual([a.body, a.step, a.followups], ['First', 0, 2]);
  const { next } = await queue.sent(pool, { id: a.id });
  assert.equal(istDay(next.getTime()), istDay(wanted));
  assert.equal(istDay(next.getTime()) + next.toISOString().slice(10), istDay(wanted) + sendAt.slice(10)); // the same time of day
  await assert.rejects(queue.sent(pool, { id: a.id }), /has changed/); // pressing twice does not add a second follow-up
  let talk = await of('a1');
  assert.deepEqual(talk.map(m => [m.body, m.state, m.step, m.followups, m.thread, m.actor]), [['First', 'sent', 0, 2, a.id, '1'], ['Second', 'scheduled', 1, 2, a.id, '1']]);

  await queue.sent(pool, { id: talk[1].id });
  talk = await of('a1');
  await queue.replied(pool, { id: talk[2].id }); // pressed on the waiting follow-up
  talk = await of('a1');
  assert.deepEqual(talk.map(m => [m.body, m.state, Boolean(m.replied_at)]), [['First', 'sent', false], ['Second', 'sent', true], ['Third', 'cancelled', false]]);
  await assert.rejects(queue.replied(pool, { id: a.id }), /has changed/);
  await assert.rejects(queue.replied(pool, { id: b.id }), /has changed/); // nothing was sent to b yet
  assert.equal((await of('b2'))[0].state, 'scheduled');

  await queue.sent(pool, { id: b.id });
  await queue.sent(pool, { id: (await of('b2'))[1].id });
  assert.deepEqual(await queue.sent(pool, { id: (await of('b2'))[2].id }), { next: null }); // the last one ends it
  await queue.deletePlan(pool, { id: planId });
  await assert.rejects(queue.schedule(pool, job), /were deleted/);
  assert.deepEqual((await queue.list(pool)).plans, []);
});

test('upgrades the table the automatic sender used, keeping its messages', async () => {
  const old = execFileSync('git', ['show', '80578eb:vps-db/linkedin/worker.sql'], { cwd: new URL('.', import.meta.url), encoding: 'utf8' });
  const { pg, pool } = await fixture(`${old}; INSERT INTO orbit_linkedin_message (profile_url, body, send_at, actor, state) VALUES ('u1','Keep',now(),'1','scheduled'), ('u2','Old',now(),'1','failed')`);
  assert.deepEqual((await queue.list(pool)).messages.map(m => [m.body, m.state]), [['Keep', 'scheduled'], ['Old', 'cancelled']]);
  assert.equal((await pg.query(`SELECT to_regclass('public.orbit_linkedin_state') AS t`)).rows[0].t, null);
});

test('answers only with the key, and no longer has a sign-in page', async () => {
  const { pool } = await fixture();
  const secret = 's'.repeat(40);
  const server = createApi({ pool, secret });
  await new Promise(done => server.listen(0, done));
  const base = `http://localhost:${server.address().port}`;
  const post = (path, key) => fetch(base + path, { method: 'POST', headers: { 'x-orbit-linkedin-key': key ?? '' }, body: '{"actor":"1"}' });
  try {
    assert.equal((await post('/api/due')).status, 401);
    assert.deepEqual(await (await post('/api/due', apiKey(secret))).json(), { success: true, due: [] });
    assert.equal((await post('/api/constructor', apiKey(secret))).status, 404);
    assert.equal((await fetch(`${base}/login`)).status, 404);
    assert.equal((await fetch(`${base}/health`)).status, 200);
  } finally { server.closeAllConnections(); server.close(); }
});

test('CSV-backed lead data, personalized drafts, daily release, confirmation and reply are connected', async () => {
  const { pg,pool }=await fixture();
  const actor='fixture-admin';
  try{
    const leads=[
      {full_name:'Asha Rao',profile_url:'https://www.linkedin.com/in/asha-demo/',company:'Fixture Health',role:'Manager',custom_variable_1:'Nursing'},
      {full_name:'Maya Jones',profile_url:'https://www.linkedin.com/in/maya-demo/',company:'Fixture Dental',role:'Manager',custom_variable_1:'Hiring'}
    ];
    assert.deepEqual(await queue.importLeads(pool,{actor,leads}),{added:2,skipped:0});
    assert.deepEqual(await queue.importLeads(pool,{actor,leads}),{added:0,skipped:2});
    const ids=(await queue.list(pool,{actor})).leads.map(l=>l.id);
    const {id:planId}=await queue.savePlan(pool,{name:'Fixture',steps:[
      {body:'Hi {{firstName}} at {{company}}'}, {days:2,body:'Following up about {{customVariable1}}'}
    ]});
    const when='2027-01-02T04:30:00Z';
    await queue.schedule(pool,{actor,leadIds:ids,planId,sendAt:when},Date.parse(when));
    const first=(await queue.list(pool,{actor})).messages.find(m=>m.body==='Hi Asha at Fixture Health');
    assert.ok(first);
    await assert.rejects(queue.sent(pool,{actor,id:first.id}),{status:409});
    assert.equal((await queue.list(pool,{actor:'other-admin'})).leads.length,0);
    assert.equal((await queue.list(pool,{actor:'other-admin'})).messages.length,0);
    assert.equal((await pg.query('SELECT * FROM public.orbit_linkedin_release_due($1)',[when])).rows[0].released,0);
    await queue.reviewSettings(pool,{actor,paused:false,opens:'09:30',closes:'18:30',dailyLimit:1});
    assert.equal((await pg.query('SELECT * FROM public.orbit_linkedin_release_due($1)',['2027-01-02T03:05:00Z'])).rows[0].released,0);
    assert.equal((await pg.query('SELECT * FROM public.orbit_linkedin_release_due($1)',[when])).rows[0].released,1);
    assert.equal((await pg.query('SELECT * FROM public.orbit_linkedin_release_due($1)',[when])).rows[0].released,0);
    const ready=(await queue.list(pool,{actor})).messages.find(m=>m.review_day==='2027-01-02');
    await assert.rejects(queue.sent(pool,{actor:'another',id:ready.id}),{status:409});
    await queue.sent(pool,{actor,id:ready.id});
    const next=(await queue.list(pool,{actor})).messages.find(m=>m.step===1);
    assert.ok(next?.body.startsWith('Following up about'));
    await queue.replied(pool,{actor,id:ready.id,note:'Fixture reply'});
    const result=await queue.list(pool,{actor});
    assert.equal(result.messages.find(m=>m.id===next.id).state,'cancelled');
    assert.equal(result.messages.find(m=>m.id===ready.id).reply_note,'Fixture reply');
    assert.equal(result.leads.find(l=>l.profile_url===ready.profile_url).status,'Replied');
    assert.ok(result.activity.some(a=>a.kind==='Ready for review'));
    assert.ok(result.activity.some(a=>a.kind==='Reply recorded'));
  }finally{await pg.close()}
});
