import {nextDue,thread,sequenceMessage,gate,usage,manualDefaults,escapeText} from './safeguards.mjs';
import {DateTime} from 'luxon';
import {randomInt} from 'node:crypto';
import {transaction,mid,suppress} from './api.mjs';
const IST='Asia/Kolkata';
export function openWindow(now,v){
 const t=now.setZone(IST),time=t.toFormat('HH:mm');
 return v.days.includes(t.weekday-1)&&!v.holidays.includes(t.toISODate())&&time>=v.settings.start&&time<v.settings.end
}
export {nextDue};
const allowed=(cfg,now)=>!cfg.paused&&!gate(cfg,now);
const healthyAtCutoff=`enabled and verified_at<=$1 and issue is null
    and checked_at>=$2::timestamptz-interval '2 minutes'
    and not exists(select from domain_hold where domain=split_part(address,'@',2))`;

// Use the same allocator for preview and delivery. Only the live caller persists a batch.
async function allocate(db,ids,{fresh,limit,min},day,cut,onBatch,routes=[],excluded=[]){
  const scoped=routes.filter(r=>r.sector),common=routes.filter(r=>!r.sector);
  const sectors=[...new Set(scoped.map(r=>r.sector))];
  const booked=new Map();
  if(sectors.length){
    const used=await db.query(`select v.branding->>'sector' sector,count(*)::int n from delivery d join sequence_version v on v.id=d.version_id
      where step=0 and not extra and (state in ('pending','claimed') or accepted_at>=$1) group by 1`,[day.toISO()]);
    for(const row of used.rows)booked.set(row.sector,row.n)
  }
  const slots=(await db.query(`select m.id,m.address,g.n from mailbox m
   left join (select mailbox_id,count(*) as reserved from delivery where step=0 and not extra and (state='pending' or state='claimed' or accepted_at>=$3) group by mailbox_id) held on held.mailbox_id=m.id
   cross join lateral generate_series(1,$1::int-coalesce(held.reserved,0)::int) g(n)
   where id=any($2) order by g.n,random()`,[Math.min(fresh,limit,Math.ceil(86400/min)),ids,day.toISO()])).rows;
  // Short batches keep the database memory bounded. A contact can only enter once.
  let cursor='0',left=slots.length,priority=true;
  const company=new Map();
  while(left>0){
   const batch=(await db.query(`select c.id,c.company_key,c.email from contact c join permission p on p.email=c.email where c.id>$1 and c.created_at<=$2 and (case when $3::boolean then c.priority_after<=$2 else c.priority_after is null end)
    and not exists(select 1 from membership where contact_id=c.id and sector_id=any($4::bigint[]))
    and not exists(select 1 from enrollment where contact_id=c.id)
    and not exists(select 1 from suppression where email=c.email) order by c.id limit 1000`,[cursor,cut.toISO(),priority,excluded])).rows;
   if(!batch.length){
    if(!priority)break;
    priority=false;cursor='0';continue
   }
   cursor=batch.at(-1).id;
   const existing=(await db.query('select company_key,mailbox_id from enrollment where company_key=any($1)',[batch.map(x=>x.company_key)])).rows;
   for(const e of existing){
    if(!company.has(e.company_key))company.set(e.company_key,new Set());
    company.get(e.company_key).add(e.mailbox_id)
   }
   const memberships=new Map();
   if(sectors.length){
     const links=await db.query('select contact_id,sector_id from membership where contact_id=any($1) and sector_id=any($2) order by sector_id',[batch.map(c=>c.id),sectors]);
     for(const link of links.rows)if(!memberships.has(link.contact_id))memberships.set(link.contact_id,link.sector_id)
   }
   const selected=[];
   for(const c of batch){
    if(!left)break;
    const sector=memberships.get(c.id);
    const choices=sector?scoped.filter(r=>r.sector===sector):common;
    const route=choices.length?choices[randomInt(choices.length)]:null;
    const cap=sector?choices.find(r=>r.cap!=null)?.cap:null;
    if(cap!=null&&(booked.get(sector)||0)>=cap)continue;
    const used=company.get(c.company_key)||new Set();
    if(used.size>=ids.length&&ids.every(x=>used.has(x)))continue;
    let i=slots.length-1;
    while(i>=0&&used.has(slots[i].id))i--;
    if(i<0)continue;
    const box=slots.splice(i,1)[0];
    used.add(box.id);company.set(c.company_key,used);
    if(sector)booked.set(sector,(booked.get(sector)||0)+1);
    selected.push({vid:route?.id,letter:route?.key,cid:c.id,bid:box.id,email:c.email,sender:box.address});left--
   }
   if(selected.length)await onBatch(selected)
  }
  return slots.length
}

