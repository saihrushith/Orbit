import {upgrade,classify} from './safeguards.mjs';
import {randomUUID} from 'node:crypto';
import nodemailer from 'nodemailer';
import {simpleParser} from 'mailparser';
import {receive,envelope,recoverHtml,recoverRecipients} from './mail.mjs';
import {action,open,suppress} from './api.mjs';
import {plan,dispatch,previewSelection} from './dispatch.mjs';
import {DateTime} from 'luxon';
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {readFile} from 'node:fs/promises';
test('isolated schema',async()=>{
 assert.equal(new URL(process.env.DATABASE_URL).pathname,'/outreach_test');
 const db=new pg.Client({connectionString:process.env.DATABASE_URL});
 await db.connect();
 try{
 await db.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
 await db.query('set search_path=orbit_outreach,pg_catalog');
 await db.query('update config set paused=true'); // legacy default
 await upgrade(db);await upgrade(db);
 assert.equal(classify({text:'STOP'}),'Opt-out');
 assert.equal(classify({text:'Interested\nOn Wednesday wrote:\nUnsubscribe'}),'Hot');
 assert.equal(classify({text:'Out',headers:new Map([['auto-submitted','auto-replied']])}),'Automated');
 assert.equal((await db.query('select paused from config')).rows[0].paused,false);
 process.env.MAIL_KEY='ab'.repeat(32);
 process.env.MAIL_DOMAINS='example.org';
 const call=p=>action(db,p,async box=>assert.equal(open(box),'test-only'));
 const sector=(await call({op:'sector',name:'Health'})).id;
 const rows=[1,2,3].map(i=>({email:i+'@example.com',company:'test',row:{F1:'Sam'},zone:'Australia/Sydney'}));
 assert.equal((await call({op:'import',sector,rows})).added,3);
 assert.equal((await call({op:'import',sector,rows})).added,0);
 const allContacts=await call({op:'contacts'});
 const lead=allContacts[2];
 assert.equal((await call({op:'contactCounts',sector})).reduce((n,r)=>n+r.n,0),allContacts.length);
 assert.equal((await call({op:'contacts',exportRows:true,after:allContacts[0].id})).length,allContacts.length-1);
 assert.equal((await call({op:'priority',ids:[lead.id]})).count,1);
 const ids=[];
 for(const i of [1,2])ids.push((await call({op:'box',address:i+'@example.org',name:'sender',password:'test-only'})).id);
 await db.query("update mailbox set display_name='sender'");
 assert.equal((await call({op:'status'})).boxes[0].display_name,'Sender');
 await call({op:'enable',ids,enabled:true});
 await call({op:'pause',paused:true});await upgrade(db);
 await db.query('begin');
 try{
   await db.query(`insert into inbox(mailbox_id,folder,uid_validity,uid,contact_id,received_at,sender,rating)
    select $1,'INBOX',1,n,id,stamp::timestamptz,email,rating from contact cross join (values
    (1,'2025-01-31T08:00Z','Warm'),(2,'2025-02-01T09:00Z','Hot'),(3,'2025-02-01T10:00Z','Neutral'),
    (4,'2025-02-01T11:00Z','Automated'),(5,'2025-02-01T12:00Z','Bounced')) f(n,stamp,rating) where id=$2`,[ids[0],lead.id]);
   await db.query(`insert into manual(mailbox_id,recipient,subject,body,reply_to,message_id,accepted_at,state)
   values($1,'demo@example.org','reply','text','thread','outbound-test','2025-01-31T09:00Z','accepted')`,[ids[0]]);
   assert.equal((await call({op:'folderCounts',box:ids[0]})).find(x=>x.kind==='Hot').n,1);
   const metrics=await call({op:'insights',box:ids[0]});
   const total=metrics.find(x=>x.period==='Total');
   assert.deepEqual([total.hot,total.warm,total.replies,total.automated,total.bounced,total.direct,total.active],[1,0,1,1,1,1,2]);
   assert.equal(metrics.find(x=>x.period==='2025-01').warm,1);
   assert.equal((await call({op:'insights',to:'2025-01-31'}))[0].warm,1);
   assert.equal((await call({op:'insights',box:ids[1]})).length,0);
   assert.equal((await call({op:'stageProgress'}))[0].sent,1);
 }finally{await db.query('rollback')}
 // Explicit, user-initiated sends work before a campaign exists and while paused.
 process.env.DELIVERY='on';process.env.SYNC='on';
 await db.query('update mailbox set checked_at=now()');
 const direct={op:'manual',independent:true,requestId:randomUUID(),box:ids[0],to:'studio@example.com',company:'Test',subject:'Hello',body:'Hey',html:'<strong>Hey</strong><script>bad()</script>'};
 assert.deepEqual(await call(direct),await call(direct));
 const scheduled=(await call({op:'queue'}))[0];
 await call({op:'reschedule',manual:true,messageId:scheduled.message_id,when:DateTime.now().plus({days:1}).toISO()});
 const out=[];
 const run=()=>dispatch(db,ids[0],async(_,message)=>{out.push(message)});
 await run();assert.equal(out.length,0);
 await call({op:'reschedule',manual:true,messageId:scheduled.message_id});
 await call({op:'manualPause',paused:true});await run();assert.equal(out.length,0);
 await call({op:'manualPause',paused:false});await run();await run();
 assert.equal(out.length,1);assert.equal(out[0].html,'<strong>Hey</strong>');
 assert.equal((await call({op:'outgoing',messageId:scheduled.message_id})).state,'accepted');
 assert.equal((await call({op:'status'})).config.paused,true);
 const trial={op:'startTest',run:randomUUID(),box:ids[0],to:'studio@example.com',steps:[0,0,2,1].map((minutes,i)=>({minutes,subject:'Trial '+i,body:'Example',html:'<p>Hello</p>'}))};
 await assert.rejects(call({...trial,to:'bad,second@example.com'}));
 await call(trial);await call(trial);
 const progress=()=>call({op:'testProgress',run:trial.run});
 assert.equal((await progress()).length,1);
 const at=DateTime.now().plus({seconds:2});
 const simulate=async time=>{
   await db.query('update mailbox set checked_at=$1,next_send_at=null where id=$2',[time.toISO(),ids[0]]);
   await dispatch(db,ids[0],async(_,m)=>{assert.equal(m.to,trial.to);assert.match(m.subject,/^\[Test\]/);return {at:time}},time)
 };
 await simulate(at);await simulate(at);await simulate(at.plus({minutes:1}));
 assert.deepEqual((await progress()).map(x=>x.state),['accepted','accepted','pending']);
 await simulate(at.plus({minutes:2}));await simulate(at.plus({minutes:3}));
 assert.equal((await progress()).filter(x=>x.state==='accepted').length,4);
 const cancelRun=randomUUID();
 await call({...trial,run:cancelRun});await call({op:'stopTest',run:cancelRun});
 assert.equal((await call({op:'testProgress',run:cancelRun}))[0].state,'cancelled');
 await db.query("delete from manual where recipient='studio@example.com';update mailbox set next_send_at=null,checked_at=null");
 process.env.DELIVERY='off';process.env.SYNC='off';
 const letter=await call({name:'Intro',...direct,op:'saveLetter'});
 assert.equal((await call({op:'letter',id:letter.id})).value.html,'<strong>Hey</strong>');
 await call({op:'deleteLetter',id:letter.id});
 const value={rich:['<b>Hi {F1}</b><p><br></p>'],settings:{domainLimit:10,identity:"Orbit, Sydney",startAt:"2020-01-01T00:00",fresh:2,limit:5,start:'00:00',end:'23:59',min:300,max:304},subject:'Hi {F1}',signature:'{Sender Name}',drafts:['Hello','Following up'],gaps:[1],days:[0,1,2,3,4,5,6],holidays:[]};
 await db.query('update config set paused=false'); // simulate a pristine installation after testing explicit hold
 const part={op:'keep',section:'calendar',revision:0,value:{gaps:[0,0,0],holidays:['2027-01-01']}};
 await call(part);await assert.rejects(call(part),/teammate/);
 await call({...part,section:'drafts',value:{drafts:['','','',''],gaps:[0,0,0],rich:[],signature:'',subject:''}});
 await call({...part,section:'schedule',value:{days:[],settings:{}}});
 assert.equal((await call({op:'work'})).length,3);
 await assert.rejects(call({op:'save',value:{...value,gaps:[0],design:{off:true}},revision:0}),/at least one/);
 await call({op:'saveDraftCopy',value:{...value,subject:''}});
 assert.equal((await call({op:'draftCopy'})).value.subject,'');
 assert.equal((await call({op:'status'})).config.revision,0);
 await assert.rejects(call({op:'save',value:{...value,design:{off:true}},revision:0}),/at least one/);
 const design={variants:[{key:'B',sector,cap:2,steps:{0:{subject:'Hi {First Name}'},1:{subject:'Checking in',gap:1}}},{key:'C',off:true}]};
 await call({op:'save',value:{...value,design},revision:0});
 assert.equal((await call({op:'status'})).config.paused,false);
 await call({op:'pause',paused:true});await upgrade(db);
 assert.equal((await call({op:'status'})).config.paused,true);
 await assert.rejects(call({op:'pause',paused:false}),/healthy/);
 await db.query('update mailbox set checked_at=now()');
 await call({op:'permission',emails:rows.map(x=>x.email),evidence:'Test fixture consent'});
 await db.query("update config set value=jsonb_set(value,'{design,excluded}', $1::jsonb)",[JSON.stringify([sector])]);
 assert.equal((await previewSelection(db)).total,0);
 await db.query("update config set value=value #- '{design,excluded}'");
 for(let i=0;i<2;i++){
   const preview=await previewSelection(db);
   assert.equal(preview.total,2);
   assert.ok(preview.sample.every(r=>r.letter==='B'));
   assert.equal(preview.senders.length,2);
   assert.ok(preview.sample.some(c=>c.email===lead.email));
   assert.equal(preview.remaining,2)
 }
 for(const table of ['daily','enrollment','delivery','manual'])assert.equal((await db.query('select * from '+table)).rowCount,0);
 assert.equal((await call({op:'status'})).config.paused,true);
 await call({op:'pause',paused:false});
 const now=DateTime.now().setZone('Asia/Kolkata').plus({days:1}).startOf('day').plus({hours:8});
 await db.query('update mailbox set checked_at=$1',[now.toISO()]);
 await db.query("update mailbox set issue='Inbox unavailable' where id=$1",[ids[0]]);
 assert.equal((await previewSelection(db,now)).total,1);
 await plan(db,now);
 assert.equal((await call({op:'queue'})).length,1);
 await db.query('update mailbox set issue=null');
 await plan(db,now);await plan(db,now);
 assert.equal((await call({op:'queue'})).length,2);
 const sent=[];
 const tick=async time=>{
 await db.query('update mailbox set checked_at=$1',[time.toISO()]);
 for(const id of ids)await dispatch(db,id,async(box,mail)=>{sent.push([box.id,mail]);return {at:time}},time)
 };
 await tick(now);await tick(now);
 assert.equal(sent.length,2);assert.ok(sent.some(x=>x[1].to===lead.email));assert.equal(sent[0][1].subject,'Hi Sam');assert.match(sent[0][1].html,/<b>Hi Sam<\/b>/);assert.match(sent[0][1].html,/Unsubscribe/);
 assert.ok(sent[0][1].html.includes('<b>Hi Sam</b><div style="margin:12px 0 0">Sender</div>'));
 assert.equal((await call({op:'variantResults'})).find(r=>r.letter==='B').assigned,2);
 const reply={from:{value:[{address:sent[0][1].to}]},messageId:'<reply@example.com>',subject:'Hello',text:'Interested',html:'<h2>Interested</h2>'};
 for(let i=0;i<2;i++)await receive(db,{id:ids[0],address:'1@example.org'},'1',12,reply);
 assert.equal((await call({op:'inbox'})).length,1);
 const readMessage=()=>call({op:'message',box:ids[0],uid:12,validity:'1'});
 assert.equal((await readMessage()).body_html,reply.html);
 assert.equal((await call({op:'status'})).alerts.some(a=>a.info.startsWith('Incoming mail')),false);
 await db.query("insert into event(info) values('Incoming mail · fixture');update inbox set body_html=null,participants=null");
 assert.equal((await call({op:'status'})).alerts.some(a=>a.info.startsWith('Incoming mail')),false);
 await recoverRecipients(db,{id:ids[0]},'1',{async *fetch(){yield {uid:12,envelope:{to:[{address:'Test@Example.org'}],cc:[{address:'copy@example.org'}],bcc:[{address:'hidden@example.org'}]}}}});
 assert.deepEqual((await readMessage()).participants,{to:['test@example.org'],cc:['copy@example.org'],replyTo:[]});
 await db.query('update inbox set participants=null');
 assert.equal((await call({op:'campaignCopy',messageId:sent[0][1].messageId})).subject,'Hi Sam');
 const fixture=await nodemailer.createTransport({streamTransport:true,buffer:true}).sendMail({
   from:'sender@example.org',to:'recipient@example.org',cc:'Team <Copy@example.org>, COPY@example.org',bcc:'hidden@example.org',html:'<h2>Interested</h2><img src="cid:logo"><img src="https://example.org/banner.png"><a href="https://example.org">See details</a><script>window.bad=true</script>',
   attachments:[{filename:'logo.png',cid:'logo',content:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+XRG9WQAAAABJRU5ErkJggg==','base64')}]});
 await recoverHtml(db,{id:ids[0]},'1',{async *fetch(range,query,options){
   assert.equal(range,'12');assert.equal(options.uid,true);yield {uid:12,source:fixture.message,size:fixture.message.length}
 }});
 assert.deepEqual((await readMessage()).participants,{to:['recipient@example.org'],cc:['copy@example.org'],replyTo:[]});
 assert.match((await readMessage()).body_html,/data:image\/png;base64/);
 assert.equal((await readMessage()).body_text,'Interested');
 assert.equal((await call({op:'inbox'})).length,1);
 await tick(now.plus({days:1}));
 assert.equal(sent.length,3);assert.equal(sent[2][0],sent[1][0]);assert.equal(sent[2][1].inReplyTo,sent[1][1].messageId);
 await assert.rejects(call({op:'manual',box:ids[1],to:'manual@example.com',body:'Test',subject:'Hi'}),/disabled/);
 process.env.DELIVERY='on';process.env.SYNC='on';
 const manual={op:'manual',requestId:randomUUID(),box:ids[1],to:'manual@example.com',subject:'Test',body:'Hello'};
 assert.deepEqual(await call(manual),await call(manual));
 await call({op:'manual',requestId:randomUUID(),box:ids[0],to:'cancel@example.com',body:'Cancelled',subject:'Cancelled'});
 const pending=(await call({op:'queue',state:'pending'})).find(r=>r.email==='cancel@example.com');
 await call({op:'cancel',messageId:pending.message_id});
 await assert.rejects(call({op:'cancel',messageId:pending.message_id}),/pending/);
 const transport=nodemailer.createTransport({streamTransport:true,buffer:true});
 const original=await transport.sendMail(envelope({address:'sender@example.org',display_name:'sender'},{...sent[2][1],bcc:'private@example.org'}));
 assert.ok(original.envelope.to.includes('private@example.org'));
 const parsed=await simpleParser(original.message);
 assert.equal(parsed.inReplyTo,sent[1][1].messageId);
 assert.equal(parsed.bcc,undefined);
 const html=await simpleParser('Content-Type: text/html; charset=utf-8\r\n\r\n<p>Confirm meeting</p>');
 assert.ok(html.text.includes('Confirm meeting'));
 assert.equal(parsed.subject,'Checking in');
 assert.equal(parsed.from.value[0].name,'Sender');
 assert.equal(parsed.from.value[0].address,'sender@example.org');
 assert.ok(parsed.text.startsWith('Following up\n\nSender'));
 assert.match(original.message.toString(),/List-Unsubscribe-Post: List-Unsubscribe=One-Click/i);
 await call({op:'pause',paused:true});await tick(now.plus({days:2}));assert.equal(sent.length,3);
 await call({op:'pause',paused:false});await tick(now.plus({days:2}));assert.equal(sent.length,4);
 await call({op:'manual',requestId:randomUUID(),box:ids[0],uid:12,validity:'1',body:'Thanks',cc:'staff@example.org'});
 const later=now.plus({days:3});
 await db.query('update mailbox set checked_at=$1',[later.toISO()]);
 await dispatch(db,ids[0],async()=>{throw Error('Timeout')},later);
 assert.equal((await call({op:'queue',state:'uncertain'})).length,1);
 assert.equal((await call({op:'history',address:sent[0][1].to,box:ids[0]})).find(x=>x.kind==='Campaign').body,'Hello\n\nSender');
 for(const op of ['outcomes','versions','review','overview','contacts','status','inbox','analytics'])await call({op,month:now.toFormat('yyyy-MM')});
 const incident=(await call({op:'queue',state:'uncertain'}))[0];
 assert.equal((await call({op:'review'})).domains[0].reason,'Delivery uncertain');
 await assert.rejects(call({op:'release',domain:'example.org',reason:'Checked status'}),/Reconcile/);
 await call({op:'reconcile',messageId:incident.message_id,reason:'Fixture provider reviewed'});
 assert.equal(+(await call({op:'review'})).queue.uncertain,0);
 await call({op:'release',domain:'example.org',reason:'Fixture provider resolved'});
 const token=(await db.query('select token from permission where email=$1',[sent[1][1].to])).rows[0].token;
 for(let n=0;n<2;n++)await call({op:'unsubscribe',token});
 assert.equal((await db.query('select reason from suppression where email=$1',[sent[1][1].to])).rows[0].reason,'opt_out');
 await db.query('update mailbox set enabled=false');
 await db.query("insert into mailbox(address,display_name,secret_ref,enabled,verified_at) select 'm'||i||'@test.example','Staff','dummy',true,now() from generate_series(1,100) i");
 await db.query("insert into contact(email,company_key,zone) select 'row'||i||'@test.example','domain'||(i/3),'Australia/Perth' from generate_series(1,200000) i");
 await call({op:'save',revision:1,value:{...value,settings:{...value.settings,fresh:30,limit:100}}});
 const next=now.plus({days:6});
 // The later synthetic import fills unused slots on the same day.
 const earlier=next.minus({minutes:6});
 await db.query("update mailbox set checked_at=$1 where enabled",[earlier.toISO()]);
 await plan(db,earlier);
 assert.equal(+(await db.query("select count(*) n from daily where day=$1",[next.toISODate()])).rows[0].n,100);
 await db.query("update contact set created_at=$1 where email like 'row%@test.example'",[next.minus({minutes:4}).toISO()]);
 await db.query("insert into permission(email,evidence) select email,'Test fixture' from contact where email like 'row%@test.example'");
 await db.query('update mailbox set checked_at=$1',[next.toISO()]);
 await plan(db,next.minus({minutes:3}));
 assert.equal((await db.query("select from delivery where mailbox_id>2 and contact_id in (select id from contact where email like 'row%@test.example')")).rowCount,0);
 const begin=performance.now();
 await plan(db,next);
 console.log('PLAN_BENCHMARK_MS',Math.round(performance.now()-begin));
 const counts=await db.query("select mailbox_id,count(*) as n from delivery where step=0 and state='pending' group by mailbox_id");
 assert.equal(counts.rowCount,100);
 const refillTime=next.plus({minutes:6});
 await db.query('update mailbox set checked_at=$1',[refillTime.toISO()]);
 await plan(db,refillTime);
 assert.equal((await db.query("select from delivery where mailbox_id>2")).rowCount,3000);
 assert.ok(counts.rows.every(r=>+r.n===30));
 await db.query("update mailbox set checked_at=$1",[next.plus({days:1}).toISO()]);
 await plan(db,next.plus({days:1}));
 assert.equal(+(await db.query("select count(*) as n from delivery where step=0 and state='pending'")).rows[0].n,3000);
 await db.query("delete from delivery where mailbox_id>2; delete from enrollment where mailbox_id>2; delete from daily where mailbox_id>2; delete from mailbox where id>2; delete from permission where email like 'row%@test.example'; delete from contact where email like 'row%@test.example'; update mailbox set enabled=true");
 }finally{await db.end()}
});
