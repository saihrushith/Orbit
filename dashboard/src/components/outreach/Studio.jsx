import {joinLetter} from './planner';
import React,{useEffect,useRef,useState} from 'react';
import {CalendarClock,ChevronDown,Eye,FileText,Paperclip,Send,Trash2,Bookmark,CheckCircle2,PenLine,ArrowRight,Clock3} from 'lucide-react';
import RichEmailEditor from '../RichEmailEditor';
import {plainTextToHtml} from '../../lib/emailEditorHtml';
import {outreachHtmlToText} from '../../lib/outreachEmail';
import {attachmentProblem,readAttachment,cleanFileName} from '../../lib/attachments';
import {request} from './Panels';
import {emailDocument} from './emailDocument';
import {replyRecipients} from './replyRecipients';
import {render} from './planner';

export const textOf=html=>outreachHtmlToText(html.replace(/<a\b[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi,'$2 ($1)'));
export const htmlOf=text=>text?plainTextToHtml(text):'';
export function LetterPreview({html,subject}){
 const [mobile,small]=useState(false);
 return <div className="studio-preview"><div className="ol-line"><strong>{subject||'No subject'}</strong><button onClick={()=>small(!mobile)}>{mobile?'Desktop':'Mobile'} preview</button></div>
 <iframe style={{maxWidth:mobile?390:'100%'}} sandbox="" title="Email preview" referrerPolicy="no-referrer" srcDoc={emailDocument(html||'<p>Start writing to preview your message.</p>',true).source}/></div>
}
export function Library({value,apply,execute}){
 const [items,list]=useState(null);
 const [name,rename]=useState('');
 const load=async()=>list(await request('library'));
 return <div className="studio-library">
 <button onClick={()=>items?list(null):execute(async()=>{await load();return ''})}><Bookmark/>Templates <ChevronDown/></button>
 {items&&<div className="studio-library-panel">
 <div className="ol-line"><strong>Shared templates</strong><button onClick={()=>list(null)}>Close</button></div>
 <p>Save the subject and formatted body for the team. Recipients and attachments stay out of templates.</p>
 <div className="ol-line"><input aria-label="Template name" placeholder="Template name" value={name} onChange={e=>rename(e.target.value)}/><button disabled={!name.trim()||!value.subject?.trim()||!value.body?.trim()} onClick={()=>execute(async()=>{await request('saveLetter',{name,body:value.body,html:value.html,subject:value.subject});rename('');await load();return 'Template saved'})}>Save template</button></div>
 {items.map(item=><div key={item.id} className="ol-line"><button className="ol-link" onClick={()=>execute(async()=>{
 if(value.body&&!window.confirm('Replace the current message with this template?'))return '';
 apply((await request('letter',{id:item.id})).value);list(null);return 'Template applied'
 })}><FileText/>{item.name}</button><button aria-label={'Delete '+item.name} onClick={()=>{if(window.confirm('Delete this shared template?'))execute(async()=>{await request('deleteLetter',{id:item.id});await load();return 'Template deleted'})}}><Trash2/></button></div>)}
 </div>}</div>
}
const emailAddress=v=>(v?.match(/<([^>]+)>/)?.[1]||v||'').trim().toLowerCase();
const enabledBox=info=>info.boxes.filter(b=>b.enabled);
export function Studio({parent,info,execute,initial,go,headers,replyControl,draft,remember}){
 const senders=enabledBox(info);
 const [form,set]=useState(()=>draft?.form||({...initial,box:parent?.mailbox_id||initial?.box||(senders.length===1?senders[0].id:''),html:initial?.html||htmlOf(initial?.body)}));
 const [copies,more]=useState(!!draft?.copies),[later,schedule]=useState(!!draft?.later),[preview,show]=useState(false),[problem,fail]=useState(''),[sending,lock]=useState(false);
 const [receipt,track]=useState(null);
 const intent=useRef(draft?.intent||null),file=useRef(null);
 const box=senders.find(b=>String(b.id)===String(form.box));
 const domain=info.review?.domains?.find(d=>d.domain===box?.address.split('@')[1]);
 const config=info.config.value,limits=config.settings||info.manualDefaults||{};
 const group=parent?replyRecipients(parent,headers):null;
 const [mode,setMode]=useState('');
 const added=useRef([]);
 const to=group?.to||emailAddress(form.to),subject=parent?'Re: '+(parent.subject||'').replace(/^re:\s*/i,''):form.subject;
 const patch=v=>set(old=>({...old,...v}));
 React.useImperativeHandle(replyControl,()=>({start(all){
   const current=(form.cc||'').split(/[,;]/).map(s=>s.trim().toLowerCase()).filter(Boolean);
   const extra=group.cc.filter(s=>!current.includes(s));
   if(all){
     added.current=[...new Set([...added.current,...extra])];
     patch({cc:[...current,...extra].join(', ')});
     setMode(!group.known?'The original recipient list is unavailable. Check To and Cc before sending.':group.cc.length?'Reply all · Review To and Cc before sending.':'Only the sender is on this conversation.')
   }else{
     patch({cc:current.filter(s=>!added.current.includes(s)).join(', ')});
     added.current=[];setMode('')
   }
   show(false);
   requestAnimationFrame(()=>{
     const container=document.getElementById('studio-reply');
     container?.scrollIntoView({block:'start'});
     container?.querySelector('[contenteditable=true]')?.focus({preventScroll:true})
   })
 }}));
 const unsent=!!(form.body?.trim()||form.files?.length||form.subject||form.to||form.cc||form.bcc||form.loadingFiles||sending);
 useEffect(()=>{
   remember?.(unsent?{form,copies,later,intent:intent.current,sending}:null)
 },[remember,form,copies,later,unsent,sending]);
 const extras=[form.cc,form.bcc].flatMap(v=>(v||'').split(/[,;]/).map(x=>x.trim().toLowerCase()).filter(Boolean));
 const recipients=[to?.toLowerCase(),...extras];
 const reason=parent&&!headers?'Loading recipients…':!info.mailStudio?'Refresh after the mail service updates.':!info.live?'Delivery or inbox sync is off.':info.config.manual_paused?'Manual mail is on hold. Resume it under Mail operations.':!senders.length?'Enable a verified account under Mailboxes.':!box?'Choose a sender.':box.issue||(!box.checked_at?'Waiting for initial inbox sync.':domain?.reason?'Domain on hold · '+domain.reason:!to||!/^\S+@\S+\.\S+$/.test(to)?'Enter a recipient email.':extras.some(x=>!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))?'Check the Cc and Bcc addresses.':new Set(recipients).size!==recipients.length?'Remove repeated recipients from To, Cc or Bcc.':!subject?.trim()?'Add a subject.':!form.body?.trim()?'Write a message.':later&&!form.when?'Choose a date and time.':form.loadingFiles?'Reading attachments…':'');
 const field=(key,label,type='text',placeholder='')=><label className="studio-line"><span>{label}</span><input type={type} placeholder={placeholder} value={form[key]||''} onChange={e=>patch({[key]:e.target.value})}/></label>;
 async function addFiles(e){
   const files=Array.from(e.target.files);e.target.value='';
   const all=[...(form.files||[]),...files];
   const error=attachmentProblem(all)|| (all.reduce((sum,f)=>sum+f.size,0)>3000000?'Use files under 3 MB combined.':files.some(f=>!f.size||!/[.](pdf|png|jpe?g|txt|csv|xlsx|docx)$/i.test(f.name))?'Use PDF, PNG, JPG, TXT, CSV, XLSX or DOCX.':'');
   if(error){fail(error);return}
   patch({loadingFiles:true});fail('');
   try{const added=await Promise.all(files.map(readAttachment));patch({files:[...(form.files||[]),...added.map(f=>({...f,name:cleanFileName(f.name)}))]})}
   catch{fail('Could not read this attachment.')}finally{patch({loadingFiles:false})}
 }
 function send(){
   if(reason||sending)return;
   if(later&&!(Date.parse(form.when+':00+05:30')>Date.now())){fail('Choose a future date and time in India.');return}
   execute(async()=>{
    fail('');lock(true);
    try{
     const payload={...form,to,subject,independent:true,when:later?form.when:'',...(parent?{uid:parent.uid,validity:parent.uid_validity}:{})};
     const signature=JSON.stringify(payload);
     if(new Blob([signature]).size>4350000)throw Error('Reduce the combined message and attachment size.');
     if(intent.current?.signature!==signature)intent.current={signature,id:crypto.randomUUID()};
     const job=await request('manual',{...payload,requestId:intent.current.id});
     intent.current=null;track({id:job.id,to,when:payload.when,state:'pending'});set({box:form.box,html:''});added.current=[];setMode('');show(false);more(false);schedule(false);
     return later?'Scheduled for '+payload.when.replace('T',' ')+' IST':'Queued for the next available mailbox slot'
    }catch(e){fail(e.message);return ''}finally{lock(false)}
   })
 }
 useEffect(()=>{
   if(receipt?.state!=='pending'&&receipt?.state!=='claimed')return;
   let active=true;
   const timer=setInterval(()=>request('manualState',{id:receipt.id}).then(r=>{if(active&&r&&r.state!==receipt.state)track({...receipt,...r})}).catch(()=>{}),7000);
   return ()=>{active=false;clearInterval(timer)}
 },[receipt]);
 useEffect(()=>{
   if(!parent||!unsent)return;
   const warn=e=>{e.preventDefault();e.returnValue=true};
   window.addEventListener('beforeunload',warn);
   return ()=>window.removeEventListener('beforeunload',warn)
 },[parent,unsent]);
 const footer=config.footerHtml||htmlOf(config.signature||'');
 return <article className="studio-card" data-unsent={unsent}>
 <div className="studio-head"><div><PenLine/><strong>{parent?'Reply from '+parent.address:'Compose'}</strong></div>
 <div>{!parent&&<Library value={form} execute={execute} apply={v=>patch({...v,html:v.html||htmlOf(v.body)})}/>}<button onClick={()=>show(!preview)}><Eye/>{preview?'Edit message':'Preview'}</button></div></div>
 {receipt&&<div className="studio-receipt" role="status"><CheckCircle2/>{receipt.to} · {({pending:receipt.when?'Scheduled':'Waiting for sender',claimed:'Submitting',accepted:'Accepted by mail server',uncertain:'Check Mail operations before retrying',failed:'Failed',cancelled:'Cancelled'})[receipt.state]}{go&&<button onClick={()=>go(receipt.state==='accepted'?13:6)}>View <ArrowRight/></button>}</div>}
 <fieldset disabled={sending}>
 {mode&&<p role="status" className="oc-edited">{mode}</p>}
 {parent?<div className="studio-line"><span>To</span>{to}</div>:<>
 <div className="studio-pair"><label className="studio-line"><span>From</span><select aria-label="Mailbox" value={form.box} onChange={e=>patch({box:e.target.value})}><option value="">Choose a sender</option>{senders.map(b=><option key={b.id} value={b.id}>{b.display_name} · {b.address}</option>)}</select></label>
 {box&&<small className={box.issue?'studio-warning':''}>{box.issue||'Connected'}</small>}</div>
 <div className="studio-pair">{field('to','To','email','Recipient email address')}<button onClick={()=>more(!copies)}>Cc / Bcc</button></div>
 </>}
 {(parent||copies||form.cc||form.bcc)&&<>{field('cc','Cc','text','Separate addresses with commas')}{field('bcc','Bcc')}</>}
 {!parent&&<>{field('subject','Subject','text','What’s this about?')}{field('company','Company','text','Optional · for your records')}</>}
 {preview?<LetterPreview html={form.html} subject={subject}/>:<RichEmailEditor html={form.html||''} label="Message" onChange={html=>patch({html,body:textOf(html)})}/>}
 <div className="studio-extras">
 <input ref={file} type="file" hidden multiple aria-label="Attachments" onChange={addFiles} accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.xlsx,.docx"/>
 <button disabled={form.loadingFiles} onClick={()=>file.current.click()}><Paperclip/>Attach</button>
 <button onClick={()=>{const html=joinLetter(form.html,render(footer||htmlOf('Regards,\n{Sender Name}'),{'Sender Name':(box?.display_name||'').replaceAll('&','&amp;').replaceAll('<','&lt;')}));patch({html,body:textOf(html)})}} disabled={!box}>Insert signature</button>
 <small>5 files · 3 MB total</small>
 {form.files?.map((f,i)=><button key={i} onClick={()=>patch({files:form.files.filter((_,j)=>i!==j)})}>{f.name} ×</button>)}
 </div>
 {later&&field('when','Send at · IST','datetime-local')}
 {problem&&<p role="alert">{problem}</p>}
 <div className="studio-actions"><button className="ol-primary" disabled={!!reason||sending} onClick={send}><Send/>{sending?'Submitting…':later?'Schedule send':'Send now'}</button>
 <button aria-pressed={later} onClick={()=>schedule(!later)}><CalendarClock/>{later?'Cancel schedule':'Schedule'}</button>
 <small>{reason||'Independent of campaign hours · mailbox limits apply'}</small>
 <button aria-label="Discard message" onClick={()=>{if(window.confirm('Discard this message?')){set({box:form.box,html:''});added.current=[];setMode('');show(false);fail('');schedule(false)}}}><Trash2/></button></div>
 </fieldset>
 {box&&<div className="studio-budget"><Clock3/> {limits.limit} per mailbox today · {domain?.used||0} / {limits.domainLimit} domain recipients in 24h · {limits.min}s minimum spacing</div>}
 </article>
}
