import {standaloneSubject,refreshPending,sequenceMessage,normalizeFields,senderName,cleanLetter,manualDefaults,gate,review,health} from './safeguards.mjs';
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {DateTime} from 'luxon';
export const email=v=>typeof v==='string'&&/^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.-]+\.[a-zA-Z]{2,}$/.test(v)&&v.length<=254;
export function check(ok,message='Invalid input'){if(!ok)throw Object.assign(Error(message),{public:true})}
export function seal(value,address){
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(process.env.MAIL_KEY,'hex'),nonce);
 cipher.setAAD(Buffer.from(address));
 return Buffer.concat([nonce,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
export function open(box){
 const buf=Buffer.from(box.secret_ref,'base64'), d=createDecipheriv('aes-256-gcm',Buffer.from(process.env.MAIL_KEY,'hex'),buf.subarray(0,12));
 d.setAAD(Buffer.from(box.address));d.setAuthTag(buf.subarray(-16));
 return Buffer.concat([d.update(buf.subarray(12,-16)),d.final()]).toString('utf8')
}
export const mid=address=>'<'+randomUUID()+'@'+address.split('@')[1]+'>';
export async function transaction(db,fn){
 await db.query('begin');
 try{const result=await fn();await db.query('commit');return result}
 catch(e){await db.query('rollback');throw e}
}
export async function suppress(db,address,reason){
 await db.query('insert into suppression(email,reason) values($1,$2) on conflict(email) do update set reason=case when suppression.reason=\'reply\' then excluded.reason else suppression.reason end',[address,reason]);
 await db.query('update enrollment set stopped_at=now() where contact_id=(select id from contact where email=$1)',[address]);
 await db.query("update delivery set state='cancelled' where contact_id=(select id from contact where email=$1) and state='pending'",[address]);
 await db.query("update manual set state='cancelled' where recipient=$1 and state='pending' and (test_run is not null or reply_to is null or $2<>'reply')",[address,reason]);
}
const line=v=>typeof v==='string'&&v.trim()&&!/[\r\n]/.test(v)&&v.length<=400;
const list=value=>(value||'').toLowerCase().split(/[,;]/).map(s=>s.trim()).filter(Boolean);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export async function action(db,p,verify,approved=null){
 const checkTo=addresses=>check(!approved||addresses.every(a=>approved.includes(a)),'Only approved personal addresses can receive tests. Check To, Cc and Bcc.');
 const rows=async(sql,args)=>(await db.query(sql,args)).rows;
 const one=async(...args)=>(await rows(...args))[0];
 const op=p.op;
 if(['batchCandidates','batchQueue','batchCancel','batchHistory'].includes(op))return customBatch(db,p,approved);
 if(op==='review')return review(db);
 if(op==='permission'){
   check(line(p.evidence)&&p.evidence.trim().length>=8&&Array.isArray(p.emails)&&p.emails.length&&p.emails.length<=500&&p.emails.every(email),'Provide the consent basis, date and evidence reference');
   const result=await db.query(`insert into permission(email,evidence) select email,$2 from contact where email=any($1) and not exists(select from suppression s where s.email=contact.email) on conflict do nothing`,[p.emails,p.evidence.trim()]);
   return {added:result.rowCount}
 }
 if(op==='unsubscribe')return transaction(db,async()=>{
   check(/^[a-f0-9-]{36}$/.test(p.token));
   const record=await one('select email from permission where token=$1',[p.token]);
   check(record,'Invalid link');await suppress(db,record.email,'opt_out');return {}
 });
 if(op==='reconcile')return transaction(db,async()=>{
   check(line(p.reason)&&p.reason.trim().length>=8,'Record the outcome and provider reference');
   const outcome=await one(`with updated as (
     update delivery set detail='Reviewed · no retry' where message_id=$1 and state='uncertain' and detail is distinct from 'Reviewed · no retry' returning message_id
   ), reviewed as (
     update manual set detail='Reviewed · no retry' where message_id=$1 and state='uncertain' and detail is distinct from 'Reviewed · no retry' returning message_id
   ) select * from updated union all select * from reviewed`,[p.messageId]);
   check(outcome,'Message no longer needs review');
   await rows('insert into event(info) values($1)',['Reviewed '+p.messageId+' · '+p.reason]);return {}
 });
 if(op==='release')return transaction(db,async()=>{
   check(line(p.reason)&&p.reason.trim().length>=8,'Record the resolution before releasing');
   check(!await one(`select from (select mailbox_id,state,detail from delivery union all select mailbox_id,state,detail from manual) u join mailbox m on m.id=u.mailbox_id where split_part(m.address,'@',2)=$1 and u.state='uncertain' and u.detail is distinct from 'Reviewed · no retry' limit 1`,[p.domain]),'Reconcile uncertain sends in Mail operations first');
   check(await one('delete from domain_hold where domain=$1 returning domain',[p.domain]),'Hold already removed');
   await rows('insert into event(info) values($1)',['Domain released '+p.domain+' · '+p.reason]);return {}
 });
 if(op==='manualPause'){
   check(typeof p.paused==='boolean');
   await rows('update config set manual_paused=$1',[p.paused]);return {}
 }
 if(op==='library')return rows('select id,name,created_at from letter_library order by id desc limit 100');
 if(op==='manualState')return one('select state,accepted_at,due_at from manual where id=$1',[p.id]);
 if(op==='outcomes')return rows(`with sent as (
  select d.mailbox_id,c.email,min(d.accepted_at) first_at from delivery d join contact c on c.id=d.contact_id where d.state='accepted' group by 1,2
 ) select m.address,count(distinct s.email) reached,
 count(distinct s.email) filter(where i.sender is not null and coalesce(i.rating,'Neutral') not in ('Automated','Bounced','Opt-out')) replies,
 count(distinct s.email) filter(where i.rating='Hot') hot,
 count(distinct s.email) filter(where i.rating='Warm') warm,
 count(distinct s.email) filter(where i.rating='Cold') cold,
 count(distinct s.email) filter(where i.had_auto) automated,
 count(distinct s.email) filter(where stop.reason='hard_bounce') bounced,
 count(distinct s.email) filter(where stop.reason='opt_out') opted
 from mailbox m left join sent s on s.mailbox_id=m.id left join lateral (
   select sender,rating,bool_or(rating='Automated') over() had_auto from inbox where mailbox_id=m.id and sender=s.email and received_at>=s.first_at
   order by case when rating in ('Hot','Warm','Cold','Meeting','Qualified') then 0 when rating in ('Bounced','Automated','Opt-out') then 2 else 1 end,received_at desc,uid desc limit 1
 ) i on true left join suppression stop on stop.email=s.email group by m.id order by m.address`);
 if(op==='customTiming')return transaction(db,async()=>{
   check(Array.isArray(p.emails)&&p.emails.length>0&&p.emails.length<=500&&p.emails.every(email)&&integer(p.step,0,100),'Choose contacts and a step');
   const due=p.when?DateTime.fromISO(p.when,{zone:'Asia/Kolkata'}):DateTime.now();
   check(due.isValid&&(!p.when||due>DateTime.now()),'Choose a future time in India');
   const changed=await rows(`update delivery d set due_at=$1 from contact c join permission p on p.email=c.email
      where d.contact_id=c.id and c.email=any($2) and d.step=$3 and d.state='pending' and d.batch_id is null
      and not exists(select from suppression s where s.email=c.email) returning d.message_id`,[due.toISO(),p.emails,p.step]);
   await rows('insert into event(info) values($1)',['Adjusted pending step '+p.step+' for '+changed.length+' contacts']);
   return {count:changed.length}
 });
 if(op==='letter')return one('select * from letter_library where id=$1',[p.id]);
 if(op==='saveLetter'){
   const {subject,body,html}=p;
   check(line(p.name)&&line(subject)&&typeof body==='string'&&body.trim()&&body.length<=50000&&(!html||typeof html==='string'&&html.length<=300000),'Give this template a name, subject and message.');
   return one('insert into letter_library(name,value) values($1,$2) returning id',[p.name,{subject,body,html:cleanLetter(html)}])
 }
 if(op==='deleteLetter'){
   await rows('delete from letter_library where id=$1',[p.id]);return {}
 }
 if(op==='work')return rows('select * from work_section where revision=(select revision from config) order by stamp');
 if(op==='keep')return transaction(db,async()=>{
   const {section,value:d}=p;
   const dates=a=>Array.isArray(a)&&a.every(x=>typeof x==='string'&&DateTime.fromISO(x).toISODate()===x);
   const gaps=Array.isArray(d?.gaps)&&d.gaps.every(x=>integer(x,0,90)||x==='');
   check(d&&JSON.stringify(d).length<3500000,'Reduce embedded images before saving');
   if(section==='drafts'){
     check(gaps&&Array.isArray(d.drafts)&&d.drafts.length===d.gaps.length+1&&d.drafts.every(x=>typeof x==='string')&&Array.isArray(d.rich)&&typeof d.subject==='string'&&typeof d.signature==='string','Check drafts and gaps (0–90 days)');
     await rows('insert into draft_copy(value) values($1)',[d])
   }else if(section==='calendar')check(gaps&&dates(d.holidays),'Check holidays and gaps (0–90 days)');
   else check(section==='schedule'&&d.settings&&Array.isArray(d.days)&&d.days.every(x=>integer(x,0,6)),'Check schedule');
   check((await one('select revision from config for share')).revision===p.revision,'Campaign changed. Reload before saving.');
   const saved=await one(`insert into work_section values($1,$2,$3,nextval('work_stamp')) on conflict(section)
     do update set revision=excluded.revision,value=excluded.value,stamp=excluded.stamp
     where work_section.revision<>excluded.revision or work_section.stamp=$4 returning stamp`,[section,p.revision,d,p.stamp||null]);
   check(saved,'A teammate saved this section. Reload to review their changes.');return saved
 });
 if(op==='testProgress')return rows(`select test_step,state,due_at,accepted_at,jsonb_array_length(remaining) left_count from manual where test_run=$1 order by test_step`,[p.run]);
 if(op==='stopTest'){
   check(await one("update manual set state='cancelled' where test_run=$1 and state='pending' returning id",[p.run]),'No pending test step. Refresh to check progress.');return {}
 }
 if(op==='startTest')return transaction(db,async()=>{
   check(process.env.DELIVERY==='on'&&process.env.SYNC==='on','Delivery is disabled');
   check(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(p.run),'Invalid test ID');
   const recipient=p.to?.trim().toLowerCase();
   check(email(recipient)&&Array.isArray(p.steps)&&p.steps.length>=1&&p.steps.length<=26,'Enter one test address and 1–26 steps');
   checkTo([recipient]);
   const steps=[];
   p.steps.forEach((x,i)=>{
     check(line(x.subject)&&typeof x.body==='string'&&x.body.trim()&&x.body.length<=60000&&typeof x.html==='string'&&x.html.length<=320000&&integer(x.minutes,0,1440),'Check test message '+(i+1)+' and minutes');
     steps.push({subject:standaloneSubject(x.subject,i,steps),body:x.body,html:cleanLetter(x.html),minutes:x.minutes})
   });
   const box=await one(`select address from mailbox m where m.id=$1 and ${health} for update`,[p.box]);
   check(box,'Check mailbox sync and domain holds');
   if(await one('select from manual where test_run=$1',[p.run]))return {};
   check(!(await one('select manual_paused from config')).manual_paused,'Manual mail is paused');
   if(approved&&p.restartAfterReply===true){
     await rows(`delete from suppression where email=$1 and reason='reply'
       and exists(select from contact c join enrollment e on e.contact_id=c.id join delivery d on d.contact_id=c.id
         where c.email=$1 and c.deleted_at is null and e.stopped_at is not null and d.state='accepted')
       and not exists(select from manual where recipient=$1 and state in ('pending','claimed','uncertain'))`,[recipient]);
   }
   check(!await one('select from suppression where email=$1',[recipient]),'Address is suppressed');
   const first=steps.shift();
   await rows(`insert into manual(mailbox_id,recipient,cc,bcc,subject,body,html,message_id,independent,test_run,test_step,remaining)
     values($1,$2,'','',$3,$4,$5,$6,true,$7,0,$8)`,[p.box,recipient,first.subject,first.body,first.html,mid(box.address),p.run,JSON.stringify(steps)]);
   return {}
 });
 if(op==='draftCopy')return one('select id,value,created_at from draft_copy order by id desc limit 1');
 if(op==='saveDraftCopy'){
   const d=p.value;
   check(Array.isArray(d?.drafts)&&d.drafts.every(x=>typeof x==='string')&&Array.isArray(d.gaps)&&Array.isArray(d.rich)&&typeof d.subject==='string'&&typeof d.signature==='string','Invalid draft');
   check(JSON.stringify(d).length<3500000,'Reduce embedded images before saving');
   return one('insert into draft_copy(value) values($1) returning id,created_at',[d])
 }
 if(op==='variantResults')return rows(`select v.id,v.branding->>'key' letter,v.subject,count(distinct e.contact_id)::int assigned,
   count(distinct d.contact_id)::int sent,count(distinct e.contact_id) filter(where s.reason='reply')::int replies,
   count(distinct e.contact_id) filter(where s.reason='hard_bounce')::int bounced
   from sequence_version v left join enrollment e on e.version_id=v.id left join contact c on c.id=e.contact_id
   left join suppression s on s.email=c.email left join delivery d on d.contact_id=e.contact_id and d.state='accepted' and d.step=0
   where v.branding ? 'key' group by v.id order by v.id desc limit 100`);
 if(op==='versions')return rows('select id,subject,created_at from sequence_version order by id desc limit 100');
 if(op==='version'){
   const version=await one('select * from sequence_version where id=$1',[p.id]);check(version);
   const steps=await rows('select * from template where version_id=$1 order by step',[p.id]);
   return {...version,steps}
 }
 if(op==='campaignCopy'){
   const item=await one('select c.email recipient,d.state from delivery d join contact c on c.id=d.contact_id where d.message_id=$1',[p.messageId]);
   check(item,'Message unavailable');
   const mail=await sequenceMessage(db,p.messageId);
   return {...item,subject:mail.subject,body:mail.text,html:mail.html,campaign:true}
 }
 if(op==='outgoing'){
   const item=await one(`select recipient,subject,body,html,cc,bcc,company,reply_to,state,due_at,accepted_at,
     array(select f->>'name' from jsonb_array_elements(files) f) attachments from manual where message_id=$1`,[p.messageId]);
   check(item,'Message unavailable');return item
 }
 if(op==='reschedule'){
   const due=p.when?DateTime.fromISO(p.when,{zone:'Asia/Kolkata'}):DateTime.now();
   check(due.isValid&&(!p.when||due>DateTime.now()),'Choose a future time in India');
   if(!p.manual)check(!await one('select from delivery where message_id=$1 and batch_id is not null',[p.messageId]),'Cancel the waiting custom batch before rescheduling this step.');
   const table=p.manual?'manual':'delivery';
   check(await one("update "+table+" set due_at=$2 where message_id=$1 and state='pending' returning message_id",[p.messageId,due.toISO()]),'Only pending messages can be rescheduled');return {}
 }
 if(op==='status')return {
   mailStudio:true,manualDefaults,
   safety:1,config:await one('select * from config'),
   unread:(await one('select count(*)::int n from inbox where not seen and not trashed')).n,
   boxes:(await rows('select id,address,display_name,enabled,verified_at,checked_at,issue,next_send_at from mailbox order by id')).map(b=>({...b,display_name:senderName(b.display_name)})),
   sectors:await rows('select * from sector order by name'),
   alerts:await rows("select * from event where info not ilike 'Incoming mail%' order by id desc limit 30"),
   live:process.env.DELIVERY==='on'&&process.env.SYNC==='on',sync:process.env.SYNC==='on'
 };
 if(op==='save')return transaction(db,async()=>{
   await one('select revision from config for update');
   if(p.stamps){
     const current=await rows('select section,stamp from work_section where revision=$1',[p.revision]);
     check(current.every(c=>c.stamp===p.stamps[c.section]),'A teammate saved changes. Reload and review them before publishing.')
   }
   const {settings:s,days,holidays,gaps,subject,drafts,signature,pauseAt}=p.value;
   const clock=x=>/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
   check(integer(s.domainLimit,1,1000000)&&line(s.identity)&&line(s.startAt)&&DateTime.fromISO(s.startAt,{zone:'Asia/Kolkata'}).isValid,'Set a launch time, business address and domain limit');
   check(!pauseAt||DateTime.fromISO(pauseAt,{zone:'Asia/Kolkata'})>DateTime.fromISO(s.startAt,{zone:'Asia/Kolkata'}),'Pause must follow launch');
   check(clock(s.start)&&clock(s.end)&&s.start<s.end&&integer(s.min,1,86400)&&integer(s.max,s.min,86400)&&integer(s.limit,1,100000)&&integer(s.fresh,0,s.limit),'Check sending hours, limits and gaps');
   check(days.length&&days.every(d=>integer(d,0,6))&&holidays.every(d=>DateTime.fromISO(d).isValid)&&(!pauseAt||DateTime.fromISO(pauseAt,{zone:'Asia/Kolkata'}).isValid),'Check calendar');
   check(line(subject)&&typeof signature==='string'&&signature.trim()&&drafts.length&&drafts.every(d=>d.trim()&&d.length<=50000)&&gaps.length===drafts.length-1&&gaps.every(g=>integer(g,0,90)),'Complete subject, signature, drafts and gaps');
   const {rich=[],footerHtml=null}=p.value;
   check(Array.isArray(rich)&&rich.length<=drafts.length&&rich.every(h=>!h||typeof h==='string'&&h.length<=300000)&&(!footerHtml||typeof footerHtml==='string'&&footerHtml.length<=300000),'Reduce the size of your formatted drafts');
   const formatted=rich.map(cleanLetter),footer=cleanLetter(footerHtml);
   const design=p.value.design||{};
   const {variants=[],subjects=[],logo='',disclaimer='',sender=''}=design;
   check(Array.isArray(variants)&&variants.length<=25&&Array.isArray(subjects)&&subjects.every(x=>!x||line(x)),'Check versions and subjects');
   check(!logo||(line(logo)&&/^https:\/\//i.test(logo)),'Use an HTTPS logo address');
   check(typeof disclaimer==='string'&&disclaimer.length<=8000&&(!sender||line(sender)),'Check footer details');
   const excluded=design.excluded||[];
   check(Array.isArray(excluded)&&excluded.every(x=>/^\d+$/.test(x)),'Invalid excluded sectors');
   const keys=new Set(),routes=[],versions={};
   async function persistVariant(variant){
     const {key,sector='',cap=null,steps={}}=variant;
     check(/^[A-Z]$/.test(key)&&!keys.has(key)&&(!sector||await one('select id from sector where id=$1',[sector])),'Check version and sector');
     keys.add(key);
     check(cap===null||integer(cap,0,1000000),'Check the daily sector limit');
     const title=normalizeFields(steps[0]?.subject||subject);
     check(line(title),'Complete the subject');
     const version=await one('insert into sequence_version(subject,signature,footer_html,branding) values($1,$2,$3,$4) returning id',[title,normalizeFields(signature),footer?normalizeFields(footer):null,{sender,logo,disclaimer,key,sector}]);
     for(const [i,base] of drafts.entries()){
       const o=steps[i]||{},custom=i?o.subject||subjects[i]||null:null;
       const text=o.body??base,html=o.body===undefined?formatted[i]:cleanLetter(o.html);
       const gap=i?o.gap??gaps[i-1]:0;
       check(typeof text==='string'&&text.trim()&&text.length<=50000&&(!custom||line(custom))&&(!i||integer(gap,0,90))&&(!html||html.length<=300000),'Check version '+key+' step '+(i+1));
       await rows('insert into template(version_id,step,gap_days,body,html,subject) values($1,$2,$3,$4,$5,$6)',[version.id,i,gap,normalizeFields(text),html?normalizeFields(html):null,custom?normalizeFields(custom):null]);
     }
     versions[key]=version.id;
     if(!variant.off)routes.push({key,id:version.id,sector:String(sector),cap});
     return version
   }
   const v=await persistVariant({key:'A',off:design.off});
   for(const variant of variants)await persistVariant(variant);
   for(const r of routes)if(r.sector)check(routes.every(v=>v.sector!==r.sector||v.cap===r.cap),'Use the same daily limit for all versions of one sector');
   check(routes.some(r=>!r.sector),'Keep at least one version for the shared audience');
   const saved=await one('update config set value=$1,version_id=$2,revision=revision+1 where revision=$3 returning revision',[{settings:s,days,holidays,gaps,subject,drafts,signature,pauseAt,rich:formatted,footerHtml:footer,design,routes,versions},v.id,p.revision]);
   check(saved,'Settings changed elsewhere. Reload before saving.');await db.query('update daily set allowance=$1,planned_at=null where day=current_date',[s.fresh]);
   return {...saved,...await refreshPending(db,versions,{days,holidays,gaps},!!approved)};
 });
 if(op==='cancel'){
   const cancelled=await db.query("update manual set state='cancelled' where message_id=$1 and state='pending'",[p.messageId]);
   check(cancelled.rowCount===1,'Message is already in progress or no longer pending');return {}
 }
 if(op==='pause'){
   check(typeof p.paused==='boolean');
   if(p.paused){await rows('update config set paused=true');return {}}
   return transaction(db,async()=>{
     const cfg=await one('select * from config for update');
     const reason=gate(cfg);
     check(!reason||reason==='Scheduled start',reason);
     check(await one(`select 1 from mailbox m where ${health} limit 1`),'No healthy sender');
     check(!(await one("select 1 from delivery where state='uncertain' and detail is distinct from 'Reviewed · no retry' union all select 1 from manual where state='uncertain' and detail is distinct from 'Reviewed · no retry' limit 1")),'Resolve uncertain sends first');
     await rows('update config set paused=false');return {}
   });
 }
 if(op==='sector'){
   check(line(p.name));return one('insert into sector(name) values($1) on conflict(lower(btrim(name))) do update set name=excluded.name returning *',[p.name.trim()])
 }
 if(op==='import')return transaction(db,async()=>{
   if(approved)checkTo(p.rows.map(c=>c.email));
   check(Array.isArray(p.rows)&&p.rows.length<=1000&&p.rows.every(c=>email(c.email)&&c.email===c.email.toLowerCase()&&c.company),'Check imported email addresses and companies');
   check(p.rows.every(c=>c.row&&typeof c.row==='object'&&!Object.keys(c.row).some(h=>/password|app secret|api key|access token/i.test(h))),'Remove sensitive columns from the contact file');
   const data=JSON.stringify(p.rows);
   const added=await db.query(`insert into contact(email,company_key,zone,fields)
     select x->>'email',x->>'company','Asia/Kolkata',x->'row' from jsonb_array_elements($1::jsonb) x
     on conflict(email) do nothing`,[data]);
   await rows(`insert into membership select $2,c.id from jsonb_array_elements($1::jsonb) x join contact c on c.email=x->>'email' on conflict do nothing`,[data,p.sector]);
   return {added:added.rowCount}
 });
 if(op==='box'){
   const address=p.address.trim().toLowerCase();
   check(email(address)&&line(p.name)&&p.password?.length>0,'Check mailbox details');
   check((process.env.MAIL_DOMAINS||'').toLowerCase().split(',').map(x=>x.trim()).includes(address.split('@')[1]),'Domain not configured');
   const secret=seal(p.password,address);
   try{await verify({address,secret_ref:secret})}catch{await rows("insert into event(info) values($1)",['Verification failed for '+address]);check(false,'SMTP or IMAP verification failed')}
   return one(`insert into mailbox(address,display_name,secret_ref,verified_at) values($1,$2,$3,now())
   on conflict(address) do update set display_name=excluded.display_name,secret_ref=excluded.secret_ref,verified_at=now(),issue=null returning id`,[address,senderName(p.name),secret])
 }
 if(op==='enable'){check(typeof p.enabled==='boolean'&&p.ids.length>0);await rows('update mailbox set enabled=$1 where id=any($2::bigint[])',[p.enabled,p.ids]);return {}}
 if(op==='priority'){
   check(Array.isArray(p.ids)&&p.ids.length&&p.ids.length<=500);
   const when=p.when?DateTime.fromISO(p.when,{zone:'Asia/Kolkata'}):DateTime.now();
   check(when.isValid);
   const changed=await db.query(`update contact c set priority_after=$2 where id=any($1) and not exists(select 1 from enrollment where contact_id=c.id) and not exists(select 1 from suppression where email=c.email)`,[p.ids,p.clear?null:when.toISO()]);
   return {count:changed.rowCount}
 }
 if(op==='stop'){check(p.emails.length<=500&&p.emails.every(email));return transaction(db,async()=>{for(const e of p.emails)await suppress(db,e.toLowerCase(),'manual');return {}})}
 if(op==='manual'){
   check(process.env.DELIVERY==='on'&&process.env.SYNC==='on','Delivery is disabled');
   check(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(p.requestId),'Refresh the composer before queueing');
   const previous=await one('select id from manual where request_id=$1',[p.requestId]);if(previous)return previous;
   const box=await one('select address from mailbox where id=$1 and enabled',[p.box]);check(box,'Select an enabled mailbox');
   if(p.independent===true){
     check(!(await one('select manual_paused from config')).manual_paused,'Manual mail is paused');
     check(await one(`select m.id from mailbox m where m.id=$1 and ${health}`,[p.box]),'Check mailbox sync and domain holds before sending');
   }
   check(!p.html||typeof p.html==='string'&&p.html.length<=320000,'Reduce the image or message size');
   check(!p.company||line(p.company),'Check the company name');
   const parent=p.uid?await one("select * from inbox where mailbox_id=$1 and folder='INBOX' and uid_validity=$2 and uid=$3",[p.box,p.validity,p.uid]):null;
   check(!p.uid||parent,'Thread unavailable');
   const recipient=parent?(parent.participants?.replyTo?.[0]||parent.sender):p.to?.trim().toLowerCase(),cc=list(p.cc),bcc=list(p.bcc);
   if(parent&&p.to)check(recipient===p.to.trim().toLowerCase(),'The reply address changed. Reopen this conversation.');
   const recipients=[recipient,...cc,...bcc];
   checkTo(recipients);
   check(recipients.every(email)&&new Set(recipients).size===recipients.length&&p.body?.trim()&&line(parent?.subject||p.subject),'Check recipients, subject and message');
   check(!await one("select 1 from suppression where email=any($1) and not(reason='reply' and email=$2 and $3)",[recipients,recipient,!!parent]),'Address is suppressed');
   const files=p.files||[];
   check(Array.isArray(files)&&files.length<=5&&files.every(f=>line(f.name)&&!/[/\\]/.test(f.name)&&/\.(pdf|png|jpg|jpeg|txt|csv|xlsx|docx)$/i.test(f.name)&&typeof f.data==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(f.data))&&files.reduce((n,f)=>n+f.data.length,0)<=4000000,'Check attachment types and total size (3 MB)');
   const due=p.when?DateTime.fromISO(p.when,{zone:'Asia/Kolkata'}).toISO():new Date().toISOString();check(due&&(!p.when||DateTime.fromISO(due)>DateTime.now()),'Choose a future date and time in India');
   return one(`insert into manual(mailbox_id,recipient,cc,bcc,subject,body,reply_to,message_id,due_at,files,request_id,independent,html,company) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) on conflict(request_id) do update set request_id=excluded.request_id returning id`,[p.box,recipient,cc.join(','),bcc.join(','),parent?'Re: '+parent.subject.replace(/^re:\s*/i,''):p.subject,p.body,parent?.message_id,mid(box.address),due,JSON.stringify(files),p.requestId,p.independent===true,cleanLetter(p.html),p.company||null])
 }
 if(op==='overview'){
   const stats=await one(`select
    (select count(*) from contact) contacts,
    (select count(*) from delivery where state='pending')+(select count(*) from manual where state='pending') pending,
    (select count(*) from delivery where state='accepted' and accepted_at>=current_date and step=0) fresh,
    (select count(*) from delivery where state='accepted' and accepted_at>=current_date and step>0) followups,
    (select count(*) from manual where state='accepted' and accepted_at>=current_date) manual,
    (select count(*) from inbox where received_at>=current_date) incoming,
    (select count(*) from suppression) suppressed,
    (select count(*) from delivery where state='uncertain')+(select count(*) from manual where state='uncertain') uncertain`);
   const trend=await rows(`with days as (select current_date-i as day from generate_series(0,13) i),
    grouped as (select accepted_at::date as day,count(*) as sent from (
      select accepted_at from delivery where accepted_at>=current_date-13 union all select accepted_at from manual where accepted_at>=current_date-13
    ) x group by 1)
    select to_char(days.day,'DD Mon') label,coalesce(sent,0) sent from days left join grouped using(day) order by days.day`);
   const sequence=await rows("select step,count(*)::int n from delivery where state='accepted' and accepted_at>=current_date group by step order by step");
   return {stats,trend,sequence}
 }
 if(op==='history'){
   check(email(p.address));
   const items=await rows(`select * from (
     select received_at as stamp,'Incoming' as kind,subject,body_text as body,uid,uid_validity,null::jsonb as fields,null::text as signature,0 as step
       from inbox where sender=$1 and mailbox_id=$2
     union all select accepted_at,'Manual',subject,body,null,null,null,null,0 from manual where recipient=$1 and mailbox_id=$2 and state='accepted'
     union all select d.accepted_at,'Campaign',coalesce(d.sent_subject,t.subject,v.subject),t.body,null,null,
       case when nullif(v.branding->>'sender','') is null then coalesce(d.sent_fields,e.merge_snapshot) else coalesce(d.sent_fields,e.merge_snapshot)||jsonb_build_object('Sender Name',upper(left(v.branding->>'sender',1))||substr(v.branding->>'sender',2)) end,
       v.signature||case when d.step=0 and coalesce(v.branding->>'disclaimer','')<>'' then E'\\n\\n'||(v.branding->>'disclaimer') else '' end,
       case when d.sent_subject is null and t.subject is null then d.step else 0 end from delivery d
     join contact c on c.id=d.contact_id join enrollment e on e.contact_id=d.contact_id join sequence_version v on v.id=d.version_id
     join template t on t.version_id=d.version_id and t.step=d.step
     where c.email=$1 and d.mailbox_id=$2 and d.state='accepted'
   ) items order by stamp desc limit 15`,[p.address,p.box]);
   return items.map(({fields,signature,step,...r})=>{
     const fill=s=>s.replace(/\{([^{}]+)\}/g,(_,key)=>Object.hasOwn(fields,key.trim())?String(fields[key.trim()]??''):'');
     return fields?{...r,subject:(step?'Re: ':'')+fill(r.subject),body:fill(r.body)+'\n\n'+fill(signature)}:r
   })
 }
 if(op==='analytics'){
   check(/^\d{4}-(0[1-9]|1[012])$/.test(p.month));
   const since=p.month+'-01';
   return rows(`with sends as (
      select mailbox_id,accepted_at,step from delivery where state='accepted'
      union all select mailbox_id,accepted_at,-1 from manual where state='accepted'
   ), totals as (select mailbox_id,count(*) filter(where step=0) fresh,count(*) filter(where step>0) followups,count(*) filter(where step=-1) manual
   from sends where accepted_at>=$1::date and accepted_at<$1::date+interval '1 month' group by mailbox_id),
   replies as (select mailbox_id,count(*) incoming,count(distinct contact_id) contacts from inbox where received_at>=$1::date and received_at<$1::date+interval '1 month' group by mailbox_id)
   select address,fresh,followups,manual,incoming,contacts from mailbox m left join totals t on t.mailbox_id=m.id left join replies r on r.mailbox_id=m.id order by address`,[since])
 }
 const offset=integer(p.offset,0,10000000)?p.offset:0;
 const search=String(p.search||'').trim().slice(0,200);
 const bounds=[p.from||null,p.to||null];
 const category="coalesce(i.rating,case when i.sender ~* '^(postmaster|mailer-daemon)@' then 'Bounced' when i.subject ~* '^(out of office|automatic reply|auto.reply|away from)' then 'Automated' else 'Neutral' end)";
 if(op==='message'){
   return one("select body_text,body_html,attachment_names,participants from inbox where mailbox_id=$1 and uid=$2 and uid_validity=$3 and folder='INBOX'",[p.box,p.uid,p.validity])
 }
 if(op==='triage'){
   check(Array.isArray(p.items)&&p.items.length>0&&p.items.length<=50);
   check(['read','unread','trash','restore','Hot','Warm','Cold','Neutral','Automated','Bounced','Qualified','Meeting'].includes(p.change));
   const changed=await rows(`update inbox i set seen=case when $2='read' then true when $2='unread' then false else seen end,
    trashed=case when $2='trash' then true when $2='restore' then false else trashed end,
    rating=case when $2 in ('read','unread','trash','restore') then rating else $2 end
    from jsonb_to_recordset($1::jsonb) as v(mailbox_id bigint,uid bigint,uid_validity bigint)
    where i.folder='INBOX' and i.mailbox_id=v.mailbox_id and i.uid=v.uid and i.uid_validity=v.uid_validity returning i.uid`,[JSON.stringify(p.items),p.change]);
   return {count:changed.length}
 }
 // Group at each grain before counting people. Summing daily unique counts
 // double-counts anyone replying on more than one date.
 if(op==='insights'){
   const periods=await rows(`with events as (
     select accepted_at stamp,step,false direct,null::text sender,null::text rating,null::bigint uid,mailbox_id
     from delivery where state='accepted'
     union all select accepted_at,-1,reply_to is not null,null,null,null,mailbox_id from manual where state='accepted'
     union all select received_at,null,false,case when contact_id is not null or exists(
       select from manual m where m.recipient=i.sender and m.state='accepted' and m.accepted_at<=i.received_at
     ) then lower(i.sender) end,${category},uid,mailbox_id from inbox i
   ), scoped as (
     select e.*,period from events e cross join lateral
     (values ('Total'),(to_char(stamp,'YYYY-MM')),(to_char(stamp,'YYYY-MM-DD'))) g(period)
     where ($1::date is null or stamp >= $1::date) and ($2::date is null or stamp<$2::date+1)
     and ($3::bigint is null or mailbox_id=$3)
   ), counts as (
     select period,count(*) filter(where sender is not null and rating not in ('Bounced','Automated'))::int matched,count(*) filter(where sender is null and rating not in ('Bounced','Automated'))::int other,count(distinct stamp::date)::int active,count(step)::int sent,
     count(*) filter(where direct)::int direct,count(*) filter(where step=-1)::int manual,
     count(*) filter(where step=0)::int fresh,count(*) filter(where step>0)::int followups,
     count(*) filter(where rating='Bounced')::int bounced,count(*) filter(where rating='Automated')::int automated,
     count(*) filter(where rating is not null)::int incoming
     from scoped group by period
   ), stages as (
     select period,jsonb_object_agg(step,n) steps from (
       select period,step,count(*) n from scoped where step>=0 group by period,step
     ) by_step group by period
   ), people as (
     select period,count(*)::int replies,count(*) filter(where rating='Hot')::int hot,
     count(*) filter(where rating='Warm')::int warm,count(*) filter(where rating='Cold')::int cold,
     count(*) filter(where rating='Qualified')::int qualified,count(*) filter(where rating='Meeting')::int meetings
     from (
       select distinct on(period,sender) period,sender,rating from scoped
       where sender is not null and rating not in ('Bounced','Automated','Opt-out')
       order by period,sender,(rating<>'Neutral') desc,stamp desc,mailbox_id desc,uid desc
     ) per_person group by period
   )
   select * from counts left join people using(period) left join stages using(period) order by period desc`,[...bounds,p.box||null]);
   return periods
 }
 if(op==='stageProgress'){
   return rows(`with jobs as (
     select d.step,d.state,d.accepted_at,coalesce((select send_at from custom_batch where id=d.batch_id),d.due_at) due_at,d.claimed_at,c.email from delivery d join contact c on c.id=d.contact_id
     where ($1::bigint is null or d.mailbox_id=$1)
     union all select -1,state,accepted_at,due_at,claimed_at,recipient from manual where ($1::bigint is null or mailbox_id=$1)
   ), totals as (
     select step,count(*) filter(where state='accepted')::int sent,
     count(*) filter(where state='accepted' and accepted_at>=current_date and accepted_at<current_date+1)::int today,
     count(*) filter(where state in ('pending','claimed'))::int remaining,
     count(*) filter(where state in ('pending','claimed') and due_at<current_date+1)::int pending,
     count(*) filter(where state='failed' and coalesce(claimed_at,due_at)::date=current_date)::int failed
     from jobs where state<>'cancelled' group by step
   ), responses as (
     select step,count(*) filter(where kind='reply')::int replies,count(*) filter(where kind='hard_bounce')::int bounced
     from (
       select distinct on (j.email,r.kind) j.step,r.kind,j.email from jobs j join (
         select sender email,'reply' kind,received_at stamp from inbox i
         where ${category} not in ('Bounced','Automated','Opt-out') and ($1::bigint is null or mailbox_id=$1)
         union all select email,reason,recorded_at from suppression where reason='hard_bounce'
       ) r on r.email=j.email and j.accepted_at<=r.stamp where j.state='accepted'
       order by j.email,r.kind,r.stamp,j.accepted_at desc,j.step desc
     ) last_send group by step
   ) select * from totals left join responses using(step) order by step`,[p.box||null])
 }
 if(op==='report'){
   return rows(`with events as (
     select accepted_at stamp,mailbox_id,step from delivery where state='accepted'
     union all select accepted_at,mailbox_id,-1 from manual where state='accepted'
     union all select received_at,mailbox_id,case when ${category}='Bounced' then -3 when ${category}='Automated' then -4 when contact_id is not null then -2 else -5 end from inbox i
   ) select to_char(stamp,'YYYY-MM-DD') AS day,step,count(*)::int n from events
   where ($1::date is null or stamp >= $1::date) and ($2::date is null or stamp < $2::date+1) and ($3::bigint is null or mailbox_id=$3)
   group by 1,2 order by 1 desc,2`,[...bounds,p.box||null])
 }
 if(op==='sheetCells')return transaction(db,async()=>{
   const keys=['Full name','F1','F2','Designation','Company Name','Industry','Employee Size','Linkdln Link','State','Website'];
   const cells=p.cells;
   check(Array.isArray(cells)&&cells.length>0&&cells.length<=1000&&cells.every(c=>
     c&&/^\d{1,18}$/.test(c.rowId)&&keys.includes(c.column)&&typeof c.original==='string'&&
     typeof c.value==='string'&&c.value.length<=500)&&
     new Set(cells.map(c=>c.rowId+':'+c.column)).size===cells.length,'Select up to 1,000 editable cells, with up to 500 characters per cell');
   const updated=await rows(`with changes as (
     select * from jsonb_to_recordset($1::jsonb) x("rowId" bigint,"column" text,original text,value text)
   ), grouped as (
     select "rowId" id,jsonb_object_agg("column",value) fields from changes group by "rowId"
   )
   update contact c set fields=c.fields||g.fields from grouped g
   where c.id=g.id and c.deleted_at is null and not exists (
     select from changes x where x."rowId"=c.id and coalesce(c.fields->>x."column",'')<>x.original
   ) returning c.id`,[JSON.stringify(cells)]);
   check(updated.length===new Set(cells.map(c=>String(c.rowId))).size,'A cell changed. Refresh the sheet and try again.');
   return {count:cells.length}
 });
 if(['editFields','bulkEditFields','deleteContacts'].includes(op))return transaction(db,async()=>{
   const deleting=op==='deleteContacts';
   const contacts=op==='editFields'?[{id:p.id,original:p.original}]:p.contacts;
   check(Array.isArray(contacts)&&contacts.length>=1&&contacts.length<=(deleting?1000:50)&&
     contacts.every(c=>c&&/^\d{1,18}$/.test(c.id))&&new Set(contacts.map(c=>String(c.id))).size===contacts.length,deleting?'Select up to 1,000 rows to delete':'Select up to 50 sheet rows');
   if(deleting){
     const deleted=await rows(`update contact set deleted_at=now() where id=any($1::bigint[])
       and deleted_at is null returning email`,[contacts.map(c=>c.id)]);
     check(deleted.length===contacts.length,'Selection changed. Refresh the sheet and select rows again.');
     for(const row of deleted)await suppress(db,row.email,'manual');
     return {count:deleted.length}
   }
   const keys=['Full name','F1','F2','Designation','Company Name','Industry','Employee Size','Linkdln Link','State'];
   check(p.fields&&Object.keys(p.fields).length>0&&Object.entries(p.fields).every(([k,v])=>keys.includes(k)&&typeof v==='string'&&v.length<=500),'Check the selected field and value');
   const edited=await rows(`update contact c set fields=c.fields||$1::jsonb
     from jsonb_to_recordset($2::jsonb) row(id bigint,original jsonb)
     where c.id=row.id and c.deleted_at is null and c.fields=row.original returning c.id`,[p.fields,JSON.stringify(contacts)]);
   check(edited.length===contacts.length,'A contact changed. Refresh the sheet and select rows again.');
   return op==='editFields'?edited[0]:{count:edited.length}
 });
 const phase=`coalesce(s.reason,case when e.contact_id is null then case when c.priority_after is not null then 'priority' else 'fresh' end
     when exists(select from delivery d where d.contact_id=e.contact_id and d.state='accepted')
       and not exists(select from delivery d where d.contact_id=e.contact_id and d.state not in ('accepted','cancelled')) then 'finished' else 'assigned' end)`;
 if(op==='contactCounts')return rows(`select ${phase} kind,count(*)::int n from contact c left join suppression s using(email)
    left join enrollment e on e.contact_id=c.id where c.deleted_at is null and ($1::bigint is null or exists(select from membership where contact_id=c.id and sector_id=$1))
    group by 1`,[p.sector||null]);
 if(op==='folderCounts')return rows(`select case when i.trashed then 'Trash' else ${category} end kind,count(*)::int n
    from inbox i where i.folder='INBOX' and ($1::bigint is null or i.mailbox_id=$1) group by 1`,[p.box||null]);
 if(op==='contacts')return rows(`select ${phase} phase,c.id,c.email,c.priority_after,c.company_key,'Asia/Kolkata'::text zone,c.fields,s.reason,m.address,m.id mailbox_id,
   exists(select from permission where email=c.email) consented,(select count(*) from delivery where contact_id=c.id and state='accepted') sent,
   (select min(accepted_at) from delivery where contact_id=c.id and state='accepted') first_at,
   (select max(received_at) from inbox where contact_id=c.id) last_incoming
   from contact c left join suppression s using(email) left join enrollment e on e.contact_id=c.id left join mailbox m on m.id=e.mailbox_id
   where c.deleted_at is null and ($1::bigint is null or exists(select 1 from membership where contact_id=c.id and sector_id=$1))
   and ($2='' or c.email ilike '%'||$2||'%' or c.fields::text ilike '%'||$2||'%' or c.company_key ilike '%'||$2||'%')
   and ($4='' or $4=${phase})
   and ($5='' or lower(c.fields->>'State')=lower($5)) and c.id>$6::bigint order by c.id limit $7 offset $3`,[p.sector||null,search,offset,p.phase||'',p.region||'',p.exportRows?p.after||0:0,p.exportRows?500:50]);
 if(op==='inbox')return rows(`select i.mailbox_id,i.uid,i.uid_validity,i.sender,i.subject,i.received_at,left(i.body_text,12000) body_text,m.address,i.seen,i.trashed,jsonb_array_length(coalesce(i.attachment_names,'[]')) attachment_count,${category} category
   from inbox i join mailbox m on m.id=i.mailbox_id where i.folder='INBOX' and ($1::bigint is null or m.id=$1)
   and i.trashed=($3='Trash') and ($3 in ('','Trash','All') or $3=${category} or ($3='Inbox' and ${category} not in ('Automated','Bounced')))
   and (not $4 or not i.seen) and ($5='' or concat_ws(' ',i.sender,i.subject,i.body_text) ilike '%'||$5||'%')
   and ($6::date is null or received_at >= $6::date) and ($7::date is null or received_at < $7::date+1)
   order by received_at desc,mailbox_id,uid_validity desc,uid desc limit 50 offset $2`,[p.box||null,offset,p.folder||'',!!p.unread,search,...bounds]);
 if(op==='queue')return rows(`select * from (select d.message_id,m.id as mailbox_id,m.address,c.email,d.step,d.state,coalesce((select send_at from custom_batch where id=d.batch_id),d.due_at) due_at,d.accepted_at,d.detail,coalesce(d.sent_subject,t.subject,b.subject) subject,null::text company from delivery d join template t on t.version_id=d.version_id and t.step=d.step join sequence_version b on b.id=d.version_id join contact c on c.id=d.contact_id join mailbox m on m.id=d.mailbox_id union all select a.message_id,m.id,m.address,a.recipient,-1,a.state,a.due_at,a.accepted_at,a.detail,a.subject,a.company from manual a join mailbox m on m.id=a.mailbox_id) q where ($1='' or state=$1)
   and ($3::bigint is null or mailbox_id=$3) and ($4='' or concat_ws(' ',email,subject,company) ilike '%'||$4||'%') and ($5::int is null or step=$5)
   and ($6::date is null or coalesce(accepted_at,due_at)>=$6::date) and ($7::date is null or coalesce(accepted_at,due_at)<$7::date+1)
   order by coalesce(accepted_at,due_at) desc,email,message_id limit 50 offset $2`,[p.state||'',offset,p.box||null,search,p.step||null,...bounds]);
 check(false,'Unknown operation')
}

// A batch reserves the same delivery row as automation. Its normal due date
// remains intact, so cancelling a batch returns the step to automation.
async function customBatch(db,p,approved){
 const query=async(sql,args)=>(await db.query(sql,args)).rows;
 if(p.op==='batchHistory')return query(`select b.id,b.actor,b.created_at,b.send_at,b.extra,
   count(*)::int total,min(x.step) first_step,max(x.step) last_step,
   count(*) filter(where d.state='pending')::int waiting,
   count(*) filter(where d.state='claimed')::int sending,
   count(*) filter(where d.state='accepted')::int sent,
   count(*) filter(where d.state='uncertain')::int uncertain,
   count(*) filter(where d.state='failed')::int failed,
   count(*) filter(where d.state='cancelled' or d.state is null)::int cancelled
   from (select * from custom_batch order by created_at desc limit 30) b
   cross join lateral jsonb_to_recordset(b.items) x(msg text,step int)
   left join delivery d on d.message_id=x.msg and d.batch_id=b.id
   group by b.id,b.actor,b.created_at,b.send_at,b.extra order by b.created_at desc`);
 const now=DateTime.now().setZone('Asia/Kolkata');
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 return transaction(db,async()=>{
   const browse=p.op==='batchCandidates';
   const [cfg]=await query('select * from config'+(browse?'':' for update'));
   if(!browse)check(uuid.test(p.id),'Invalid batch');
   if(p.op==='batchCancel'){
     const pending=await query(`select d.contact_id,x.fresh from delivery d join custom_batch b on b.id=d.batch_id
       cross join lateral jsonb_to_recordset(b.items) x(msg text,fresh boolean)
       where b.id=$1 and x.msg=d.message_id and d.state='pending' for update of d`,[p.id]);
     const fresh=pending.filter(x=>x.fresh).map(x=>x.contact_id);
     await query("delete from delivery where batch_id=$1 and contact_id=any($2) and step=0 and state='pending'",[p.id,fresh]);
     await query('delete from enrollment e where contact_id=any($1) and not exists(select from delivery where contact_id=e.contact_id)',[fresh]);
     await query("update delivery set batch_id=null,extra=false where batch_id=$1 and state='pending'",[p.id]);
     return {count:pending.length}
   }
   if(!browse){
     const [before]=await query('select jsonb_array_length(items) n from custom_batch where id=$1',[p.id]);
     if(before)return {count:before.n};
     check(cfg.version_id&&cfg.revision===p.revision,'Published campaign changed. Refresh and review your selection.');
     check(line(p.actor)&&typeof p.extra==='boolean'&&Array.isArray(p.items)&&p.items.length>0&&p.items.length<=1000&&
       p.items.every(i=>/^\d+$/.test(i.id)&&integer(i.step,0,1000)&&email(i.email)),'Select 1–1,000 eligible contacts');
     const [waiting]=await query("select count(*)::int n from delivery where batch_id is not null and state='pending'");
     check(waiting.n+p.items.length<=3000,'Up to 3,000 custom messages may wait at once')
   }
   const f=browse?p.filter||{}:{};
   const after=f.after||0;
   check(/^\d+$/.test(after)&&(!f.last||/^\d{4}-\d\d-\d\d$/.test(f.last))&&(!f.sector||/^\d+$/.test(f.sector)),'Invalid filter');
   const scoped=(cfg.value.routes||[]).map(r=>r.sector).filter(Boolean);
   const candidates=await query(`select c.id,c.email,c.company_key,c.fields->>'Company Name' company,
     coalesce(c.fields->>'F1',c.fields->>'Full name') name,coalesce(d.step,0) step,d.due_at,prev.accepted_at last_sent,
     m.address sender, d.message_id, s.id sector_id,s.name sector,
     (select gap_days from template t where t.version_id=d.version_id and t.step=d.step+1) gap
     from contact c join permission pm on pm.email=c.email
     left join enrollment e on e.contact_id=c.id
     left join delivery d on d.contact_id=c.id and d.state='pending'
     left join delivery prev on prev.contact_id=c.id and prev.step=d.step-1 and prev.state='accepted'
     left join mailbox m on m.id=e.mailbox_id
     left join lateral (select z.id,z.name from membership ms join sector z on z.id=ms.sector_id
       where ms.contact_id=c.id order by (z.id=any($1::bigint[])) desc,z.id limit 1) s on true
     where c.id>$2 and ($3::bigint[] is null or c.id=any($3))
       and d.batch_id is null and e.stopped_at is null and (e.contact_id is null or d.message_id is not null)
       and not exists(select from suppression where email=c.email)
       and ($4::text[] is null or c.email=any($4))
       and not exists(select from membership where contact_id=c.id and sector_id=any($5::bigint[]))
       and ($6::bigint is null or exists(select from membership where contact_id=c.id and sector_id=$6))
       and ($7::int is null or coalesce(d.step,0)=$7)
       and ($8::date is null or prev.accepted_at::date=$8)
       and ($9='' or concat_ws(' ',c.email,c.fields->>'Full name',c.fields->>'F1',c.fields->>'Company Name') ilike '%'||$9||'%')
       order by c.id limit 1001`,[scoped,after,browse?null:p.items.map(i=>i.id),approved,cfg.value.design?.excluded||[],
       f.sector||null,f.step===''||f.step==null?null:f.step,f.last||null,String(f.search||'').trim().slice(0,150)]);
   if(browse){
     const rows=candidates.slice(0,1000);
     for(const c of rows){
       if(!c.message_id){
         const routes=(cfg.value.routes||[]).filter(r=>scoped.includes(c.sector_id)?r.sector===c.sector_id:!r.sector);
         const gaps=routes.map(r=>cfg.value.design?.variants?.find(v=>v.key===r.key)?.steps?.[1]?.gap??cfg.value.gaps?.[0]);
         c.gap=new Set(gaps).size>1?'varies':gaps[0]
       }
       delete c.message_id;delete c.company_key
     }
     return {rows,more:candidates.length>1000,revision:cfg.revision}
   }
   const at=p.when?DateTime.fromISO(p.when,{zone:'Asia/Kolkata'}):now;
   check(at.isValid&&at>=now&&at<=now.plus({days:60}),'Choose a future time within 60 days');
   const chosen=new Map(p.items.map(i=>[String(i.id),i]));
   check(candidates.length===p.items.length&&candidates.every(c=>chosen.get(c.id)?.email===c.email&&chosen.get(c.id).step===c.step),
     'Eligibility changed. No messages queued. Refresh the list and select again.');
   const fresh=candidates.filter(c=>!c.message_id);
   const boxes=await query(`select m.id,m.address from mailbox m where ${health} order by random()`);
   const used=await query('select company_key,mailbox_id from enrollment where company_key=any($1)',[fresh.map(c=>c.company_key)]);
   const taken=new Set(used.map(r=>r.mailbox_id+':'+r.company_key));
   const assignments=[];
   for(const c of fresh){
     const box=boxes.find(b=>!taken.has(b.id+':'+c.company_key));
     check(box,'No distinct healthy sender available for every company. Reduce this batch or enable more mailboxes.');
     taken.add(box.id+':'+c.company_key);
     boxes.push(...boxes.splice(boxes.indexOf(box),1));
     const routes=cfg.value.routes||[{id:cfg.version_id,sector:''}];
     const choices=routes.filter(r=>scoped.includes(c.sector_id)?r.sector===c.sector_id:!r.sector);
     check(choices.length,'No active version for this sector');
     const route=choices[Math.floor(Math.random()*choices.length)];
     c.message_id=mid(box.address);
     assignments.push({cid:c.id,bid:box.id,vid:route.id,msg:c.message_id})
   }
   const items=candidates.map(c=>({msg:c.message_id,step:c.step,fresh:!c.sender}));
   await query('insert into custom_batch(id,actor,send_at,extra,items) values($1,$2,$3,$4,$5)',[p.id,p.actor,at.toISO(),p.extra,JSON.stringify(items)]);
   if(assignments.length)await query(`with picks as (select * from jsonb_to_recordset($1) x(cid bigint,bid bigint,vid bigint,msg text)),
     created as (insert into enrollment(contact_id,mailbox_id,company_key,version_id,merge_snapshot)
       select c.id,m.id,c.company_key,p.vid,c.fields||jsonb_build_object('Sender Name',m.display_name)
       from picks p join contact c on c.id=p.cid join mailbox m on m.id=p.bid returning *)
     insert into delivery(contact_id,version_id,mailbox_id,step,due_at,message_id)
       select contact_id,version_id,mailbox_id,0,now(),msg from created join picks on cid=contact_id`,[JSON.stringify(assignments)]);
   const updated=await query(`update delivery set batch_id=$1,extra=($2 and step=0)
     where message_id=any($3) and state='pending' and batch_id is null returning message_id`,[p.id,p.extra,items.map(i=>i.msg)]);
   check(updated.length===items.length,'A message changed. Refresh the selection.');
   return {count:updated.length}
 })
}
