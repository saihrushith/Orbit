import {DateTime} from 'luxon';

// Additive upgrade for the existing single campaign. No contact is opted in by migration.
export async function upgrade(db){
 await db.query(`BEGIN;
 SET LOCAL lock_timeout='5s';
 SET LOCAL search_path=orbit_outreach,pg_catalog;
 ALTER TABLE contact ALTER COLUMN zone SET DEFAULT 'Asia/Kolkata';
 CREATE TABLE IF NOT EXISTS custom_batch(
   id uuid primary key, actor text not null, created_at timestamptz not null default now(),
   send_at timestamptz not null, extra boolean not null, items jsonb not null);
 CREATE TABLE IF NOT EXISTS sending_round (
   id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, opened_at timestamptz NOT NULL,
   expires_at timestamptz NOT NULL, ended_at timestamptz);
 CREATE TABLE IF NOT EXISTS sending_round_slot (
   round_id bigint NOT NULL REFERENCES sending_round ON DELETE CASCADE,
   mailbox_id bigint NOT NULL, message_id text NOT NULL, ready_at timestamptz NOT NULL,
   started_at timestamptz, finished_at timestamptz,
   PRIMARY KEY(round_id,mailbox_id), UNIQUE(round_id,message_id));
 CREATE INDEX IF NOT EXISTS auto_due_by_mailbox ON delivery(mailbox_id,step,due_at)
   WHERE state='pending';
 ALTER TABLE delivery ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES custom_batch;
 ALTER TABLE delivery ADD COLUMN IF NOT EXISTS extra boolean NOT NULL DEFAULT false;
 ALTER TABLE delivery ADD COLUMN IF NOT EXISTS sent_fields jsonb;
 ALTER TABLE delivery ADD COLUMN IF NOT EXISTS sent_subject text;
 ALTER TABLE contact ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
 CREATE INDEX IF NOT EXISTS custom_waiting ON delivery(batch_id) WHERE batch_id IS NOT NULL;
 -- Freeze the original sender, while allowing each step to point at its own published template.
 DO $binding$ DECLARE old_binding name; BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='delivery'::regclass AND conname='delivery_sender_binding') THEN
   CREATE UNIQUE INDEX IF NOT EXISTS enrollment_sender ON enrollment(contact_id,mailbox_id);
   ALTER TABLE delivery ADD CONSTRAINT delivery_sender_binding FOREIGN KEY(contact_id,mailbox_id) REFERENCES enrollment(contact_id,mailbox_id);
   SELECT conname INTO old_binding FROM pg_constraint WHERE conrelid='delivery'::regclass AND confrelid='enrollment'::regclass AND cardinality(conkey)=3 AND contype='f';
   IF old_binding IS NOT NULL THEN EXECUTE format('ALTER TABLE delivery DROP CONSTRAINT %I',old_binding); END IF;
 END IF; END $binding$;
 CREATE TABLE IF NOT EXISTS test_usage(mailbox_id bigint references mailbox,reserved_at timestamptz not null,n integer not null);
 CREATE INDEX IF NOT EXISTS test_usage_at ON test_usage(reserved_at);
 CREATE TABLE IF NOT EXISTS permission (
   email text PRIMARY KEY REFERENCES contact(email), evidence text NOT NULL,
   recorded_at timestamptz NOT NULL DEFAULT now(), token uuid UNIQUE NOT NULL DEFAULT gen_random_uuid());
 ALTER TABLE inbox ADD COLUMN IF NOT EXISTS body_html text, ADD COLUMN IF NOT EXISTS attachment_names jsonb, ADD COLUMN IF NOT EXISTS participants jsonb;
 CREATE INDEX IF NOT EXISTS inbox_missing_participants ON inbox(mailbox_id,uid_validity,uid DESC) WHERE participants IS NULL;
 CREATE INDEX IF NOT EXISTS inbox_missing_html ON inbox(mailbox_id,uid_validity,uid DESC) WHERE body_html IS NULL;
 ALTER TABLE template DROP CONSTRAINT IF EXISTS template_check;
 DO $migration$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='template'::regclass AND conname='template_gap_range') THEN
 ALTER TABLE template ADD CONSTRAINT template_gap_range CHECK ((step=0 AND gap_days=0) OR (step>0 AND gap_days BETWEEN 0 AND 90));
 END IF; END $migration$;
 CREATE TABLE IF NOT EXISTS work_section (section text PRIMARY KEY,revision bigint NOT NULL,value jsonb NOT NULL,stamp bigint NOT NULL);
 CREATE SEQUENCE IF NOT EXISTS work_stamp;
 ALTER TABLE manual ADD COLUMN IF NOT EXISTS test_run uuid, ADD COLUMN IF NOT EXISTS test_step integer, ADD COLUMN IF NOT EXISTS remaining jsonb;
 CREATE UNIQUE INDEX IF NOT EXISTS test_position ON manual(test_run,test_step) WHERE test_run IS NOT NULL;
 ALTER TABLE manual ADD COLUMN IF NOT EXISTS request_id uuid;
 ALTER TABLE config ADD COLUMN IF NOT EXISTS manual_paused boolean NOT NULL DEFAULT false;
 -- Only the untouched initial configuration inherited a default hold.
 -- Never clear a pause on a configured campaign or on a subsequent restart.
 ALTER TABLE config ALTER COLUMN paused SET DEFAULT false;
 ALTER TABLE config ADD COLUMN IF NOT EXISTS auto_ready_migrated boolean;
 UPDATE config SET paused=CASE WHEN revision=0 AND version_id IS NULL AND value='{}'::jsonb
   THEN false ELSE paused END, auto_ready_migrated=true WHERE auto_ready_migrated IS NULL;
 ALTER TABLE daily ADD COLUMN IF NOT EXISTS planned_at timestamptz;
 ALTER TABLE manual ADD COLUMN IF NOT EXISTS independent boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS html text, ADD COLUMN IF NOT EXISTS company text;
 ALTER TABLE template ADD COLUMN IF NOT EXISTS html text, ADD COLUMN IF NOT EXISTS subject text;
 ALTER TABLE sequence_version ADD COLUMN IF NOT EXISTS branding jsonb;
 CREATE TABLE IF NOT EXISTS draft_copy (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,value jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 ALTER TABLE sequence_version ADD COLUMN IF NOT EXISTS footer_html text;
 CREATE TABLE IF NOT EXISTS letter_library(id bigint generated always as identity primary key,name text not null,value jsonb not null,created_at timestamptz not null default now());
 CREATE UNIQUE INDEX IF NOT EXISTS manual_request ON manual(request_id);
 CREATE TABLE IF NOT EXISTS domain_hold(domain text PRIMARY KEY, reason text NOT NULL, since timestamptz DEFAULT now());
 CREATE INDEX IF NOT EXISTS manual_claim ON manual(claimed_at);
 CREATE INDEX IF NOT EXISTS delivery_claim ON delivery(claimed_at);
 COMMIT;`)
}
export function gate(cfg,now=DateTime.now()){
 const v=cfg.value, s=v.settings, zone='Asia/Kolkata';
 if(!cfg.version_id)return 'Save the sequence';
 if(!s?.domainLimit||!s.startAt||!s.identity?.trim())return 'Complete launch settings';
 if(v.pauseAt&&now>=DateTime.fromISO(v.pauseAt,{zone}))return 'Scheduled pause';
 if(now<DateTime.fromISO(s.startAt,{zone}))return 'Scheduled start';
 return ''
}
export const health=`m.enabled and m.verified_at is not null and m.issue is null
 and m.checked_at>=now()-interval '2 minutes'
 and not exists(select from domain_hold h where h.domain=split_part(m.address,'@',2))`;
