// Disposable PostgreSQL only. No SMTP or IMAP connections.
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {startTesting} from './testing.mjs';
import {upgrade} from './safeguards.mjs';
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.pathname,'/outreach_test');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const admin=new pg.Client({connectionString:url.href});
await admin.connect();
const created=[];
let live,testing;
try{
 for(const name of ['testing_source','orbit_testing']){
   await admin.query('create database '+name);created.push(name)
 }
 url.pathname='/testing_source';
 process.env.DATABASE_URL=url.href;
 live=new pg.Client({connectionString:url.href});
 await live.connect();
 await live.query(await readFile('./schema.sql','utf8'));
 await live.query('set search_path=orbit_outreach,pg_catalog');
 await upgrade(live);
 const box=(await live.query("insert into mailbox(address,display_name,secret_ref,verified_at,checked_at,enabled) values('sender@example.org','Sender','never-copy',now(),now(),true) returning *")).rows[0];
 process.env.DELIVERY='on';process.env.SYNC='on';
 await assert.rejects(startTesting(url.href,live));
 url.pathname='/orbit_testing';
 testing=await startTesting(url.href,live);
 const call=(op,data)=>testing.request({op,...data});
 const to='personal@example.org',mail={box:box.id,to,independent:true,requestId:randomUUID(),body:'Hello',subject:'Trial'};
 assert.deepEqual((await call('status')).approved,[]);
 await assert.rejects(call('manual',mail),/approved/);
 await call('approveTest',{email:to,allow:true});
 await assert.rejects(call('manual',{...mail,bcc:'unknown@example.org'}),/approved/);
 await assert.rejects(call('manual',{...mail,cc:'unknown@example.org'}),/approved/);
 await assert.rejects(call('import',{rows:[{email:'unknown@example.org'}]}),/approved/);
 await assert.rejects(call('box',{}),/Live/);
 await call('manual',mail);
 const out=[];
 await testing.processBox(live,box,async(_,m)=>{out.push(m)});
 assert.equal(out.length,1);assert.equal(out[0].to,to);assert.equal(out[0].subject,mail.subject);
 const count=async table=>(await live.query('select count(*)::int n from '+table)).rows[0].n;
 assert.equal(await count('manual'),0);assert.equal(await count('test_usage'),1);
 await call('manual',{...mail,requestId:randomUUID()});
 await call('approveTest',{email:to,allow:false});
 assert.ok((await call('queue')).some(r=>r.state==='cancelled'));
 const reply={from:{value:[{address:to}]},text:'Thanks',inReplyTo:out[0].messageId,attachments:[]};
 assert.equal(await testing.incoming(box,1,1,reply),true);
 assert.equal(await testing.incoming(box,1,2,{...reply,inReplyTo:'unrelated'}),false);
 assert.equal(+((await call('status')).unread),1);
 for(const table of ['suppression','contact','inbox','manual','delivery'])assert.equal(await count(table),0);
 const contact='automation@example.org';
 await call('approveTest',{email:contact,allow:true});
 const {id:sector}=await call('sector',{name:'Test'});
 await call('import',{sector,rows:[{email:contact,company:'Example',row:{F1:'Test'},zone:'Australia/Sydney'}]});
 await call('permission',{emails:[contact],evidence:'Approved by fixture'});
 const settings={...(await call('status')).config.value.settings,identity:'Orbit test',startAt:'2020-01-01T00:00'};
 await call('save',{revision:0,value:{settings,days:[0,1,2,3,4,5,6],holidays:[],gaps:[2,0,1],subject:'Migration support',design:{subjects:['','Re: Migration support']},drafts:['First','Follow 1','Follow 2','Follow 3'],signature:'Regards'}});
 await live.query('update mailbox set next_send_at=null,checked_at=now()');
 const db=new pg.Client({connectionString:url.href});
 await db.connect();
 try{
   await db.query('set search_path=orbit_outreach,pg_catalog');
   await db.query('update mailbox set next_send_at=null');
   await testing.prepare();
   await testing.processBox(live,box,async(_,m)=>{out.push(m)});
   assert.equal(out.length,2);assert.equal(out[1].to,contact);
   assert.equal(out[1].headers?.['List-Unsubscribe'],undefined);
   assert.equal(out[1].headers?.['List-Unsubscribe-Post'],undefined);
   assert.doesNotMatch(out[1].text+out[1].html,/workspace=test|Unsubscribe|Internal test only/);
   const gap=(await db.query('select extract(epoch from b.due_at-a.accepted_at) n from delivery a join delivery b using(contact_id) where a.step=0 and b.step=1')).rows;
   assert.equal(+gap[0].n,120);
   const auto={from:{value:[{address:contact}]},subject:'Automatic reply',text:'Out of office',inReplyTo:out[1].messageId,attachments:[]};
   assert.equal(await testing.incoming(box,1,3,auto),true);
   const original=(await call('status')).config.value;
   const updated=await call('save',{revision:1,value:{...original,gaps:[0,0,0],drafts:['Changed initial','Fresh wording','Next reminder','Last reminder']}});
   assert.equal(updated.updated,1);
   for(let i=2;i<=4;i++){
     await live.query('update mailbox set next_send_at=null,checked_at=now()');
     await db.query('update mailbox set next_send_at=null');
     await testing.processBox(live,box,async(sender,m)=>{assert.equal(sender.id,box.id);out.push(m)});
     assert.equal(out[i].inReplyTo,undefined);
     assert.equal(out[i].references,undefined);
     assert.doesNotMatch(out[i].subject,/^Re:|Orbit Test/);
     assert.doesNotMatch(out[i].text+out[i].html,/ IST|Unsubscribe|workspace=test/);
     assert.equal(out[i].text.match(/From: /g).length,i-1);
     assert.doesNotMatch(out[i].html,/Changed initial/)
   }
   assert.equal(new Set(out.slice(1).map(m=>m.subject)).size,4);
   assert.equal(out[2].subject,'Following up on Migration support');
   assert.match(out[4].text,/Last reminder[\s\S]*Next reminder[\s\S]*Fresh wording[\s\S]*First/);
   assert.equal((await db.query("select count(*) n from delivery where state='pending'")).rows[0].n,'0');
   const originalRows=await call('contacts');
   const row=originalRows.find(c=>c.email===contact);
   const patch={contacts:[{id:row.id,original:row.fields}],fields:{Industry:'Healthcare'}};
   assert.equal((await call('bulkEditFields',patch)).count,1);
   const cells=[{rowId:row.id,column:'Industry',original:'Healthcare',value:'Allied health'},
     {rowId:row.id,column:'Designation',original:'',value:'Practice manager'}];
   assert.equal((await call('sheetCells',{cells})).count,2);
   await assert.rejects(call('sheetCells',{cells}),/cell changed/);
   await assert.rejects(call('sheetCells',{cells:[{...cells[0],column:'Email ID'}]}),/editable cells/);

   await assert.rejects(call('bulkEditFields',patch),/changed/);
   assert.equal((await call('contacts')).find(c=>c.id===row.id).fields.Industry,'Allied health');
   await db.query("insert into suppression(email,reason) values($1,'reply')",[contact]);
   await db.query('update enrollment set stopped_at=now() where contact_id=$1',[row.id]);
   await call('startTest',{run:randomUUID(),box:box.id,to:contact,restartAfterReply:true,
     steps:[{subject:'Migration support',body:'Replay',html:'<p>Replay</p>',minutes:0}]});
   assert.equal((await call('queue',{state:'pending'})).length,1);
   assert.equal((await call('deleteContacts',{contacts:[{id:row.id}]})).count,1);
   assert.ok(!(await call('contacts')).some(c=>c.id===row.id));
   assert.equal((await call('queue',{state:'pending'})).length,0);
   assert.equal((await call('queue',{state:'accepted'})).filter(m=>m.email===contact).length,4);
   assert.equal(await count('contact'),0);
   assert.equal(await count('delivery'),0);
   assert.equal((await db.query("select secret_ref from mailbox")).rows[0].secret_ref,'shared')
 }finally{await db.end()}
 console.log('Isolated database, approval, revocation, delivery and reply checks passed');
}finally{
 await testing?.close();await live?.end();
 for(const db of created)await admin.query('drop database '+db);
 await admin.end()
}