export async function previewSelection(db,now=DateTime.now()){
 return transaction(db,async()=>{
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  const cfg=(await db.query('select * from config')).rows[0];
  const day=now.setZone(IST).startOf('day');
  const settings=cfg.value.settings||{fresh:30,limit:100,min:300};
  const boxes=(await db.query(`select id,address from mailbox where ${healthyAtCutoff} order by id`,[now.toISO(),now.toISO()])).rows;
  const senders=new Map(boxes.map(b=>[b.id,{address:b.address,count:0}]));
  const sample=[];
  let total=0;
  const remaining=await allocate(db,[...senders.keys()],settings,day,now,batch=>{
    for(const item of batch){
      total++;
      senders.get(item.bid).count++;
      if(sample.length<50)sample.push({email:item.email,sender:item.sender,letter:item.letter||'A'})
    }
  },cfg.value.routes,cfg.value.design?.excluded);
  return {asOf:now.toISO(),total,remaining,senders:[...senders.values()],sample,
    fresh:settings.fresh,defaults:!cfg.value.settings}
 })
}

export async function plan(db,now=DateTime.now(),testing=false){
 const day=now.setZone(IST).startOf('day');
 await transaction(db,async()=>{
  const cfg=(await db.query('select * from config for share')).rows[0];
  if(!allowed(cfg,now))return;
  const {fresh}=cfg.value.settings;
  const local=now.setZone(IST);
  if(!cfg.value.days.includes(local.weekday-1)||cfg.value.holidays.includes(local.toISODate()))return;
  if(!fresh)return;
  // Refill unused slots after late imports. A durable per-sender timestamp
  // keeps retries bounded across restarts. The allocator counts reservations.
  const boxes=(await db.query(`insert into daily(day,mailbox_id,allowance,planned_at)
    select $3,id,$4,$2 from mailbox m where ${healthyAtCutoff}
    and not exists(select from daily d where d.day=$3 and d.mailbox_id=m.id
      and d.planned_at>$2::timestamptz-interval '${testing?'10 seconds':'5 minutes'}')
    on conflict(day,mailbox_id) do update set planned_at=excluded.planned_at,allowance=excluded.allowance
      where daily.planned_at is null or daily.planned_at<=excluded.planned_at-interval '${testing?'10 seconds':'5 minutes'}'
    returning mailbox_id`,[now.toISO(),now.toISO(),day.toISODate(),fresh])).rows;
  if(!boxes.length)return;
  await allocate(db,boxes.map(x=>x.mailbox_id),cfg.value.settings,day,now,async selected=>{
   await db.query(`with picks as (select * from jsonb_to_recordset($1::jsonb) as p(cid bigint,bid bigint,msg text,vid bigint)),
     enrolled as (insert into enrollment(contact_id,mailbox_id,company_key,version_id,merge_snapshot)
     select c.id,b.id,c.company_key,coalesce(p.vid,$2::bigint),c.fields||jsonb_build_object('Sender Name',upper(left(btrim(b.display_name),1))||substr(btrim(b.display_name),2))
     from picks p join contact c on c.id=p.cid join mailbox b on b.id=p.bid on conflict do nothing returning *)
     insert into delivery(contact_id,version_id,mailbox_id,step,due_at,message_id)
     select contact_id,version_id,mailbox_id,0,$3,p.msg from enrolled join picks p on p.cid=contact_id`,[JSON.stringify(selected.map(({cid,bid,sender,vid})=>({cid,bid,vid,msg:mid(sender)}))),cfg.version_id,now.toISO()]);
  },cfg.value.routes,cfg.value.design?.excluded)
 })
}
export const ROUND_SPREAD = 90;
export const MIN_MAILBOX_GAP = 300;

