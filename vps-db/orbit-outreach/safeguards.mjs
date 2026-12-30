import {DateTime} from 'luxon';

// Additive upgrade for the existing single campaign. No contact is opted in by migration.
export async function upgrade(db){
 await db.query(`BEGIN;
 SET LOCAL lock_timeout='5s';
 SET LOCAL search_path=orbit_outreach,pg_catalog;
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
 if((auto&&auto!=='no')||/^(out of office|automatic reply|auto.?reply|away from)/i.test(subject)||/\b(?:i am|i.m|currently) (?:currently )?out of (?:the )?office\b/i.test(text))return 'Automated';
 if(/\b(unsubscribe|remove me|do not (?:email|contact)|stop (?:emailing|contacting|sending)|opt[ -]?out)\b|^(?:please )?stop[.!, ]*$/im.test(text)||/^(?:re:\s*)?(?:stop|unsubscribe|opt out)$/i.test(subject.trim()))return 'Opt-out';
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