export const usage=`select mailbox_id,n from test_usage where reserved_at>$1::timestamptz-interval '24 hours' union all select mailbox_id,1 as n from delivery where greatest(accepted_at,claimed_at)>$1::timestamptz-interval '24 hours' and state in ('accepted','claimed','uncertain')
 union all select mailbox_id,1+coalesce(cardinality(string_to_array(nullif(cc,''),',')),0)+coalesce(cardinality(string_to_array(nullif(bcc,''),',')),0)
 from manual where greatest(accepted_at,claimed_at)>$1::timestamptz-interval '24 hours' and state in ('accepted','claimed','uncertain')`;
export async function review(db){
 const rows=async(sql,args)=>(await db.query(sql,args)).rows;
 const cfg=(await rows('select * from config'))[0];
 const domains=await rows(`with counts as (select mailbox_id,sum(n) n from (${usage}) u group by mailbox_id)
 select split_part(m.address,'@',2) domain, count(*) filter(where m.enabled) enabled,
 count(*) filter(where ${health}) healthy,coalesce(sum(n),0) used,h.reason
 from mailbox m left join counts on mailbox_id=m.id left join domain_hold h on h.domain=split_part(m.address,'@',2)
 group by 1,h.reason order by 1`,[new Date()]);
 const audience=(await rows(`select count(*) total,count(*) filter(where s.email is not null) suppressed,
 count(*) filter(where s.email is null and p.email is null) missing,
 count(*) filter(where s.email is null and p.email is not null and e.contact_id is null) fresh
 from contact c left join suppression s using(email) left join permission p using(email) left join enrollment e on e.contact_id=c.id`))[0];
 const queue=(await rows(`select count(*) filter(where state='pending') pending,
 count(*) filter(where state='pending' and kind='manual') manual,
 count(*) filter(where state='pending' and (not coalesce((${health}),false) or (kind='sequence' and p.email is null))) blocked,
 count(*) filter(where state='uncertain' and detail is distinct from 'Reviewed · no retry') uncertain,count(*) filter(where state='claimed') sending
 from (select mailbox_id,state,detail,'sequence' kind,c.email from delivery d join contact c on c.id=d.contact_id where state in ('pending','claimed','uncertain')
 union all select mailbox_id,state,detail,'manual',recipient from manual where state in ('pending','claimed','uncertain')) j
 join mailbox m on m.id=j.mailbox_id left join permission p on p.email=j.email`))[0];
 const results=(await rows(`with reached as (select c.email,min(d.accepted_at) first_at from delivery d join contact c on c.id=d.contact_id where d.state='accepted' group by c.email)
 select count(distinct r.email) reached,
 count(distinct r.email) filter(where i.sender is not null and coalesce(i.rating,'Neutral') not in ('Automated','Bounced','Opt-out')) replies,
 count(distinct r.email) filter(where i.rating in ('Hot','Warm','Qualified','Meeting')) positive,
 count(distinct r.email) filter(where i.rating in ('Qualified','Meeting')) qualified,
 count(distinct r.email) filter(where i.rating='Meeting') meetings,
 count(distinct r.email) filter(where s.reason='hard_bounce') bounced,
 count(distinct r.email) filter(where s.reason='opt_out') opted
 from reached r left join inbox i on i.sender=r.email and i.received_at>=r.first_at
 left join suppression s on s.email=r.email`))[0];
 return {domains,audience,queue,results,gate:gate(cfg),revision:cfg.revision}
}
export function classify(parsed){
 const subject=parsed.subject||'';
 const text=(parsed.text||'').split(/^(?:\s*>|On .{1,500}wrote:|From:\s|[-_]{3,}|Sent from my |Regards,|Best regards,)/im)[0].trim();
 const auto=parsed.headers?.get('auto-submitted');
 if(/\b(unsubscribe|remove me|do not (?:email|contact)|stop (?:emailing|contacting|sending)|opt[ -]?out)\b|^(?:please )?(?:stop|remove)[.!, ]*$/im.test(text)||/^(?:re:\s*)?(?:stop|remove|unsubscribe|opt out)$/i.test(subject.trim()))return 'Opt-out';
 if(/auto-(replied|generated|notified)/i.test(auto)||parsed.headers?.get('x-autoreply')||parsed.headers?.get('x-autorespond')||
    /auto_reply/i.test(parsed.headers?.get('precedence'))||
    /\b(automatic reply|auto[- ]?reply|out[- ]of[- ]office|ooo|away from (the )?office|on (annual )?leave)\b/i.test(subject)||
    /^(i am|i.m|we are|we.re|currently) (currently )?(out of (the )?office|away|on (annual )?leave)\b/i.test(text))return 'Automated';
 if(/\b(not interested|no thanks|no thank you|not a fit)\b/i.test(text))return 'Cold';
 if(/\b(interested|let.s (talk|meet)|schedule a call|book a meeting)\b/i.test(text))return 'Hot';
 if(/\b(more (details|information)|tell me more|send details)\b/i.test(text))return 'Warm';
 return 'Neutral'
}