function shuffle(items){
 for(let i=items.length-1;i>0;i--){
   const j=randomInt(i+1);
   [items[i],items[j]]=[items[j],items[i]];
 }
 return items
}

// Match stage slots to mailboxes, reassigning a flexible mailbox if a less flexible one needs its place.
export function mixRound(candidates,capacity,stageCount=4){
 const stages=shuffle(Array.from({length:stageCount},(_,i)=>i));
 const slots=Array.from({length:capacity},(_,i)=>({step:stages[i%stageCount]}));
 const byStep=new Map(stages.map(step=>[step,shuffle(candidates.filter(c=>c.step===step))]));
 const assigned=new Map();
 function fill(slot,visited){
   for(const row of byStep.get(slot.step)){
     if(visited.has(row.mailbox_id))continue;
     visited.add(row.mailbox_id);
     const previous=assigned.get(row.mailbox_id);
     if(!previous||fill(previous,visited)){
       slot.row=row;assigned.set(row.mailbox_id,slot);
       return true
     }
   }
   return false
 }
 for(const slot of slots)fill(slot,new Set());
 return shuffle(slots.flatMap(slot=>slot.row?[slot.row]:[]))
}

export async function planRound(db,now=DateTime.now()){
 const stamp=now.toISO();
 return transaction(db,async()=>{
   if(!(await db.query('select pg_try_advisory_xact_lock(722014) ok')).rows[0].ok)return [];
   const cfg=(await db.query('select * from config for share')).rows[0];
   const last=(await db.query('select * from sending_round order by id desc limit 1 for update')).rows[0];
   if(last&&!last.ended_at){
     // A worker crash can leave a claimed SMTP attempt uncertain. Close its slot only
     // once recovery marks it terminal, and wait the full break from that observation.
     await db.query(`update sending_round_slot s set finished_at=$2 where round_id=$1
       and started_at is not null and finished_at is null
       and not exists(select from delivery where message_id=s.message_id and state='claimed')`,[last.id,stamp]);
     const open=(await db.query(`select
       count(*) filter(where s.started_at is not null and s.finished_at is null) in_flight,
       count(*) filter(where s.started_at is null and d.state='pending' and d.batch_id is null) waiting,
       max(s.finished_at) finished from sending_round_slot s
       left join delivery d using(message_id) where s.round_id=$1`,[last.id])).rows[0];
     if(+open.waiting&&now.toMillis()<new Date(last.expires_at).getTime()){
       if(!allowed(cfg,now)||!openWindow(now,cfg.value))return [];
       return (await db.query(`select s.round_id,s.mailbox_id,s.message_id from sending_round_slot s
         join delivery d using(message_id) where s.round_id=$1 and s.started_at is null
         and d.state='pending' and d.batch_id is null and s.ready_at<=$2 order by s.ready_at`,[last.id,stamp])).rows
     }
     if(+open.in_flight)return [];
     last.ended_at=open.finished||last.opened_at;
     await db.query('update sending_round set ended_at=$2 where id=$1',[last.id,last.ended_at]);
   }
   if(last&&now.toMillis()<new Date(last.ended_at).getTime()+MIN_MAILBOX_GAP*1000)return [];
   if(!allowed(cfg,now)||!openWindow(now,cfg.value))return [];
   const v=cfg.value,s=v.settings,day=now.setZone(IST).startOf('day');
   const candidates=(await db.query(`with sent as (
       select mailbox_id,count(*) n,count(*) filter(where fresh) fresh from (
         select mailbox_id,step=0 and not extra fresh from delivery
           where accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2)
         union all select mailbox_id,false from manual
           where accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2)
         union all select mailbox_id,false from test_usage where reserved_at>=$2
       ) recent group by mailbox_id
     )
     select distinct on (d.mailbox_id,d.step) d.mailbox_id,d.step,d.message_id
     from delivery d join mailbox m on m.id=d.mailbox_id join contact c on c.id=d.contact_id
     join enrollment e using(contact_id) join permission p on p.email=c.email
     left join sent on sent.mailbox_id=m.id left join daily a on a.mailbox_id=m.id and a.day=$3
     where d.state='pending' and d.batch_id is null and d.due_at<=$1 and e.stopped_at is null
       and c.deleted_at is null and not exists(select from suppression where email=c.email)
       and m.enabled and m.verified_at<=$1 and m.issue is null
       and m.checked_at>=$1::timestamptz-interval '2 minutes' and coalesce(m.next_send_at,$1)<=$1
       and not exists(select from domain_hold where domain=split_part(m.address,'@',2))
       and coalesce(sent.n,0)<$4 and (d.step>0 or coalesce(sent.fresh,0)<least($5,coalesce(a.allowance,0)))
       and not exists(select from manual where mailbox_id=m.id and state='claimed')
       and not exists(select from delivery in_flight where in_flight.mailbox_id=m.id and in_flight.state='claimed')
     order by d.mailbox_id,d.step,d.due_at,d.message_id`,[stamp,day.toISO(),day.toISODate(),s.limit,s.fresh])).rows;
   if(!candidates.length)return [];
   const picked=mixRound(candidates,90,Math.max(4,v.drafts?.length||4));
   const round=(await db.query('insert into sending_round(opened_at,expires_at) values($1,$2) returning id',[stamp,now.plus({seconds:ROUND_SPREAD}).toISO()])).rows[0];
   const slots=picked.map((row,index)=>({...row,ready_at:now.plus({seconds:Math.floor(index*ROUND_SPREAD/picked.length)}).toISO()}));
   await db.query(`insert into sending_round_slot(round_id,mailbox_id,message_id,ready_at)
     select $1,mailbox_id,message_id,ready_at from jsonb_to_recordset($2::jsonb)
     x(mailbox_id bigint,message_id text,ready_at timestamptz)`,[round.id,JSON.stringify(slots)]);
   // Only keep recent rounds. Their deliveries and audit history have their own retention.
   await db.query("delete from sending_round where ended_at<$1::timestamptz-interval '7 days'",[stamp]);
   return slots.slice(0,1).map(row=>({...row,round_id:round.id}))
 })
}

