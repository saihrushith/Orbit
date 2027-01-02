import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {action,check,email,transaction} from './api.mjs';
import {upgrade,manualDefaults,usage,health} from './safeguards.mjs';
import {previewSelection,plan,dispatch,MIN_MAILBOX_GAP} from './dispatch.mjs';
import {isDeliveryReport,attachment,receive,send,envelope} from './mail.mjs';

export async function startTesting(url,live){
 const target=new URL(url);
 if(target.pathname!=='/orbit_testing'||target.pathname===new URL(process.env.DATABASE_URL).pathname)throw Error('Separate test database required');
 const pool=new pg.Pool({connectionString:url,max:8,connectionTimeoutMillis:5000,options:'-c search_path=orbit_outreach,pg_catalog -c timezone=Asia/Kolkata -c statement_timeout=30000'});
 pool.on('error',()=>console.error('Test database unavailable'));
 const use=async fn=>{const db=await pool.connect();try{return await fn(db)}finally{db.release()}};
 try{
   if(!(await pool.query("select to_regclass('orbit_outreach.config') ready")).rows[0].ready)await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
   await use(upgrade);
   await pool.query('create table if not exists approved(email text primary key)');
   await mirror();
 }catch(e){await pool.end();throw e}
 async function mirror(){
   const boxes=(await live.query(`select m.id,address,display_name,verified_at,checked_at,next_send_at,case when ${health} then null else 'Check live mailbox' end issue from mailbox m where verified_at is not null`)).rows;
   await pool.query(`insert into mailbox(id,address,display_name,secret_ref,enabled,verified_at,checked_at,next_send_at,issue) overriding system value
    select id,address,display_name,'shared',true,verified_at,checked_at,next_send_at,issue from jsonb_to_recordset($1::jsonb) b(id bigint,address text,display_name text,verified_at timestamptz,checked_at timestamptz,next_send_at timestamptz,issue text)
    on conflict(id) do update set display_name=excluded.display_name,verified_at=excluded.verified_at,checked_at=excluded.checked_at,issue=excluded.issue,next_send_at=greatest(mailbox.next_send_at,excluded.next_send_at)`,[JSON.stringify(boxes)])
 }
 async function request(p){
   return use(async db=>{
     check(p.op!=='box','Manage mailbox connections in Live');
     if(p.op==='approveTest'){
       const address=p.email?.trim().toLowerCase();
       check(email(address)&&typeof p.allow==='boolean','Enter one valid personal email address');
       return transaction(db,async()=>{
         if(p.allow)await db.query('insert into approved values($1) on conflict do nothing',[address]);
         else{
           await db.query('delete from approved where email=$1',[address]);
           await db.query("update manual set state='cancelled' where state='pending' and $1=any(string_to_array(concat_ws(',',recipient,cc,bcc),','))",[address]);
           await db.query("update delivery set state='cancelled' where state='pending' and contact_id=(select id from contact where email=$1)",[address]);
           await db.query("update enrollment set stopped_at=now() where contact_id=(select id from contact where email=$1) and stopped_at is null",[address])
         }
         return {}
       })
     }
     if(p.op==='attachment')return attachment(db,p,live);
     if(p.op==='previewSelection')return previewSelection(db);
     const approved=(await db.query('select email from approved order by email')).rows.map(x=>x.email);

     const data=await action(db,p,null,approved);
     if(p.op!=='status')return data;
     if(!data.config.version_id){
       data.config.value={...data.config.value,settings:{boxes:1,fresh:2,start:'00:00',end:'23:59',min:60,max:60,limit:10,domainLimit:30},days:[0,1,2,3,4,5,6]}
     }
     return {...data,testing:true,approved}
   })
 }
 async function prepare(){
   await mirror();
   await pool.query("update delivery set state='uncertain' where state='claimed' and claimed_at<now()-interval '10 minutes';update manual set state='uncertain' where state='claimed' and claimed_at<now()-interval '10 minutes'");
   if(process.env.DELIVERY==='on')await use(db=>plan(db,undefined,true))
 }
 async function processBox(liveDb,box,transport=send){
   await use(async db=>{
     let sharedGap;
     const reserve=async(mail,at,delay)=>{
       const to=envelope(box,mail).envelope.to;
       if(!await approvedNow(db,to))return false;
       sharedGap=await reserveSlot(liveDb,box,to,at,delay);
       return Boolean(sharedGap)
     };
     await dispatch(db,box.id,async(_,mail)=>{
       try{
         if(!await approvedNow(db,envelope(box,mail).envelope.to))throw Error('Test approval withdrawn');
         return await transport(box,mail)
       }finally{
         // The live worker shares this mailbox. Extend the reservation from
         // SMTP completion so a test cannot shorten the mandatory gap.
         await liveDb.query("update mailbox set next_send_at=greatest(next_send_at,now()+$2*interval '1 second') where id=$1",[box.id,sharedGap]);
       }
     },undefined,reserve)
   })
 }
 async function incoming(box,validity,uid,parsed){
   const refs=[parsed.inReplyTo,...[parsed.references].flat()].filter(Boolean);
   const sender=parsed.from?.value?.[0]?.address?.toLowerCase();
   const bounce=isDeliveryReport(parsed);
   if(bounce)refs.push(...((parsed.text||'').match(/<[^<>\s]+@[^<>\s]+>/g)||[]));
   if(!refs.length)return false;
   return use(async db=>{
     const hit=await db.query(`select from manual where mailbox_id=$1 and message_id=any($2) and (recipient=$3 or $4 or $3=any(string_to_array(cc,',')))
       union all select from delivery d join contact c on c.id=d.contact_id where mailbox_id=$1 and message_id=any($2) and (c.email=$3 or $4)`,[box.id,refs,sender,bounce]);
     if(!hit.rowCount)return false;
     await receive(db,box,validity,uid,parsed);return true
   })
 }
 return {request,prepare,processBox,incoming,close:()=>pool.end()}
}
async function approvedNow(db,to){
 return to.length>0&&(await db.query('select from approved where email=any($1)',[to])).rowCount===to.length
}
// Test sends use the same physical limits. Only timestamps and counts enter live accounting.
async function reserveSlot(db,box,to,at,delay){
 return transaction(db,async()=>{
   const one=async(q,args)=>(await db.query(q,args)).rows[0];
   const s={...manualDefaults,...(await one('select value from config for share')).value.settings};
   const domain=box.address.split('@')[1];
   const ready=await one(`select from mailbox m where id=$1 and ${health} and (next_send_at is null or next_send_at<=$2)
     and not exists(select from delivery where mailbox_id=m.id and state='claimed')
     and not exists(select from manual where mailbox_id=m.id and state='claimed') for update`,[box.id,at.toISO()]);
   if(!ready)return false;
   await db.query('select pg_advisory_xact_lock(738,hashtext($1))',[domain]);
   const day=at.setZone('Asia/Kolkata').startOf('day').toISO();
   const count=await one(`select count(*) n from (select from delivery where mailbox_id=$1 and (accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2))
     union all select from manual where mailbox_id=$1 and (accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2))
     union all select from test_usage where mailbox_id=$1 and reserved_at>=$2) a`,[box.id,day]);
   if(+count.n>=s.limit)return false;
   const budget=await one(`select coalesce(sum(n),0) n from (${usage}) u join mailbox m on m.id=u.mailbox_id where split_part(m.address,'@',2)=$2`,[at.toISO(),domain]);
   if(+budget.n+to.length>s.domainLimit)return false;
   await db.query('insert into test_usage values($1,$2,$3)',[box.id,at.toISO(),to.length]);
   const gap=Math.max(MIN_MAILBOX_GAP,delay,s.min);
   await db.query('update mailbox set next_send_at=$2 where id=$1',[box.id,at.plus({seconds:gap}).toISO()]);
   return gap
 })
}
