import {senderName,classify} from './safeguards.mjs';
import {ImapFlow} from 'imapflow';
import nodemailer from 'nodemailer';
import {simpleParser} from 'mailparser';
import {open,email,suppress,transaction} from './api.mjs';
const auth=b=>({user:b.address,pass:open(b)});
const client=b=>{
 const imap=new ImapFlow({host:'imap.hostinger.com',port:993,secure:true,auth:auth(b),logger:false,socketTimeout:45000,connectionTimeout:15000,disableAutoIdle:true});
 imap.on('error',()=>{});return imap
};
const smtp=b=>nodemailer.createTransport({host:'smtp.hostinger.com',port:465,secure:true,auth:auth(b),connectionTimeout:15000,socketTimeout:45000,disableFileAccess:true,disableUrlAccess:true});
export async function verify(b){
 await smtp(b).verify();
 const imap=client(b);
 try{await imap.connect();await imap.mailboxOpen('INBOX',{readOnly:true})}finally{imap.close()}
}
export function envelope(box,{bcc,...mail}){
 const to=[mail.to,...(mail.cc||'').split(','),...(bcc||'').split(',')].filter(Boolean);
 return {...mail,from:{address:box.address,name:senderName(box.display_name)},envelope:{from:box.address,to}};
}
export async function send(box,mail){
 if(process.env.DELIVERY!=='on')throw Error('Delivery disabled');
 const response=await smtp(box).sendMail(envelope(box,mail));
 if(response.rejected?.length)throw Error('Partial rejection')
}
const parseOptions={skipTextToHtml:true,maxInlinedImagesSize:1200000};
function htmlBody(parsed){
 const html=typeof parsed.html==='string'?parsed.html.replaceAll('\0',''):'';
 // Leave room for the text part and JSON escaping under the dashboard response limit.
 return Buffer.byteLength(JSON.stringify(html))<=2000000?html:''
}

