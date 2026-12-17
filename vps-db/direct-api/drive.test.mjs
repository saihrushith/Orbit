import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {listUrl,openDrive,redirect} from './drive.mjs';

test('Drive filters exclude trash and escape names, scope shared drives and page results',()=>{
  const shared=new URL(listUrl({view:'shared',query:"Sam's"})).searchParams;
  assert.match(shared.get('q'),/trashed=false.*sharedWithMe=true/);
  assert.ok(shared.get('q').includes("Sam\\'s"));
  const team=new URL(listUrl({view:'team',drive:'123456',page:'second'})).searchParams;
  assert.equal(team.get('corpora'),'drive');
  assert.equal(team.get('driveId'),'123456');
  assert.equal(team.get('pageToken'),'second');
  assert.throws(()=>listUrl({view:'team'}));
});

test('OAuth setup, identity, state, encrypted persistence and disconnect',{skip:!process.env.PGLITE_MODULE},async()=>{
 const {PGlite}=await import(process.env.PGLITE_MODULE);
 const pg=new PGlite();
 try {
 await pg.exec('CREATE SCHEMA orbit_mapping;CREATE TABLE orbit_mapping.sources(actor text,config jsonb,enabled boolean)');
 const pool={query:async(...args)=>{const r=await pg.query(...args);return {...r,rowCount:r.rows.length||r.affectedRows};}};
 let challenge;
 const client=()=>({
 generateAuthUrl:opts=>{challenge=opts;return 'https://accounts.google.com';},
 getToken:async opts=>{assert.ok(opts.codeVerifier);return {tokens:{refresh_token:'private-token',scope:challenge.scope.join(' ')}};},
 verifyIdToken:async()=>({getPayload:()=>({email_verified:true,email:'test@example.org',sub:'test'})})
 });
 const key=randomBytes(32).toString('hex');
 const drive=await openDrive(pool,key,client);
 const actor='alice';
 const raw=JSON.stringify({web:{project_id:'orbit-outreach-508707',client_id:'797607305893-test.apps.googleusercontent.com',client_secret:'test-secret-123',redirect_uris:[redirect]}});
 await drive.handle({actor,op:'driveSetup',raw});
 const {state}=await drive.handle({actor,op:'driveStart'});
 assert.equal(challenge.code_challenge_method,'S256');
 const finish={actor,op:'driveFinish',config:{state,code:'abc'}};
 await assert.rejects(drive.handle({...finish,actor:'bob'}));
 await assert.rejects(drive.handle({...finish,config:{state:'fake',code:'abc'}}));
 await drive.handle(finish);
 await assert.rejects(drive.handle(finish));
 assert.equal((await drive.status('bob')).configured,false);
 const stored=(await pg.query('SELECT account FROM orbit_mapping.drive_accounts')).rows[0].account;
 assert.ok(!Buffer.from(stored).includes('private-token'));
 assert.equal((await (await openDrive(pool,key,client)).status(actor)).email,'test@example.org');
 await drive.handle({actor,op:'driveDisconnect'});
 assert.equal((await drive.status(actor)).email,undefined);
 }finally{await pg.close();}
});