// Manual mail can be used before a sequence exists. Saved lower limits still apply.
export const manualDefaults={limit:30,domainLimit:100,min:60,max:60};
import sanitize from 'sanitize-html';
export const escapeText=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export function cleanLetter(value){
 if(!value)return null;
 return sanitize(value,{
   allowedTags:['a','br','p','div','span','strong','em','i','b','u','s','strike','blockquote','h1','h2','h3','ul','ol','li','font','img','hr','pre','table','tbody','tr','td','th'],
   allowedAttributes:{'*':['align','style'],a:['href'],font:['size','color','face'],img:['src','alt','width'],table:['width','cellspacing','cellpadding']},
   allowedSchemes:['https','http','mailto','tel'],allowedSchemesByTag:{img:['https','data']},allowProtocolRelative:false,
   allowedStyles:{'*':{
     display:[/^(inline-block|block|inline)$/], 'font-family':[/^[a-zA-Z0-9 ,"'-]+$/],
     'border-radius':[/^\d+px$/], 'text-decoration':[/^(none|underline|line-through)$/], 'line-height':[/^[0-9.]+(px|em)?$/],
     padding:[/^[0-9 .epmx%]+$/],margin:[/^[0-9 .epmx%]+$/],border:[/^\d+px solid #[0-9a-f]+$/i],
     'font-style':[/^italic$/],'text-align':[/^(left|right|center|justify)$/],color:[/^#[a-f\d]{3,8}$/i,/^rgb\([0-9, ]+\)$/], 'background-color':[/^#[a-f\d]{3,8}$/i], 'font-size':[/^\d+(px|pt)$/], 'font-weight':[/^(bold|[1-9]00)$/], 'max-width':[/^\d+(%|px)$/],width:[/^\d+(%|px)$/],height:[/^auto$/]}},
   exclusiveFilter:frame=>frame.tag==='img'&&!/^(https:\/\/|data:image\/(png|jpeg|gif|webp);base64,)/i.test(frame.attribs.src||'')
 }).trim()||null
}

export const senderName=value=>(value??'').trim().replace(/^\p{L}/u,letter=>letter.toUpperCase());

// Trim only empty editor lines at the join. Never alter spacing within
// the message, logo, disclaimer or signature.
export function joinLetter(body,footer){
 const blank=/(?:<br\s*\/?>|&nbsp;|&#160;|\s|<(?:p|div)(?:\s[^>]*)?>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/(?:p|div)>)/gi;
 const parts=value=>String(value||'').split(new RegExp('('+blank.source+')','gi'));
 const left=parts(body),right=parts(footer);
 let end=left.length-1,start=0;
 while(end>=0&&!left[end])end-=2;
 while(start<right.length&&!right[start])start+=2;
 const a=left.slice(0,end+1).join('').replace(/(?:<br\s*\/?>)+(<\/(?:p|div)>)$/i,'$1');
 const b=right.slice(start).join('').replace(/^(<(?:p|div)(?:\s[^>]*)?>)(?:<br\s*\/?>)+/i,'$1');
 if(!a||!b)return a||b;
 return a+'<div style="margin:12px 0 0">'+b+'</div>';
}

export const normalizeFields=html=>(html||'').replace(/\{\{?\s*(First Name|Last Name|Full Name|Email|LinkedIn URL)\s*\}\}?/gi,(_,s)=>'{'+({'first name':'F1','last name':'F2','full name':'Full name',email:'Email ID','linkedin url':'Linkdln Link'}[s.toLowerCase()])+'}').replace(/\{\{([^{}]+)\}\}/g,'{$1}');

// A delivery retains the version that was actually submitted. The enrollment
// retains the initial assignment, even when the next template is republished.
export function nextDue(now,v,gap){
 const zone='Asia/Kolkata';
 if(gap===0)return now.toISO();
 let d=now.setZone(zone).startOf('day');
 const holidays=new Set(v.holidays);
 while(gap>0){
   d=d.plus({days:1});
   if(v.days.includes(d.weekday-1)&&!holidays.has(d.toISODate()))gap--
 }
 return d.toISO()
}

export async function refreshPending(db,versions,calendar,testing){
 const active=await db.query(`select distinct coalesce(v.branding->>'key','A') letter from delivery d join sequence_version v on v.id=d.version_id
   where d.state in ('pending','claimed')`);
 for(const {letter} of active.rows)if(!Object.hasOwn(versions,letter)){
   throw Object.assign(Error('Version '+letter+' still has contacts. Keep that version and disable it for new contacts.'),{public:true})
 }
 const removed=await db.query(`update delivery set state='cancelled',detail='Step removed at publication'
   where state='pending' and step>$1`,[calendar.gaps.length]);
 const pending=await db.query(`select d.message_id,d.step,'Asia/Kolkata'::text zone,t.gap_days,t.version_id,prev.accepted_at from delivery d
   join contact c on c.id=d.contact_id join sequence_version v on v.id=d.version_id
   join template t on t.step=d.step and t.version_id=($1::jsonb->>coalesce(v.branding->>'key','A'))::bigint
   left join delivery prev on prev.contact_id=d.contact_id and prev.step=d.step-1 and prev.state='accepted'
   where d.state='pending'`,[JSON.stringify(versions)]);
 const cache=new Map();
 for(let start=0;start<pending.rows.length;start+=1000){
   const updates=pending.rows.slice(start,start+1000).map(({message_id,version_id,accepted_at,zone,gap_days,step})=>{
     let due=null;
     if(step){
       if(!accepted_at)throw Error('Previous acceptance unavailable');
       const at=DateTime.fromJSDate(accepted_at);
       if(testing)due=at.plus({minutes:gap_days}).toISO();
       else if(!gap_days)due=at.toISO();
       else{
         const key=zone+at.setZone(zone).toISODate()+':'+gap_days;
         if(!cache.has(key))cache.set(key,nextDue(at,calendar,gap_days));
         due=cache.get(key)
       }
     }
     return {message_id,version_id,due}
   });
   await db.query(`update delivery d set version_id=x.version_id,due_at=coalesce(x.due,d.due_at)
     from jsonb_to_recordset($1::jsonb) x(message_id text,version_id bigint,due timestamptz)
     where d.message_id=x.message_id and d.state='pending'`,[JSON.stringify(updates)])
 }
 return {updated:pending.rowCount,removed:removed.rowCount}
}

const stamp=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Kolkata',weekday:'long',year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true});
export function standaloneSubject(raw,step,earlier){
 const subject=raw.replace(/^(?:\s*re\s*:\s*)+/i,'').trim()||raw;
 if(!step||!earlier.some(x=>x.subject.trim().toLowerCase()===subject.toLowerCase()))return subject;
 return (step===1?'Following up on ':step===2?'A quick question about ':('Follow-up '+step+' · '))+subject
}
export function thread(parts,from,to){
 const [current,...previous]=parts;
 let html=current.html,text=current.text;
 for(const item of previous){
   const sent=stamp.format(new Date(item.accepted_at));
   const fields=[['From',from],['Sent',sent],['To',to],['Subject',item.subject]];
   text+='\n\n----------------\n'+fields.map(([k,v])=>k+': '+v).join('\n')+'\n\n'+item.text;
   html+='<div style="border-top:1px solid #999;margin:18px 0 10px 0;"></div><p style="margin:0 0 10px 0;">'+fields.map(([k,v])=>'<b>'+k+':</b> '+escapeText(v)).join('<br>')+'</p>'+item.html
 }
 return {subject:current.subject,text,html}
}

export async function sequenceMessage(db,id){
 const {rows}=await db.query(`select d.step,d.state,d.sent_subject,d.accepted_at,d.message_id,m.address,m.display_name,c.email,coalesce(d.sent_fields,case when d.state='pending' then c.fields||jsonb_build_object('Sender Name',e.merge_snapshot->>'Sender Name') else e.merge_snapshot end) merge_snapshot,t.subject custom,
   v.subject,v.branding,t.body,t.html,v.signature,v.footer_html
   from delivery selected join delivery d on d.contact_id=selected.contact_id and d.mailbox_id=selected.mailbox_id
   join mailbox m on m.id=d.mailbox_id join contact c on c.id=d.contact_id join enrollment e on e.contact_id=d.contact_id
   join sequence_version v on v.id=d.version_id join template t on t.version_id=v.id and t.step=d.step
   where selected.message_id=$1 and (d.message_id=selected.message_id or (d.step<selected.step and d.state='accepted'))
   order by d.step desc`,[id]);
 if(!rows.length)return null;
 const parts=rows.map(d=>{
   const values={...d.merge_snapshot,'Sender Name':senderName(d.branding?.sender||d.merge_snapshot['Sender Name'])};
   const fill=(s,escape=false)=>s.replace(/\{([^{}]+)\}/g,(_,k)=>{
     const value=Object.hasOwn(values,k.trim())?values[k.trim()]??'':'';
     return escape?escapeText(value):value
   });
   const format=(html,text)=>html?cleanLetter(fill(html,true)):escapeText(fill(text)).replace(/\n/g,'<br>');
   const brand=d.step?{}:d.branding||{};
   const logo=brand.logo?'<img width="160" alt="Logo" src="'+escapeText(brand.logo)+'">':'';
   const disclaimer=brand.disclaimer?'<p style="font-size:11px">'+escapeText(brand.disclaimer).replace(/\n/g,'<br>')+'</p>':'';
   return {message_id:d.message_id,accepted_at:d.accepted_at,
     subject:d.sent_subject??((d.state!=='pending'&&!d.custom&&d.step?'Re: ':'')+fill(d.custom||d.subject).replace(/[\r\n]/g,' ')),
     html:joinLetter(format(d.html,d.body),format(d.footer_html,d.signature))+logo+disclaimer,
     text:fill(d.body).trimEnd()+'\n\n'+fill(d.signature).trimStart()+(brand.disclaimer?'\n\n'+brand.disclaimer:'')}
 });
 const first=rows[0];
 if(first.state==='pending')parts[0].subject=standaloneSubject(parts[0].subject,first.step,parts.slice(1));
 return thread(parts,senderName(first.merge_snapshot['Sender Name']||first.display_name)+' <'+first.address+'>',first.email)
}