// Keep only public addressing headers. Never read Bcc into a reply.
function participants(parsed){
 const addresses=value=>[...new Set([value].flat().flatMap(v=>v?.value||[v])
   .flatMap(v=>v?.group||[v]).map(v=>v?.address?.trim().toLowerCase()).filter(email))];
 return {to:addresses(parsed.to),cc:addresses(parsed.cc),replyTo:addresses(parsed.replyTo)}
}
// Only recover display data. Never re-run classification, suppression or cursor updates.
export async function recoverHtml(db,box,validity,imap){
 const ids=(await db.query(`select uid from inbox where mailbox_id=$1 and folder='INBOX'
   and uid_validity=$2 and body_html is null order by uid desc limit 5`,[box.id,validity])).rows;
 if(!ids.length)return;
 const pending=new Map(ids.map(({uid})=>[String(uid),'']));
 const maxLength=6000000;
 for await(const msg of imap.fetch([...pending.keys()].join(','),{uid:true,size:true,source:{start:0,maxLength}},{uid:true})){
   if(!pending.has(String(msg.uid))||!msg.source||msg.size>maxLength)continue;
   const parsed=await simpleParser(msg.source,parseOptions);
   pending.set(String(msg.uid),htmlBody(parsed))
   await db.query(`update inbox set participants=$4 where mailbox_id=$1 and folder='INBOX'
     and uid_validity=$2 and uid=$3 and participants is null`,[box.id,validity,msg.uid,participants(parsed)])
 }
 for(const [uid,html] of pending){
   await db.query(`update inbox set body_html=$4 where mailbox_id=$1 and folder='INBOX'
     and uid_validity=$2 and uid=$3 and body_html is null`,[box.id,validity,uid,html])
 }
}
// Backfill older mail in small read-only batches without fetching bodies again.
export async function recoverRecipients(db,box,validity,imap){
 const ids=(await db.query(`select uid from inbox where mailbox_id=$1 and folder='INBOX'
   and uid_validity=$2 and participants is null order by uid desc limit 25`,[box.id,validity])).rows;
 if(!ids.length)return;
 const pending=new Map(ids.map(({uid})=>[String(uid),{}]));
 for await(const msg of imap.fetch([...pending.keys()].join(','),{uid:true,envelope:true},{uid:true})){
   if(msg.envelope&&pending.has(String(msg.uid)))pending.set(String(msg.uid),participants(msg.envelope))
 }
 for(const [uid,headers] of pending)await db.query(`update inbox set participants=$4 where mailbox_id=$1 and folder='INBOX'
   and uid_validity=$2 and uid=$3 and participants is null`,[box.id,validity,uid,headers])
}
function attachmentNames(parsed){
 return JSON.stringify((parsed.attachments||[]).filter(f=>!f.related).map(f=>({name:(f.filename||'Attachment').slice(0,180),size:f.size})).slice(0,50))
}
export function isDeliveryReport(parsed){
 const sender=parsed.from?.value?.[0]?.address||'';
 const type=parsed.headers?.get('content-type');
 return /^(mailer-daemon|postmaster|microsoftexchange[0-9a-f]*)@/i.test(sender)||
   (type?.value==='multipart/report'&&type.params?.['report-type']==='delivery-status')||
   /^(undeliverable|undelivered|delivery status notification|delivery has failed|delivery failure|mail delivery failed|failure notice)\b/i.test(parsed.subject||'')
}
export async function receive(db,box,validity,uid,parsed){
 const sender=parsed.from?.value?.[0]?.address?.trim().toLowerCase()||'';
 const text=(parsed.text||'').slice(0,200000);
 const bounce=isDeliveryReport(parsed);
 const failed=bounce?text.match(/(?:Final-Recipient: rfc822;\s*|Original-Recipient: rfc822;\s*|^\s*<?)([^\s<>]+@[^\s<>]+)>?\s*(?:\n|:)/im)?.[1]?.toLowerCase():null;
 const refs=[parsed.inReplyTo,...[parsed.references].flat().reverse()].filter(x=>typeof x==='string').slice(0,50);
 if(bounce)refs.push(...(text.match(/<[^<>\s]+@[^<>\s]+>/g)||[]).slice(0,50));
 const match=refs.length&&(await db.query(`select c.email from delivery d join contact c on c.id=d.contact_id
   where d.mailbox_id=$1 and d.state='accepted' and d.message_id=any($2::text[])
   order by array_position($2::text[],d.message_id) limit 1`,[box.id,refs])).rows[0];
 const address=failed||match?.email||sender;
 const rating=bounce?'Bounced':classify(parsed);
 await transaction(db,async()=>{
   const r=await db.query(`insert into inbox(mailbox_id,folder,uid_validity,uid,contact_id,received_at,message_id,in_reply_to,subject,body_text,sender,recipients,rating,body_html,attachment_names,participants)
    values($1,'INBOX',$2,$3,(select id from contact where email=$4),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) on conflict do nothing returning uid`,
    [box.id,validity,uid,address,parsed.date||new Date(),parsed.messageId,parsed.inReplyTo,parsed.subject||'(no subject)',text,sender,parsed.to?.text,rating,htmlBody(parsed),attachmentNames(parsed),participants(parsed)]);
   if(r.rowCount){
    if(rating!=='Automated'&&email(address)&&(!bounce||failed||match))await suppress(db,address,bounce?'hard_bounce':rating==='Opt-out'?'opt_out':'reply');
    if(bounce)await db.query('insert into event(info) values($1)',['Delivery notice · '+box.address]);
   }
   await db.query('update mailbox set last_uid=$1,validity=$2 where id=$3',[uid,validity,box.id])
 })
}
export async function read(db,box,testing){
 const imap=client(box);
 try{
   await imap.connect();
   const folder=await imap.mailboxOpen('INBOX',{readOnly:true});
   const validity=String(folder.uidValidity);
   const last=String(box.validity)===validity?Number(box.last_uid):0;
   const end=folder.uidNext-1;
   let count=0;
   if(end>last&&folder.exists){
     for await(const msg of imap.fetch((last+1)+':'+end,{uid:true,source:true},{uid:true})){
       if(msg.uid<=last)continue;
       const parsed=await simpleParser(msg.source,parseOptions);
       if(await testing?.incoming(box,validity,msg.uid,parsed)){
         await db.query('update mailbox set last_uid=$1,validity=$2 where id=$3',[msg.uid,validity,box.id])
       }else await receive(db,box,validity,msg.uid,parsed);
       if(++count>=50)break
     }
   }
   if(count>=50){await db.query("update mailbox set issue='Catching up' where id=$1",[box.id]);return false}
   try{await recoverHtml(db,box,validity,imap)}catch{console.warn('HTML recovery deferred',box.id)}
   try{await recoverRecipients(db,box,validity,imap)}catch{console.warn('Recipient recovery deferred',box.id)}
   await db.query('update mailbox set checked_at=now(),issue=null,validity=$1,last_uid=$2 where id=$3',[validity,end,box.id]);return true
 }finally{imap.close()}
}

// Read one attachment from its original mailbox without storing customer files in Postgres.
export async function attachment(db,p,shared){
 const box=(await db.query(`select m.* from mailbox m join inbox i on m.id=i.mailbox_id
  where m.enabled and m.id=$1 and i.folder='INBOX' and i.uid_validity=$2 and i.uid=$3`,[p.box,p.validity,p.uid])).rows[0];
 if(!box||!Number.isInteger(p.index)||p.index<0||p.index>=50)throw Error('Attachment unavailable');
 const source=shared?(await shared.query('select * from mailbox where enabled and id=$1 and address=$2',[box.id,box.address])).rows[0]:box;
 const imap=client(source);
 try{
   await imap.connect();
   const folder=await imap.mailboxOpen('INBOX',{readOnly:true});
   if(String(folder.uidValidity)!==String(p.validity))throw Error('Mailbox changed');
   const msg=await imap.fetchOne(String(p.uid),{uid:true,size:true,source:{start:0,maxLength:6000000}},{uid:true});
   if(!msg?.source||msg.size>6000000||String(msg.uid)!==String(p.uid))throw Error('Use webmail');
   const parsed=await simpleParser(msg.source,parseOptions);
   const file=parsed.attachments.filter(f=>!f.related)[p.index];
   if(!file||file.size>3000000||!/[.](pdf|jpe?g|png|xlsx|csv|docx|txt)$/i.test(file.filename))throw Error('Use webmail');
   return {data:file.content.toString('base64')}
 }finally{imap.close()}
}
