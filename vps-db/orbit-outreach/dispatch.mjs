import {joinLetter,senderName,gate,usage,manualDefaults,cleanLetter,escapeText} from './safeguards.mjs';
import {DateTime} from 'luxon';
import {randomInt} from 'node:crypto';
import {transaction,mid,suppress} from './api.mjs';
const IST='Asia/Kolkata';
const render=(s,row)=>s.replace(/\{([^{}]+)\}/g,(_,k)=>Object.hasOwn(row,k.trim())?String(row[k.trim()]??''):'');
export function openWindow(now,zone,v){
 const t=now.setZone(zone),time=t.toFormat('HH:mm');
 return v.days.includes(t.weekday-1)&&!v.holidays.includes(t.toISODate())&&time>=v.settings.start&&time<v.settings.end
}
export function nextDue(now,zone,v,gap){
 if(gap===0)return now.toISO();
 let d=now.setZone(zone).startOf('day');
 while(gap>0){
  d=d.plus({days:1});
  if(v.days.includes(d.weekday-1)&&!v.holidays.includes(d.toISODate()))gap--;
 }
 return d.plus({minutes:0}).toISO()
}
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
      where step=0 and (state in ('pending','claimed') or accepted_at>=$1) group by 1`,[day.toISO()]);
    for(const row of used.rows)booked.set(row.sector,row.n)
  }
  const slots=(await db.query(`select m.id,m.address,g.n from mailbox m
   left join (select mailbox_id,count(*) as reserved from delivery where step=0 and (state='pending' or state='claimed' or accepted_at>=$3) group by mailbox_id) held on held.mailbox_id=m.id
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
    const route=choices.length?choices[Number(BigInt(c.id)%BigInt(choices.length))]:null;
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
  const local=now.setZone('Australia/Sydney');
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
export async function dispatch(db,id,send,now=DateTime.now(),reserve=null){
 const one=async(sql,args)=>(await db.query(sql,args)).rows[0];
 const start=now.setZone(IST).startOf('day').toISO();
 const job=await transaction(db,async()=>{
  const cfg=await one('select * from config for share');
  const campaign=allowed(cfg,now);
  if(!campaign&&cfg.manual_paused)return;
  const v=cfg.value,s={...manualDefaults,...v.settings};
  const box=await one("select * from mailbox where id=$1 and enabled and issue is null and checked_at>=$2::timestamptz-interval '2 minutes' and (next_send_at is null or next_send_at<=$2) for update skip locked",[id,now.toISO()]);
  if(!box)return;
  const domain=box.address.split('@')[1];
  await db.query('select pg_advisory_xact_lock(738,hashtext($1))',[domain]);
  if(await one('select 1 from domain_hold where domain=$1',[domain]))return;
  const selection=await one("select allowance from daily where mailbox_id=$1 and day=$2",[id,now.setZone(IST).toISODate()]);
  const stats=await one(`select count(*) total,count(*) filter(where step=0) fresh from (
    select step from delivery where mailbox_id=$1 and (accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2))
    union all select -1 from test_usage where mailbox_id=$1 and reserved_at>=$2 union all select -1 from manual where mailbox_id=$1 and (accepted_at>=$2 or (state in ('claimed','uncertain') and claimed_at>=$2))) x`,[id,start]);
  if(+stats.total>=s.limit)return;
  const manual=cfg.manual_paused?null:await one("select * from manual where mailbox_id=$1 and state='pending' and due_at<=$2 and (independent or $3) order by due_at,id limit 1 for update",[id,now.toISO(),campaign&&openWindow(now,'Australia/Sydney',v)]);
  let data,mail,table;
  if(manual){

    const blocked=await one("select 1 from suppression where email=any($1) and not(reason='reply' and email=$2 and $3)",[[manual.recipient,...manual.cc.split(','),...manual.bcc.split(',')],manual.recipient,!!manual.reply_to&&!manual.test_run]);
    if(blocked){await db.query("update manual set state='cancelled' where id=$1",[manual.id]);return}
    table='manual';data=manual;
    mail={to:data.recipient,subject:data.subject,cc:data.cc,bcc:data.bcc,text:data.body,html:data.html||undefined,attachDataUrls:true,attachments:(data.files||[]).map(f=>({filename:f.name,content:Buffer.from(f.data,'base64')})),inReplyTo:data.reply_to,references:data.reply_to}
  }else{
    if(!campaign)return;
    const zones=['Sydney','Brisbane','Perth','Melbourne','Darwin','Hobart','Adelaide'].map(c=>'Australia/'+c).filter(z=>openWindow(now,z,v));
    if(!zones.length)return;
    data=await one(`select d.*,p.token,c.email,c.zone,e.merge_snapshot,t.body,t.html,t.subject custom,b.subject,b.signature,b.footer_html,b.branding,
      (select message_id from delivery where contact_id=d.contact_id and step=d.step-1) parent
      from delivery d join contact c on c.id=d.contact_id join permission p on p.email=c.email join enrollment e using(contact_id)
      join template t on t.version_id=d.version_id and t.step=d.step join sequence_version b on b.id=d.version_id
      where d.mailbox_id=$1 and d.state='pending' and d.due_at<=$2 and c.zone=any($3)
      and (d.step>0 or $4::boolean) and e.stopped_at is null and not exists(select 1 from suppression where email=c.email)
      order by (d.step>0) desc,d.due_at,random() limit 1 for update of d`,[id,now.toISO(),zones,+stats.fresh<Math.min(s.fresh,selection?.allowance||0)]);
    if(!data)return;
    table='delivery';
    data.merge_snapshot['Sender Name']=senderName(data.branding?.sender||data.merge_snapshot['Sender Name']);
    const fill=x=>render(x,data.merge_snapshot);
    mail={to:data.email,subject:(data.custom?'':data.step?'Re: ':'')+fill(data.custom||data.subject).replace(/[\r\n]/g,' '),text:fill(data.body).trimEnd()+'\n\n'+fill(data.signature).trimStart(),inReplyTo:data.parent,references:data.parent}
  }
  const budget=await one(`select coalesce(sum(n),0) used from (${usage}) u join mailbox m on m.id=u.mailbox_id where split_part(m.address,'@',2)=$2`,[now.toISO(),domain]);
  const recipients=1+[mail.cc,mail.bcc].filter(Boolean).flatMap(v=>v.split(',')).length;
  if(+budget.used+recipients>s.domainLimit)return;
  if(table==='delivery'){
    const url='https://orbit-plum-sigma.vercel.app/api/db?unsubscribe='+data.token+(reserve?'&workspace=test':'');
    const brand=data.step?{}:data.branding||{};
    if(brand.disclaimer)mail.text+='\n\n'+brand.disclaimer;
    mail.text+='\n'+s.identity+'\nUnsubscribe: '+url;
    if(data.html||data.footer_html||brand.logo||brand.disclaimer){
      const format=(html,text)=>html?cleanLetter(html.replace(/\{([^{}]+)\}/g,(_,k)=>escapeText(Object.hasOwn(data.merge_snapshot,k.trim())?data.merge_snapshot[k.trim()]:''))):escapeText(render(text,data.merge_snapshot)).replace(/\n/g,'<br>');
      const branding=(brand.logo?'<img width="160" alt="Logo" src="'+escapeText(brand.logo)+'">':'')+(brand.disclaimer?'<p style="font-size:11px">'+escapeText(brand.disclaimer).replace(/\n/g,'<br>')+'</p>':'');
      mail.html='<div style="font:15px/1.6 Arial,sans-serif">'+joinLetter(format(data.html,data.body),format(data.footer_html,data.signature))+branding+'<p>'+escapeText(s.identity)+'<br><a href="'+url+'">Unsubscribe</a></p></div>';
      mail.attachDataUrls=true
    }
    mail.headers={'List-Unsubscribe':'<'+url+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'};
  }
  const delay=randomInt(s.min,s.max+1);
  mail.messageId=data.message_id;
  if(reserve&&!await reserve(mail,now,delay))return;
  await db.query("update "+table+" set state='claimed',claimed_at=$1 where message_id=$2",[now.toISO(),data.message_id]);

  await db.query('update mailbox set next_send_at=$1 where id=$2',[now.plus({seconds:delay}).toISO(),id]);
  return {box,data,mail,table,v,delay}
 });
 if(!job)return;
 const {box,data,mail,table,v,delay}=job;
 let result;
 try{result=await send(box,mail)}catch(error){
  const permanent=error.responseCode>=500&&error.responseCode<600;
  await transaction(db,async()=>{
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
   await db.query("update "+table+" set state='accepted',accepted_at=$1 where message_id=$2",[at.toISO(),mail.messageId]);
   await db.query('update mailbox set next_send_at=$1 where id=$2',[at.plus({seconds:delay}).toISO(),id]);
   // Only acceptance unlocks the next test. Failure, uncertainty and cancellation end the chain.
   if(table==='manual'&&data.test_run&&data.remaining?.length){
     const [next,...rest]=data.remaining;
     await db.query(`insert into manual(mailbox_id,recipient,cc,bcc,subject,body,html,message_id,independent,test_run,test_step,remaining,due_at,reply_to)
       values($1,$2,'','',$3,$4,$5,$6,true,$7,$8,$9,$10,$11)`,[id,data.recipient,next.subject,next.body,next.html,mid(box.address),data.test_run,data.test_step+1,JSON.stringify(rest),at.plus({minutes:next.minutes}).toISO(),mail.messageId])
   }
   if(table==='delivery'){
    const next=await one('select gap_days from template where version_id=$1 and step=$2',[data.version_id,data.step+1]);
    if(next)await db.query(`insert into delivery(contact_id,version_id,mailbox_id,step,due_at,message_id)
     select contact_id,version_id,mailbox_id,$1,$2,$3 from enrollment where contact_id=$4 and stopped_at is null`,[data.step+1,reserve?at.plus({minutes:next.gap_days}).toISO():nextDue(at,data.zone,v,next.gap_days),mid(box.address),data.contact_id])
   }
 });
 return mail.messageId
}
