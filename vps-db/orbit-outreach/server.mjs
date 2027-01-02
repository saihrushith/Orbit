import {upgrade} from "./safeguards.mjs";
import http from 'node:http';
import pg from 'pg';
import {action} from './api.mjs';
import {verify,read,send,attachment} from './mail.mjs';
import {plan,planRound,dispatch,previewSelection} from './dispatch.mjs';
const env=process.env;
if(!env.DATABASE_URL||!env.OUTREACH_TOKEN||env.OUTREACH_TOKEN.length<32||!/^[a-f0-9]{64}$/i.test(env.MAIL_KEY))throw Error('Missing service configuration');
const pool=new pg.Pool({connectionString:env.DATABASE_URL,max:16,options:'-c search_path=orbit_outreach,pg_catalog -c timezone=Asia/Kolkata -c statement_timeout=60000'});
pool.on('error',()=>console.error('Connection unavailable'));
const use=async fn=>{const db=await pool.connect();try{return await fn(db)}finally{db.release()}};
await pool.query('select revision from config');
await upgrade(pool);
let testing;
if(env.TEST_DATABASE_URL){
 const {startTesting}=await import('./testing.mjs');
 testing=await startTesting(env.TEST_DATABASE_URL,pool);
 const state=await testing.request({op:'status'});
 console.log('Testing workspace ready. Separate database verified.',{mailboxes:state.boxes.length,approved:state.approved.length,revision:state.config.revision})
}
// Aggregate startup diagnostics only. Never log recipients, subjects or credentials.
async function diagnostics(){
 const {config,boxes}=await use(db=>action(db,{op:'status'}));
 const {audience,queue,domains,gate}=await use(db=>action(db,{op:'review'}));
 const {settings:s,days,gaps,holidays,drafts}=config.value;
 console.log('Outreach checks '+JSON.stringify({revision:config.revision,paused:config.paused,gate,
   saved:!!config.version_id,steps:drafts?.length,days,gaps,holidays,start:s?.start,end:s?.end,fresh:s?.fresh,limit:s?.limit,
   boxes:boxes.length,enabled:boxes.filter(b=>b.enabled).length,healthy:domains.reduce((n,d)=>n+Number(d.healthy),0),
   audience,queue}))
}
setTimeout(()=>diagnostics().catch(()=>console.error('Launch checks unavailable')),15000).unref();
if(env.SYNC==='on')setTimeout(async()=>{
 try{
   const {rows}=await pool.query("select count(*) filter(where body_html <> '') formatted,count(*) filter(where body_html is null) pending,count(*) filter(where participants ? 'to') recipient_headers,count(*) filter(where participants is null) headers_pending from inbox");
   console.log('Inbox formats',rows[0])
 }catch{console.warn('Inbox format check unavailable')}
},60000).unref();
http.createServer(async(req,res)=>{
 const reply=(status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))};
 if(req.url!=='/outreach' || req.method!=='POST'||req.headers.authorization!=='Bearer '+env.OUTREACH_TOKEN)return reply(403,{error:'Denied'});
 try{
   let size=0;const chunks=[];
   for await(const chunk of req){size+=chunk.length;if(size>4400000)return reply(413,{error:'Batch too large'});chunks.push(chunk)}
   const p=JSON.parse(Buffer.concat(chunks).toString());
   if(p.workspace==='test'){
     if(p.op!=='testing'||!p.payload)return reply(400,{error:'Invalid test request'});
     if(!testing)return reply(503,{error:'Testing database unavailable. No live action taken.'});
     return reply(200,{data:await testing.request({...p.payload,actor:p.actor}),workspace:'test'})
   }
   if(p.workspace!==undefined&&p.workspace!=='live')return reply(400,{error:'Unknown workspace'});
   reply(200,{data:await use(db=>p.op==='attachment'?attachment(db,p):p.op==='previewSelection'?previewSelection(db):action(db,p,verify))})
 }catch(e){reply(e.public?400:500,{error:e.public?e.message:'Operation failed. Check settings or retry.'})}
}).listen(8080);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function cycle(){
 const leader=await pool.connect();
 try{
  if(!(await leader.query('select pg_try_advisory_lock(721993) as ok')).rows[0].ok)return;
  await leader.query("update delivery set state='uncertain' where state='claimed' and claimed_at<now()-interval '10 minutes';update manual set state='uncertain' where state='claimed' and claimed_at<now()-interval '10 minutes'");
  if(env.DELIVERY==='on')await plan(leader);
  if(testing)try{await testing.prepare()}catch{console.error('Test planning unavailable')}
  const queue=(await leader.query("select * from mailbox where enabled and (checked_at is null or checked_at<now()-interval '20 seconds') order by checked_at nulls first")).rows;
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
     const box=queue.shift();
     try{
       await use(async db=>{
         let ok;
         try{ok=await read(db,box,testing)}catch{
           await db.query("update mailbox set issue='Inbox unavailable' where id=$1",[box.id]);return
         }
         if(ok&&env.DELIVERY==='on'){
           await dispatch(db,box.id,send,undefined,null,{manualAndCustomOnly:true});
           if(testing)await testing.processBox(db,box)
         }
       })
     }catch{console.error('Mailbox processing failed',box.id)}
    }
  }))
 }finally{leader.release(true)}
}
// Run timed campaign slots independently of IMAP scans. Mailbox health and
// suppression are rechecked in dispatch just before the SMTP attempt.
async function runRounds(){
 const active=new Set();
 for(;;){
   try{
     const ready=await use(db=>planRound(db));
     for(const round of ready){
       if(active.size>=6)break;
       if(active.has(round.mailbox_id))continue;
       active.add(round.mailbox_id);
       void use(db=>dispatch(db,round.mailbox_id,send,undefined,null,{round}))
         .catch(()=>console.error('Campaign round slot failed',round.mailbox_id))
         .finally(()=>active.delete(round.mailbox_id));
     }
   }catch{console.error('Campaign round planning unavailable')}
   await sleep(1000)
 }
}
if(env.SYNC==='on'&&env.DELIVERY==='on')void runRounds();
if(env.SYNC==='on')for(;;){try{await cycle()}catch{console.error('Worker unavailable')}await sleep(5000)}
