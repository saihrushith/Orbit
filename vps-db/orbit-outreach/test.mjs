import {receive} from './mail.mjs';
import {action,open,suppress} from './api.mjs';
import {plan,dispatch} from './dispatch.mjs';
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
 assert.equal((await db.query('select paused from config')).rows[0].paused,true);
 process.env.MAIL_KEY='ab'.repeat(32);
 process.env.MAIL_DOMAINS='example.org';
 const call=p=>action(db,p,async box=>assert.equal(open(box),'test-only'));
 const sector=(await call({op:'sector',name:'Health'})).id;
 const rows=[1,2,3].map(i=>({email:i+'@example.com',company:'test',row:{F1:'Sam'},zone:'Australia/Sydney'}));
 assert.equal((await call({op:'import',sector,rows})).added,3);
 assert.equal((await call({op:'import',sector,rows})).added,0);
 const ids=[];
 for(const i of [1,2])ids.push((await call({op:'box',address:i+'@example.org',name:'Sender',password:'test-only'})).id);
 await call({op:'enable',ids,enabled:true});
 const value={settings:{fresh:2,limit:5,start:'00:00',end:'23:59',min:300,max:304},subject:'Hi {F1}',signature:'{Sender Name}',drafts:['Hello','Following up'],gaps:[1],days:[0,1,2,3,4,5,6],holidays:[]};
 await call({op:'save',value,revision:0});
 await call({op:'pause',paused:false});
 const now=DateTime.now().setZone('Asia/Kolkata').plus({days:1}).startOf('day').plus({hours:8});
 await plan(db,now);await plan(db,now);
 assert.equal((await call({op:'queue'})).length,2);
 const sent=[];
 const tick=async time=>{
 await db.query('update mailbox set checked_at=$1',[time.toISO()]);
 for(const id of ids)await dispatch(db,id,async(box,mail)=>{sent.push([box.id,mail]);return {at:time}},time)
 };
 await tick(now);await tick(now);
 assert.equal(sent.length,2);assert.equal(sent[0][1].subject,'Hi Sam');
 const reply={from:{value:[{address:sent[0][1].to}]},messageId:'<reply@example.com>',subject:'Hello',text:'Interested'};
 for(let i=0;i<2;i++)await receive(db,{id:ids[0],address:'1@example.org'},'1',12,reply);
 assert.equal((await call({op:'inbox'})).length,1);
 await tick(now.plus({days:1}));
 assert.equal(sent.length,3);assert.equal(sent[2][0],sent[1][0]);assert.equal(sent[2][1].inReplyTo,sent[1][1].messageId);
 await assert.rejects(call({op:'manual',box:ids[1],to:'manual@example.com',body:'Test',subject:'Hi'}),/disabled/);
 process.env.DELIVERY='on';process.env.SYNC='on';
 await call({op:'manual',box:ids[1],to:'manual@example.com',subject:'Test',body:'Hello'});
 await call({op:'pause',paused:true});await tick(now.plus({days:2}));assert.equal(sent.length,3);
 await call({op:'pause',paused:false});await tick(now.plus({days:2}));assert.equal(sent.length,4);
 await call({op:'manual',box:ids[0],uid:12,validity:'1',body:'Thanks',cc:'staff@example.org'});
 const later=now.plus({days:3});
 await db.query('update mailbox set checked_at=$1',[later.toISO()]);
 await dispatch(db,ids[0],async()=>{throw Error('Timeout')},later);
 assert.equal((await call({op:'queue',state:'uncertain'})).length,1);
 assert.equal((await call({op:'history',address:sent[0][1].to,box:ids[0]})).find(x=>x.kind==='Campaign').body,'Hello\n\nSender');
 for(const op of ['overview','contacts','status','inbox','analytics'])await call({op,month:now.toFormat('yyyy-MM')});
 }finally{await db.end()}
});
