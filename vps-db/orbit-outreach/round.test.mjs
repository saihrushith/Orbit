import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DateTime} from 'luxon';
import pg from 'pg';
import {action} from './api.mjs';
import {dispatch,mixRound,MIN_MAILBOX_GAP,planRound,ROUND_SPREAD} from './dispatch.mjs';
import {upgrade} from './safeguards.mjs';

const url=new URL(process.env.DATABASE_URL);
assert.equal(url.pathname,'/outreach_test');
assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const leader=new pg.Client({connectionString:url.href});
await leader.connect();
const name='round_test_'+process.pid;
await leader.query('create database '+name);
url.pathname='/'+name;
const db=new pg.Client({connectionString:url.href});

try{
 await db.connect();
 const query=async(sql,args)=>(await db.query(sql,args)).rows;
 await query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
 await query("set search_path=orbit_outreach,pg_catalog;set timezone='Asia/Kolkata'");
 await upgrade(db);

 const everyStage=Array.from({length:90},(_,i)=>[0,1,2,3].map(step=>({mailbox_id:i,step}))).flat();
 const full=mixRound(everyStage,90);
 assert.equal(full.length,90);
 assert.equal(new Set(full.map(row=>row.mailbox_id)).size,90);
 assert.deepEqual([0,1,2,3].map(step=>full.filter(row=>row.step===step).length).sort(),[22,22,23,23]);
 const tricky=mixRound([{mailbox_id:'flex',step:0},{mailbox_id:'flex',step:1},{mailbox_id:'fresh',step:0}],4);
 assert.equal(tricky.length,2);
 assert.equal(tricky.find(row=>row.step===1).mailbox_id,'flex');

 const t0=DateTime.now().setZone('Asia/Kolkata').plus({days:1}).startOf('day').plus({hours:8});
 const call=p=>action(db,p);
 await call({op:'save',revision:0,value:{
   settings:{startAt:'2020-01-01T00:00',start:'07:00',end:'23:30',min:2,max:2,fresh:30,limit:100,domainLimit:1000,identity:'Fixture'},
   days:[0,1,2,3,4,5,6],holidays:[],signature:'Agent\nReply REMOVE to opt out.',subject:'Email',
   drafts:['Initial','First follow-up','Second follow-up','Third follow-up'],gaps:[0,0,0]
 }});
 await query(`insert into mailbox(address,display_name,enabled,verified_at,checked_at,secret_ref)
   select i||'@example.org','Agent',true,now(),$1,'stub' from generate_series(1,90) i`,[t0.toISO()]);
 await query(`insert into contact(email,company_key,fields)
   select i||'@example.net','company-'||i,'{}' from generate_series(1,90) i`);
 await query("insert into permission(email,evidence) select email,'Fixture' from contact");
 await query('insert into daily(day,mailbox_id,allowance) select $1,id,30 from mailbox',[t0.toISODate()]);
 await query(`insert into enrollment(contact_id,mailbox_id,company_key,version_id,merge_snapshot)
   select c.id,m.id,c.company_key,config.version_id,'{"Sender Name":"Agent"}'
   from contact c join mailbox m using(id) cross join config`);
 await query(`insert into delivery(contact_id,version_id,mailbox_id,step,due_at,message_id)
   select contact_id,version_id,mailbox_id,0,$1,'<fresh-'||contact_id||'@example.org>' from enrollment`,[t0.toISO()]);

 const sent=[];
 const send=async(box,mail)=>{
   assert.equal(mail.text,'Initial\n\nAgent\nReply REMOVE to opt out.');
   assert.match(mail.html,/Initial[\s\S]*Reply REMOVE to opt out\./);
   assert.doesNotMatch(mail.html,/Fixture|To stop receiving these emails/);
   assert.match(mail.headers['List-Unsubscribe'],/^<https:\/\/[^>]+\?unsubscribe=[\da-f-]+>$/);
   assert.equal(mail.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click');
   sent.push({box:box.id,subject:mail.subject,to:mail.to});
   return {at:clock.plus({seconds:3})}
 };
 let clock=t0;
 await planRound(db,t0);
 const slots=await query('select * from sending_round_slot order by ready_at');
 assert.ok(slots.length===22||slots.length===23,'empty follow-up slots cannot be assigned to Fresh');
 assert.equal(new Set(slots.map(row=>row.mailbox_id)).size,slots.length);

 // The original worker must never dispatch unplanned automatic messages.
 await dispatch(db,slots[0].mailbox_id,send,t0,null,{manualAndCustomOnly:true});
 assert.equal(sent.length,0);
 // Once a contact opts out, their reserved slot stays empty.
 const stop=(await query('select c.email from delivery d join contact c on c.id=d.contact_id where message_id=$1',[slots[0].message_id]))[0];
 await call({op:'stop',emails:[stop.email]});
 await dispatch(db,slots[0].mailbox_id,send,t0,null,{round:slots[0]});
 assert.equal(sent.length,0);

 for(const slot of slots.slice(1)){
   clock=DateTime.fromJSDate(slot.ready_at);
   assert.ok(clock.diff(t0,'seconds').seconds<ROUND_SPREAD);
   assert.equal(await dispatch(db,slot.mailbox_id,send,clock.minus({milliseconds:1}),null,{round:slot}),undefined);
   await dispatch(db,slot.mailbox_id,send,clock,null,{round:slot});
   await dispatch(db,slot.mailbox_id,send,clock,null,{round:slot});
 }
 assert.equal(sent.length,slots.length-1);
 const last=clock.plus({seconds:3});
 const timer=(await query('select next_send_at from mailbox where id=$1',[sent.at(-1).box]))[0];
 assert.equal(+timer.next_send_at,last.plus({seconds:MIN_MAILBOX_GAP}).toMillis());
 const threshold=last.plus({seconds:MIN_MAILBOX_GAP});
 await query('update mailbox set checked_at=$1',[threshold.toISO()]);
 assert.deepEqual(await planRound(db,threshold.minus({milliseconds:1})),[]);
 assert.equal((await query('select count(*)::int count from sending_round'))[0].count,1);
 await planRound(db,threshold);
 const next=await query(`select d.step,count(*)::int n from sending_round_slot s join delivery d using(message_id)
   where round_id=(select max(id) from sending_round) group by d.step order by d.step`);
 assert.deepEqual(next.map(row=>row.step),[0,1]);
 assert.ok(next.every(row=>row.n<=23));
 assert.equal((await query('select count(*)::int count from sending_round'))[0].count,2);
 console.log('Balanced sending rounds, due stages, opt-outs, cooldown and mailbox binding verified');
}finally{
 await db.end();
 await leader.query('drop database '+name);
 await leader.end()
}