export async function dispatch(db,id,send,now=DateTime.now(),reserve=null,mode=null){
 const one=async(sql,args)=>(await db.query(sql,args)).rows[0];
 const start=now.setZone(IST).startOf('day').toISO();
 const job=await transaction(db,async()=>{
  const cfg=await one('select * from config for share');
  const campaign=allowed(cfg,now);
  if(!campaign&&cfg.manual_paused)return;
  const v=cfg.value,s={...manualDefaults,...v.settings};
  const round=mode?.round;
  if(round){
    if(!campaign||!openWindow(now,v))return;
    const slot=await one(`select s.message_id from sending_round r join sending_round_slot s on s.round_id=r.id
      where r.id=$1 and r.ended_at is null and s.mailbox_id=$2 and s.message_id=$3 and s.started_at is null
        and s.ready_at<=$4 and r.expires_at>$4 for share of r`,[round.round_id,id,round.message_id,now.toISO()]);
    if(!slot)return;
  }
  const box=await one("select * from mailbox where id=$1 and enabled and issue is null and checked_at>=$2::timestamptz-interval '2 minutes' and (next_send_at is null or next_send_at<=$2) for update skip locked",[id,now.toISO()]);
  if(!box)return;
  if(await one(`select 1 from delivery where mailbox_id=$1 and state='claimed'
     union all select 1 from manual where mailbox_id=$1 and state='claimed' limit 1`,[id]))return;
  const domain=box.address.split('@')[1];
  await db.query('select pg_advisory_xact_lock(738,hashtext($1))',[domain]);
  if(await one('select 1 from domain_hold where domain=$1',[domain]))return;
  const selection=await one("select allowance from daily where mailbox_id=$1 and day=$2",[id,now.setZone(IST).toISODate()]);
  const stats=await one(`select count(*) total,count(*) filter(where step=0) fresh from (
    select case when extra then -1 else step end from delivery where mailbox_id=$1 and (accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2))
    union all select -1 from test_usage where mailbox_id=$1 and reserved_at>=$2 union all select -1 from manual where mailbox_id=$1 and (accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2))) x`,[id,start]);
  if(+stats.total>=s.limit)return;
  const manual=cfg.manual_paused||round?null:await one("select * from manual where mailbox_id=$1 and state='pending' and due_at<=$2 and (independent or $3) order by due_at,id limit 1 for update",[id,now.toISO(),campaign&&openWindow(now,v)]);
  let data,mail,table;
  if(manual){

    const blocked=await one("select 1 from suppression where email=any($1) and not(reason='reply' and email=$2 and $3)",[[manual.recipient,...manual.cc.split(','),...manual.bcc.split(',')],manual.recipient,!!manual.reply_to&&!manual.test_run]);
    if(blocked){await db.query("update manual set state='cancelled' where id=$1",[manual.id]);return}
    table='manual';data=manual;
    mail={to:data.recipient,subject:data.subject,cc:data.cc,bcc:data.bcc,text:data.body,html:data.html||undefined,attachDataUrls:true,attachments:(data.files||[]).map(f=>({filename:f.name,content:Buffer.from(f.data,'base64')})),...(!data.test_run&&data.reply_to?{inReplyTo:data.reply_to,references:data.reply_to}:{})}
  }else{
    if(!campaign)return;
    data=await one(`select d.*,p.token,c.email,b.branding,c.fields||jsonb_build_object('Sender Name',e.merge_snapshot->>'Sender Name') actual_fields
      from delivery d join contact c on c.id=d.contact_id join permission p on p.email=c.email join enrollment e using(contact_id)
      join template t on t.version_id=d.version_id and t.step=d.step join sequence_version b on b.id=d.version_id
      left join custom_batch cb on cb.id=d.batch_id
      where d.mailbox_id=$1 and d.state='pending' and (
       ($5::text is null and d.batch_id is not null and cb.send_at<=$2)
       or (not $6::boolean and d.batch_id is null and d.due_at<=$2 and $3::boolean
         and ($5::text is null or d.message_id=$5) and (d.step>0 or $4::boolean)))
      and e.stopped_at is null and c.deleted_at is null and not exists(select 1 from suppression where email=c.email)
      order by (d.batch_id is not null) desc,cb.send_at,(d.step>0) desc,d.due_at,random() limit 1 for update of d`,[id,now.toISO(),openWindow(now,v),+stats.fresh<Math.min(s.fresh,selection?.allowance||0),round?.message_id||null,mode?.manualAndCustomOnly===true]);
    if(!data)return;
    table='delivery';
    await db.query('update delivery set sent_fields=$1 where message_id=$2',[data.actual_fields,data.message_id]);
    mail={to:data.email,...await sequenceMessage(db,data.message_id)}
  }
  const budget=await one(`select coalesce(sum(n),0) used from (${usage}) u join mailbox m on m.id=u.mailbox_id where split_part(m.address,'@',2)=$2`,[now.toISO(),domain]);
  const recipients=1+[mail.cc,mail.bcc].filter(Boolean).flatMap(v=>v.split(',')).length;
  if(+budget.used+recipients>s.domainLimit)return;
  if(table==='delivery'){
    const url='https://orbit-plum-sigma.vercel.app/api/db?unsubscribe='+data.token+(reserve?'&workspace=test':'');
    await db.query('update delivery set sent_subject=$1 where message_id=$2',[mail.subject,data.message_id]);
    const footer=reserve?'':s.identity+' · To stop receiving these emails, reply REMOVE.';
    if(footer)mail.text+='\n\n'+footer;
    mail.html='<div style="font:15px/1.6 Arial,sans-serif">'+mail.html+(footer?'<p style="font-size:12px">'+escapeText(footer)+'</p>':'')+'</div>';
    mail.attachDataUrls=true;
    mail.headers={'List-Unsubscribe':'<'+url+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'};
  }
  if(table==='manual'&&data.test_run&&data.test_step){
    const older=(await db.query("select subject,body as text,html,accepted_at,message_id from manual where test_run=$1 and mailbox_id=$2 and recipient=$3 and state='accepted' and test_step<$4 order by test_step desc",[data.test_run,id,data.recipient,data.test_step])).rows;
    Object.assign(mail,thread([mail,...older],box.display_name+' <'+box.address+'>',data.recipient))
  }
  const minimum=mode?Math.max(MIN_MAILBOX_GAP,s.min):s.min;
  const delay=randomInt(minimum,Math.max(minimum,s.max)+1);
  mail.messageId=data.message_id;
  if(reserve&&!await reserve(mail,now,delay))return;
  await db.query("update "+table+" set state='claimed',claimed_at=$1 where message_id=$2",[now.toISO(),data.message_id]);

  if(round)await db.query('update sending_round_slot set started_at=$1 where round_id=$2 and mailbox_id=$3',[now.toISO(),round.round_id,id]);
  await db.query('update mailbox set next_send_at=$1 where id=$2',[now.plus({seconds:delay}).toISO(),id]);
  return {box,data,mail,table,v,delay}
 });
 if(!job)return;
 const {box,data,mail,table,v,delay}=job;
 let result;
 try{result=await send(box,mail)}catch(error){
  const permanent=error.responseCode>=500&&error.responseCode<600;
  const ended=DateTime.now();
  await transaction(db,async()=>{
    if(mode)await db.query('update mailbox set next_send_at=greatest(next_send_at,$1) where id=$2',[ended.plus({seconds:delay}).toISO(),id]);
    if(mode?.round)await db.query('update sending_round_slot set finished_at=$1 where round_id=$2 and mailbox_id=$3',[ended.toISO(),mode.round.round_id,id]);
    await db.query('update '+table+' set state=$1,detail=$2 where message_id=$3',[permanent?'failed':'uncertain','Check SMTP before retrying',mail.messageId]);
    const invalid=permanent&&error.command==='RCPT TO'&&!mail.cc&&!mail.bcc&&/\b5\.1\.[13]\b/.test(error.response||'');
    if(invalid)await suppress(db,mail.to,'hard_bounce');
    else {
      const reason=error.responseCode?'SMTP '+Number(error.responseCode):'Delivery uncertain';
      await db.query('insert into domain_hold(domain,reason) values($1,$2) on conflict do nothing',[box.address.split('@')[1],reason])
    }
    await db.query('insert into event(info) values($1)',['Check delivery from '+box.address+' · '+mail.messageId])
  });return
 }
 const at=result?.at||DateTime.now();
 await transaction(db,async()=>{
   // A publication can commit while SMTP is in flight. Schedule the next step
   // under the same config lock used by publishing, using the latest letter.
   const latest=table==='delivery'?(await one('select value from config for share')).value:null;
   if(mode?.round)await db.query('update sending_round_slot set finished_at=$1 where round_id=$2 and mailbox_id=$3',[at.toISO(),mode.round.round_id,id]);
   await db.query("update "+table+" set state='accepted',accepted_at=$1 where message_id=$2",[at.toISO(),mail.messageId]);
   await db.query('update mailbox set next_send_at=$1 where id=$2',[at.plus({seconds:delay}).toISO(),id]);
   // Only acceptance unlocks the next test. Failure, uncertainty and cancellation end the chain.
   if(table==='manual'&&data.test_run&&data.remaining?.length){
     const [next,...rest]=data.remaining;
     await db.query(`insert into manual(mailbox_id,recipient,cc,bcc,subject,body,html,message_id,independent,test_run,test_step,remaining,due_at)
       values($1,$2,'','',$3,$4,$5,$6,true,$7,$8,$9,$10)`,[id,data.recipient,next.subject,next.body,next.html,mid(box.address),data.test_run,data.test_step+1,JSON.stringify(rest),at.plus({minutes:next.minutes}).toISO()])
   }
   if(table==='delivery'){
    const version=latest.versions?.[data.branding?.key||'A']||data.version_id;
    const next=await one('select gap_days from template where version_id=$1 and step=$2',[version,data.step+1]);
    if(next)await db.query(`insert into delivery(contact_id,version_id,mailbox_id,step,due_at,message_id)
     select contact_id,$5,mailbox_id,$1,$2,$3 from enrollment where contact_id=$4 and stopped_at is null`,[data.step+1,reserve?at.plus({minutes:next.gap_days}).toISO():nextDue(at,latest,next.gap_days),mid(box.address),data.contact_id,version])
   }
 });
 return mail.messageId
}
