import {sandbox} from './environment';
import ContactExport from './ContactExport';
import {Report} from './Reports';
import Launch from './Launch';
import ControlRoom from './ControlRoom';
import {Studio as Composer, LetterPreview,htmlOf} from './Studio';
export {Composer};
import {validMapping} from './mailboxImport.js';
import {AddContact,Worker as WorkerStatus,Body,Dates,DownloadRows,EditFields,SheetActions,Latest} from './Tools';
import {Reply,ReplyAll,Forward,ArrowUpRight,ChevronRight,Check,Mailbox,Users,FileText,CalendarClock,Clock3,Send,Activity} from 'lucide-react';
import React,{useEffect,useState,useRef} from 'react';
import {getAccessToken} from '../../lib/dbClient';
const sharedOps=new Set(['keep','work','draftCopy','saveDraftCopy','library','letter','saveLetter','deleteLetter','versions','version','sharedSetup','sharedSector']);
export async function request(operation,args={}){
 const test=sandbox&&!sharedOps.has(operation);
 const op=({sharedSetup:'status',sharedSector:'sector',oldWork:'work'})[operation]||operation;
 const response=await fetch('/api/db',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await getAccessToken()},body:JSON.stringify({outreach:test?{op:'testing',workspace:'test',payload:{...args,op}}:{...args,op,workspace:'live'}})});
 const result=await response.json().catch(()=>{throw Error(response.status===413?'Message too large. Reduce embedded images and retry.':'The service did not respond correctly. Keep this page open and retry.')});
 if(!response.ok)throw Error(result.error?.message||result.error||'Request failed');
 if(test&&result.workspace!=="test")throw Error("Testing workspace unavailable");
 return result.data
}
const fmt=value=>value?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
export function Sector({info,sector,setSector,execute}){
 const [name,setName]=useState('');
 return <section><label>Sector<select value={sector} onChange={e=>setSector(e.target.value)}><option value="">All sectors</option>{info.sectors.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>New sector<input value={name} onChange={e=>setName(e.target.value)}/></label>
 <button className="ol-primary" disabled={!name.trim()} onClick={()=>execute(async()=>{const s=await request('sector',{name});setSector(s.id);setName('');return 'Sector created'})}>Add sector</button></section>
}
export function Mailboxes({info,execute,initial}){
 const [search,find]=useState(initial?.search||''),[status,filterBy]=useState(initial?.status||'');
 const visible=info.boxes.filter(b=>b.address.toLowerCase().includes(search.toLowerCase().trim())&&(!status||(status==='issue'?b.issue:b.enabled===(status==='enabled'))));
 const [fields,setFields]=useState({address:'',name:'',password:''}),[headers,setHeaders]=useState([]),[map,setMap]=useState({}),[ids,setIds]=useState([]),[progress,setProgress]=useState('');
 const w=useRef();
 useEffect(()=>()=>w.current?.terminate(),[]);
 const [issues,setIssues]=useState([]);
 const [busy,setBusy]=useState(false);
 function connect(accounts,skipped=[]){
   execute(async()=>{
    setBusy(true);
    const failed=[...skipped];
    let verified=0;
    for(const [index,record] of accounts.entries()){
     setProgress('Testing '+(index+1)+' / '+accounts.length);
     const address=record.address.trim().toLowerCase();
     const name=record.name.trim()||info.boxes.find(b=>b.address===address)?.display_name||address.split('@')[0];
     try{
       await request('box',{address,name,password:record.password});
       verified++;
     }catch(error){
       const reason=['Domain not configured','SMTP or IMAP verification failed','Check mailbox details'].includes(error.message)?error.message:'Connection failed. Check your session and retry.';
       failed.push((record.line?'Row '+record.line:'Mailbox')+' · '+reason);
     }finally{record.password=''}
    }
    setFields({address:'',name:'',password:''});setHeaders([]);setProgress('');setBusy(false);setIssues(failed);
    return verified+' verified. '+(failed.length?failed.length+' need attention. ':'')+'New accounts start disabled.'
   })
 }
 function upload(file){
   if(!file)return;
   w.current?.terminate();setHeaders([]);setIssues([]);setProgress('Reading file…');setBusy(true);
   const worker=new Worker(new URL('./import.worker.js',import.meta.url),{type:'module'});
   w.current=worker;
   function fail(message){worker.terminate();setProgress(message);setHeaders([]);setBusy(false)}
   worker.onerror=()=>fail('Could not read the file. Save as XLSX, CSV or TSV and retry.');
   worker.onmessage=({data})=>{
    if(data.error){fail(data.error);return}
    if(data.accounts){worker.terminate();setHeaders([]);setBusy(false);connect(data.accounts,data.issues);return}
    setHeaders(data.headers);setMap(data.mapping);setProgress('');setBusy(false)
   };
   worker.postMessage({file,mailboxes:true});
 }
 return <>{sandbox?<article>These senders are shared with Live. Enable and disable controls here affect test use only. Manage credentials in Live.</article>:<article><details open={!info.boxes.length||undefined}><summary>Connect Hostinger accounts</summary><p>Verify SMTP and IMAP without sending a message. Use Email and Password in the first worksheet. Name is optional. If blank, Orbit keeps the existing sender name or uses the part before @. Delete the plaintext file after setup.</p>
 <section>{Object.keys(fields).map(key=><label key={key}>{key}{key==='name'?' (optional)':''}<input disabled={busy} type={key==='password'?'password':'text'} autoComplete="off" value={fields[key]} onChange={e=>setFields({...fields,[key]:e.target.value})}/></label>)}</section>
 <button className="ol-primary" disabled={busy||!fields.address.trim()||!fields.password.trim()} onClick={()=>connect([{...fields}])}>Verify account</button>
 <a download="orbit-mailboxes.csv" href="data:text/csv;charset=utf-8,Email%2CPassword%0D%0A">Download mailbox headers</a>
 <label>Bulk connection<input type="file" disabled={busy} accept=".csv,.xlsx,.tsv" onChange={e=>{upload(e.target.files[0]);e.target.value=''}}/></label>
 {headers.length>0&&<><section>{Object.keys(map).map(k=><label key={k}>{k==='name'?'Name (optional)':k==='address'?'Email':'Password'}<select value={map[k]} onChange={e=>setMap({...map,[k]:Number(e.target.value)})}><option value={-1}>{k==='name'?'Use default name':'Choose column'}</option>{headers.map((h,i)=><option key={h} value={i}>{h}</option>)}</select></label>)}</section>
 {!validMapping(map)&&<p>Choose separate email and password columns. Leave Name on its default if omitted.</p>}
 <button className="ol-primary" disabled={busy||!validMapping(map)} onClick={()=>{setBusy(true);w.current.postMessage({boxMap:map})}}>Verify mapped accounts</button></>}<p role="status">{progress}</p>
 {issues.length>0&&<details open><summary>Check {issues.length} rows</summary>{issues.map((issue,i)=><p key={i}>{issue}</p>)}</details>}</details></article>}
 <article><div className="oc-quick">{[['','All accounts'],['enabled','Enabled'],['disabled','Disabled'],['issue','Needs attention']].map(([k,label])=><button key={k} aria-pressed={status===k} onClick={()=>{filterBy(k);find('');setIds([])}}>{label} · {info.boxes.filter(b=>!k||(k==='issue'?b.issue:b.enabled===(k==='enabled'))).length}</button>)}</div><div className="oc-filters"><strong>{visible.length} of {info.boxes.length} mailboxes · {ids.length} selected</strong>
 <input type="search" aria-label="Find a mailbox" placeholder="Search by email or domain" value={search} onChange={e=>{find(e.target.value);setIds([])}}/>
 <select aria-label="Mailbox status" value={status} onChange={e=>{filterBy(e.target.value);setIds([])}}><option value="">All accounts</option><option value="issue">Needs attention</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select></div>
 <div className="olab-days"><button disabled={!visible.length} onClick={()=>setIds(ids.length?[]:visible.map(b=>b.id))}>{ids.length?'Clear selection':'Select visible'}</button>
 {[true,false].map(enabled=><button className={enabled?'ol-primary':'ol-pause'} key={String(enabled)} disabled={!ids.length} onClick={()=>execute(async()=>{if(ids.length>1&&!window.confirm((enabled?'Enable ':'Disable ')+ids.length+' selected mailboxes?'))return '';await request('enable',{ids,enabled});setIds([]);return 'Accounts updated'})}>{enabled?'Enable':'Disable'} selected</button>)}</div>
 {!visible.length&&<p>No matching mailboxes. Choose All accounts to reset the search.</p>}<table><thead><tr><th>Mailbox</th><th>Status</th><th>Last sync · IST</th></tr></thead><tbody>{visible.map(b=><tr key={b.id}><td><label><input type="checkbox" checked={ids.includes(b.id)} onChange={e=>setIds(e.target.checked?[...ids,b.id]:ids.filter(x=>x!==b.id))}/>{b.address}</label></td><td><span className={'oc-badge oc-'+(b.issue?'issue':b.enabled?'enabled':'disabled')}>{b.issue||(b.enabled?'Enabled':'Disabled')}</span></td><td>{fmt(b.checked_at)}</td></tr>)}</tbody></table></article></>
}
function Box({info,value,change,all}){
 return <label>Mailbox<select value={value||''} onChange={e=>change(e.target.value)}><option value="">{all?'All accounts':'Choose sender'}</option>{info.boxes.filter(b=>all||b.enabled).map(b=><option value={b.id} key={b.id}>{b.address}</option>)}</select></label>
}
export function SelectionTest(){
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function run(){
   setBusy(true);setError('');setResult(null);
   try{setResult(await request('previewSelection'))}
   catch(e){setError(e.message)}
   finally{setBusy(false)}
 }
 return <div className="ol-selection">
   <button className="ol-primary" disabled={busy} onClick={run}>{busy?'Checking contacts…':'Test daily selection'}</button>
   <p>Preview eligible contacts now. No mail is queued or sent.</p>
   {error&&<p role="alert">{error}</p>}
   {result&&<div role="region" aria-label="Selection preview">
     <div className="ol-line"><strong role="status">{result.total.toLocaleString()} selected · {result.senders.length} healthy mailboxes</strong><button onClick={()=>setResult(null)}>Close preview</button></div>
     <p>{fmt(result.asOf)} IST · {result.defaults?'Test default':'Saved limit'} of {result.fresh} new contacts per mailbox · {result.remaining} unused slots</p>
     {!result.senders.length?<p>Enable a verified mailbox and let inbox sync finish. Check domain holds in Launch centre.</p>:!result.total&&<p>Check consent, priority dates, company assignments and remaining slots. Existing enrollments and stopped contacts are excluded.</p>}
     {!!result.senders.length&&<details><summary>Contacts per mailbox</summary>{result.senders.map(b=><p key={b.address}>{b.address} · {b.count}</p>)}</details>}
     {!!result.sample.length&&<details><summary>Preview {result.sample.length} of {result.total} assignments</summary>{result.sample.map(c=><p key={c.email}>{c.email} ← {c.sender} · Version {c.letter||'A'}</p>)}</details>}
     <p>This test ignores pause, calendar and the five-minute check interval. Existing first emails still use slots. Assignments may change on each run. Delivery limits apply separately.</p>
   </div>}
 </div>
}
export function Overview({info,refresh,go,release}){
 const [report,set]=useState(),[error,fail]=useState('');
 useEffect(()=>{let done=false;request('overview').then(d=>{if(!done){set(d);fail('')}}).catch(e=>{if(!done)fail(e.message)});return ()=>{done=true}},[refresh]);
 if(!report||error)return <><ControlRoom {...{info,go,request,release}} report={{stats:{}}}/><p>{error||'Loading report…'}</p></>;
 const {stats:s}=report;
 const boxes=info.boxes.filter(b=>b.enabled);
 const issues=boxes.filter(b=>b.issue).length;
 const total=Number(s.fresh)+Number(s.followups)+Number(s.manual);
 const today=new Date().toLocaleDateString('en-GB',{timeZone:'Asia/Kolkata',day:'numeric',month:'short'});
 const trend=report.trend.map((day,i)=>i===report.trend.length-1 && day.label.replace(/^0/,'')===today.replace('Sept','Sep') ? {...day,sent:total} : day);
 const peak=Math.max(1,...trend.map(d=>Number(d.sent)));
 const number=n=>Number(n).toLocaleString('en-IN');
 const v=info.config.value;
 const schedule=v.settings;
 const steps=[
   [Mailbox,'Connect a mailbox',4,boxes.length>0],
   [Users,'Import contacts',1,Number(s.contacts)>0],
   [FileText,'Publish campaign',2,!!info.config.version_id]
 ];
 const completed=steps.filter(step=>step[3]).length;
 const date=new Date().toLocaleDateString('en-AU',{timeZone:'Asia/Kolkata',weekday:'long',day:'numeric',month:'long'});
 return <div className="ol-overview">
   <ControlRoom {...{info,report,go,request,release}}/>
   <div className="ol-heading"><h2>Performance</h2><span>{date} · IST</span></div>
   <div className="ol-columns">
     <article className="ol-volume">
       <div className="ol-line"><h3>Sending activity</h3><span>Last 14 days</span></div>
       <div className="ol-chart olab-chart" aria-label="Daily emails sent">
         {trend.map((d,i)=><div key={d.label} title={d.label+' · '+d.sent+' sent'}>
           {Number(d.sent)>0&&<small>{number(d.sent)}</small>}
           <i style={{height:(Number(d.sent)/peak*80)+'%'}}/>
           <span>{d.label}</span>
         </div>)}
         {!trend.some(d=>+d.sent)&&<div className="ol-empty"><Activity/><b>No emails sent in the last 14 days</b><span>Daily totals will appear after your first send.</span></div>}
       </div>
       <footer><span>Today’s sends</span>{[['First emails',s.fresh],['Follow-ups',s.followups],['Manual',s.manual]].map(([label,n])=><span key={label}>{label} <b>{number(n)}</b></span>)}</footer>
     </article>
     <article>
       {completed<steps.length?<><div className="ol-line"><h3>Campaign setup</h3><span>{completed} of 3</span></div>
         <p>Complete these steps before you start sending.</p>
         {steps.map(([Icon,label,id,done])=><button className="ol-row" key={label} onClick={()=>go(id)}><span className="ol-icon">{done?<Check/>:<Icon/>}</span>{label}<ChevronRight/></button>)}
         <button className="ol-link" onClick={()=>go(3)}>Preview test queue <ArrowUpRight/></button>
       </>:<><div className="ol-line"><h3>Mailboxes</h3><span>{boxes.length} enabled</span></div>
       {boxes.slice(0,4).map(b=><button className="ol-row" onClick={()=>go(4,{search:b.address})} key={b.id}><Mailbox/><span className="ol-truncate">{b.address}</span><small>{b.issue?'Check sync':b.checked_at?'Synced':'Waiting'}</small></button>)}
       <button className="ol-link" onClick={()=>go(4)}>Manage mailboxes <ArrowUpRight/></button></>}
     </article>
     <article><div className="ol-line"><h3>Sending schedule</h3><button className="ol-link" onClick={()=>go(0)}>Edit schedule <ChevronRight/></button></div>
       <div className="ol-schedule">
         <div><Clock3/><b>Every 5 min</b><span>Automatic selection</span></div>
         <div><CalendarClock/><b>{schedule?schedule.start+' – '+schedule.end:'Not set'}</b><span>India time · IST</span></div>
         <div><Send/><b>{schedule?number(schedule.fresh):'Not set'}</b><span>First emails per mailbox</span></div>
       </div>
       <SelectionTest/>
     </article>
     <article><div className="ol-line"><h3>Delivery checks</h3></div>
       {[[6,'Unconfirmed sends',s.uncertain],[4,'Mailbox sync issues',issues],[5,'Suppressed contacts',s.suppressed]].map(([id,label,n])=><button className="ol-row compact" key={label} onClick={()=>go(id,id===6?{state:'uncertain'}:id===4?{status:'issue'}:null)}>{label}<b>{number(n)}</b><ChevronRight/></button>)}
     </article>
   </div>
   <div className="ol-columns"><Latest {...{refresh,go}}/><article><h3>Today by sequence step</h3>
   {report.sequence?.length?report.sequence.map(({step,n})=><div className="ol-funnel" key={step}><span>{step?'Follow-up '+step:'First email'}</span><meter max={total||1} value={n}/><b>{n}</b></div>):<p>No campaign sends today.</p>}
   <button onClick={()=>go(9)}>View report</button></article></div>
 </div>
}
function Outgoing({messageId,go,box,campaign,address}){
 const [mail,set]=useState(null);
 useEffect(()=>{let live=true;request(campaign?'campaignCopy':'outgoing',{messageId}).then(m=>{if(live)set(m)}).catch(()=>{if(live)set({error:true})});return ()=>{live=false}},[messageId,campaign]);
 if(!mail||mail.error)return <p>{mail?'Message unavailable':'Opening message…'}</p>;
 return <article><div className="ol-line"><b>From {address} → {mail.recipient} · {mail.state}</b>{mail.campaign&&<span>Sequence text from the assigned version · excludes the delivery footer</span>}<button onClick={()=>go(8,{box,to:mail.recipient,subject:mail.subject,body:mail.body,html:mail.html,company:mail.company})}>Use as new email</button></div>
 {mail.cc&&<p>Cc {mail.cc}</p>}{mail.bcc&&<p>Bcc {mail.bcc}</p>}
 {mail.attachments?.length>0&&<p>Attachments · {mail.attachments.join(', ')}</p>}
 <LetterPreview subject={mail.subject} html={mail.html||htmlOf(mail.body)}/></article>
}
function HistoryItem({message,box}){
 const [open,setOpen]=useState(false);
 return <details onToggle={e=>setOpen(e.currentTarget.open)}>
   <summary>{fmt(message.stamp)} · {message.kind} · {message.subject}</summary>
   {open&&(message.kind==='Incoming'&&message.uid?<Body parent={{...message,mailbox_id:box,body_text:message.body}}/>:<pre>{message.body}</pre>)}
 </details>
}
function HistoryPanel({parent}){
 const [messages,set]=useState([]),[error,fail]=useState('');
 useEffect(()=>{let done=false;request('history',{address:parent.sender,box:parent.mailbox_id}).then(d=>{if(!done){set(d);fail('')}}).catch(e=>{if(!done)fail(e.message)});return ()=>{done=true}},[parent]);
 return <article><h3>Recent correspondence · {parent.sender}</h3>{error&&<p>{error}</p>}{messages.map((m,i)=><HistoryItem key={[parent.mailbox_id,m.uid_validity,m.uid,i].join('/')} message={m} box={parent.mailbox_id}/>)}</article>
}
export function Records({go,op,info,execute,sector,setSector,refresh,sentOnly,priority,initial,library,views,viewId}){
 const replyControl=useRef(null);
 const [headers,updateHeaders]=useState(null);
 const messageKey=parentKey=>[parentKey?.mailbox_id,parentKey?.uid_validity,parentKey?.uid].join('/');
 const [timing,setTiming]=useState(''),[stage,setStage]=useState('0');
 const [amount,setAmount]=useState(10);
 const [when,schedule]=useState('');
 const defaults={state:sentOnly?'accepted':'',month:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'}).slice(0,7),offset:0};
 const [filter,set]=useState(()=>initial&&op==='queue'?{...defaults,...initial}:views.current.get(viewId)?.sector===sector?views.current.get(viewId).filter:defaults),[data,setData]=useState(null),[error,fail]=useState(''),[parent,select]=useState(op==='inbox'?initial:null),[chosen,choose]=useState([]);
 const [expanded,expand]=useState(false);
 const [proof,setProof]=useState(''),[record,setRecord]=useState(false);
 useEffect(()=>{views.current.set(viewId,{filter,sector})},[filter,sector,views,viewId]);
 const openKey=messageKey(parent);
 const onHeaders=React.useCallback(value=>updateHeaders({id:openKey,value}),[openKey]);
 const addresses=headers?.id===openKey?headers.value:null;
 function patch(x){setRecord(false);setProof('');set({...filter,offset:0,...x});select(null);choose([]);setData(null)}
 useEffect(()=>{
   let cancelled=false;
   if(filter.from&&filter.to&&filter.from>filter.to){setData([]);fail('Choose an end date on or after the start date.');return}
   const timer=setTimeout(()=>request(op,{...filter,sector:op==='contacts'?sector:''}).then(rows=>{if(!cancelled){setData(rows);fail('')}}).catch(e=>{if(!cancelled){fail(e.message);setData([])}}),180);
   return ()=>{cancelled=true;clearTimeout(timer)}
 },[op,filter,sector,refresh]);
 const [counts,count]=useState({});
 useEffect(()=>{
   if(!['inbox','contacts'].includes(op))return;
   let active=true;
   request(op==='inbox'?'folderCounts':'contactCounts',{box:filter.box,sector}).then(rows=>{
     const totals=Object.fromEntries(rows.map(r=>[r.kind,r.n]));
     totals.All=rows.reduce((sum,r)=>sum+(r.kind==='Trash'?0:r.n),0);
     totals.Inbox=totals.All-(totals.Bounced||0)-(totals.Automated||0);
     if(active)count(totals)
   }).catch(()=>{if(active)count({})});
   return ()=>{active=false}
 },[op,filter.box,sector,refresh]);
 const phases=[['fresh','Waiting'],['assigned','In sequence'],['priority','Priority'],['reply','Replied'],['hard_bounce','Bounced'],['finished','Finished'],['opt_out','Opted out'],['manual','Stopped']];
 const metrics=['fresh','followups','manual','incoming','contacts'];
 const total=k=>data?.reduce((n,r)=>n+Number(r[k]),0)||0;
 const scroll=useRef(null);
 const current=parent&&(op==='inbox'?openKey:parent.message_id||parent.email);
 useEffect(()=>{
   const main=document.querySelector('.orbit-lab main');
   if(!main)return;
   if(current){
     scroll.current??=main.scrollTop;
     main.scrollTo(0,0);
   }else if(scroll.current!==null){main.scrollTo(0,scroll.current);scroll.current=null}
 },[current]);
 const index=parent&&data?data.findIndex(r=>op==='inbox'?messageKey(r)===openKey:r.message_id===parent.message_id):-1;
 function navigate(row){
   if(document.querySelector('#studio-reply [data-unsent=true]')&&!window.confirm('Discard your unsent reply?'))return;
   select(!row?null:inbox?row:{...row,sender:row.email})
 }
 const key=messageKey;
 function triage(change,items){
   if(!items.length)return;
   execute(async()=>{
     const result=await request('triage',{change,items:items.map(({mailbox_id,uid,uid_validity})=>({mailbox_id,uid,uid_validity}))});
     choose([]);
     if(['trash','restore'].includes(change))select(null);
     else if(parent&&items.some(r=>key(r)===key(parent)))select({...parent,...(['read','unread'].includes(change)?{seen:change==='read'}:{category:change})});
     return Number(result.count)===1?'1 message updated':result.count+' messages updated'
   })
 }
 const inbox=op==='inbox';
 const rows=(data||[]).map(r=>op==='contacts'?{...r.fields,Email:r.email,Website:r.fields.Website||r.company_key,Timezone:'IST',Mailbox:r.address,Status:r.phase||r.reason||'Active',Sent:r.sent,'First sent':fmt(r.first_at),'Latest incoming':fmt(r.last_incoming)}:inbox?{From:r.sender,To:r.address,Subject:r.subject,Received:fmt(r.received_at),Category:r.category,Read:r.seen?'Yes':'No'}:op==='queue'?{Mailbox:r.address,Recipient:r.email,Step:r.step,Status:r.state,Time:fmt(r.accepted_at||r.due_at),Details:r.detail}:r);
 const options=(label,field,values)=><label>{label}<select value={filter[field]||''} onChange={e=>patch({[field]:e.target.value})}><option value="">All</option>{values.map(([value,title])=><option value={value} key={value}>{title}</option>)}</select></label>;
 const actions=items=><div className="olab-days oc-actions">{['read','unread','Hot','Warm','Cold','Neutral','Qualified','Meeting','Automated','Bounced',filter.folder==='Trash'?'restore':'trash'].map(k=><button key={k} disabled={!items.length} onClick={()=>triage(k,items)}>{({read:'Mark read',unread:'Mark unread',trash:'Move to trash',restore:'Restore'})[k]||k}</button>)}</div>;
 return <>{op==='queue'&&!sentOnly&&<WorkerStatus info={info}/>}{op==='analytics'&&<><Report {...{info,refresh}}/><Launch info={info}/><Outcomes refresh={refresh}/></>}
 {parent&&<div className="ol-reader" role="region" aria-label="Conversation">
 <div className="ol-line"><button onClick={()=>navigate(null)}>Close conversation</button>
 {(inbox||sentOnly)&&index>=0&&<><button disabled={!index} onClick={()=>navigate(data[index-1])}>Previous message</button><span>{index+1} of {data.length}</span><button disabled={index+1>=data.length} onClick={()=>navigate(data[index+1])}>Next message</button></>}
 {inbox&&!parent.trashed&&<><button className="ol-primary" disabled={!addresses} onClick={()=>replyControl.current?.start(false)}><Reply/>Reply</button>
 <button className="mail-all" disabled={!addresses} onClick={()=>replyControl.current?.start(true)}><ReplyAll/>Reply all</button>
 <button onClick={()=>execute(async()=>{
 const full=await request('message',{box:parent.mailbox_id,uid:parent.uid,validity:parent.uid_validity});
 go(8,{box:parent.mailbox_id,subject:'Fwd: '+parent.subject,body:'Forwarded message from '+parent.sender+'\n\n'+full.body_text});return 'Forwarding text only. Add attachments separately.'})}><Forward/>Forward text</button></>}</div>
 {!inbox&&parent.message_id&&<Outgoing campaign={parent.step!==-1} address={parent.address} key={parent.message_id} messageId={parent.message_id} go={go} box={parent.mailbox_id}/>}
 {inbox&&<article><h3>{parent.subject}</h3><p>{parent.sender} → {parent.address} · {fmt(parent.received_at)} · {parent.category}</p>{actions([parent])}<Body key={key(parent)} parent={parent} onHeaders={onHeaders}/></article>}
 <HistoryPanel key={key(parent)+parent.sender} parent={parent}/>
 {inbox&&!parent.trashed&&<div id="studio-reply"><Composer replyControl={replyControl} headers={addresses} key={key(parent)} {...{parent,info,execute}}/></div>}</div>}
 <article className={inbox?'studio-inbox':op==='queue'?'mail-sent':''} hidden={!!parent&&(inbox||sentOnly)}>
 {sentOnly&&<div className="sent-kpis">{[['Accepted',rows.length],['First emails',data?.filter(r=>r.step===0).length],['Follow-ups',data?.filter(r=>r.step>0).length],['Manual',data?.filter(r=>r.step===-1).length]].map(([key,n])=><span key={key}>{key} <b>{data?n:'…'}</b></span>)}<small>Current page · acceptance does not confirm inbox delivery</small></div>}
 <div className="ol-line"><h3>{({contacts:priority?'Priority selection':'Contact records',queue:sentOnly?'Sent messages':'Delivery history',inbox:'Mailbox activity',analytics:'Monthly mailbox totals'})[op]}</h3>
 <div className="olab-days">{op!=='analytics'&&<span>Current page · {rows.length} {rows.length===1?'row':'rows'}</span>}{op==='contacts'&&<ContactExport key={JSON.stringify([filter,sector])} filter={filter} sector={sector}/>}<DownloadRows rows={rows} name={sentOnly?'Sent':priority?'Custom queue':op}/></div></div>
 {op!=='analytics'&&<section className={'record-filters '+(expanded?'expanded':'')}>
 <label>Search<input type="search" placeholder={inbox?'Sender, subject or message':op==='contacts'?'Name, company or email':'Recipient, company or subject'} value={filter.search||''} onChange={e=>patch({search:e.target.value})}/></label>
 <button className="oc-show-filters" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'Hide filters':'More filters'}{(filter.box||filter.from||filter.to||filter.step||filter.phase||filter.region)?' · Active':''}</button>
 {op==='contacts'?<>
 {options('Contact status','phase',phases)}
 <label>State<input placeholder="WA" value={filter.region||''} onChange={e=>patch({region:e.target.value})}/></label>
 </>:<><Box all info={info} value={filter.box} change={box=>patch({box})}/><Dates {...{filter,patch}}/></>}
 {op==='queue'&&options('Sequence step','step',[['-1','Manual'],['0','First email'],...(info.config.value.gaps||[]).map((_,i)=>[String(i+1),'Follow-up '+(i+1)])])}
 <button onClick={()=>{patch({});set(defaults);if(op==='contacts')setSector('')}}>Clear filters</button>
 </section>}
 {inbox&&<>
 <div className="olab-days">{['All','Inbox','Hot','Warm','Cold','Neutral','Qualified','Meeting','Opt-out','Automated','Bounced','Trash'].map(k=><button key={k} aria-pressed={(filter.folder||'All')===k} onClick={()=>patch({folder:k})}>{k}{counts.All!=null&&<small aria-hidden="true">{counts[k]||0}</small>}</button>)}
 <button aria-pressed={!!filter.unread} onClick={()=>patch({unread:!filter.unread})}>Unread only</button>
 <button onClick={()=>choose(chosen.length?[]:(data||[]).map(key))}>{chosen.length?'Clear selection':'Select page'}</button></div>
 {chosen.length>0&&actions((data||[]).filter(r=>chosen.includes(key(r))))}</>}
 {op==='contacts'&&counts.All!=null&&<div className="oc-quick phase-counts" aria-label="Sector totals">{[['','All'],...phases].map(([key,label])=><button key={key} aria-pressed={(filter.phase||'')===key} onClick={()=>patch({phase:key})}>{label} · {(counts[key||'All']||0).toLocaleString()}</button>)}</div>}
 {op==='contacts'&&<AddContact sector={sector} execute={execute}/>}
 {op==='contacts'&&!library&&<><Sector {...{info,sector,execute}} setSector={s=>{setSector(s);patch({})}}/>
 <div className="olab-days"><button onClick={()=>choose(chosen.length?[]:data?.map(c=>c.email)||[])}>{chosen.length?'Clear selection ('+chosen.length+')':'Select page'}</button>
 <button disabled={!chosen.length||!info.safety} aria-expanded={record} onClick={()=>{setRecord(!record);setProof('')}}>Record consent</button>
 <button disabled={!chosen.length} onClick={()=>{if(window.confirm('Stop future outreach to '+chosen.length+' contacts?'))execute(async()=>{await request('stop',{emails:chosen});patch({});return 'Contacts suppressed'})}}>Stop selected</button></div>
 {!priority&&<SheetActions rows={(data||[]).filter(row=>chosen.includes(row.email))} execute={execute} refresh={()=>patch({})}/>}
 {record&&chosen.length>0&&<div className="oc-proof"><label>Basis, date, scope and evidence reference for {chosen.length} selected contacts<input maxLength={400} value={proof} onChange={e=>setProof(e.target.value)}/></label>
 <p>Use shared evidence only when it covers every selected address. Suppressed contacts stay stopped.</p>
 <button className="ol-primary" disabled={proof.trim().length<8} onClick={()=>execute(async()=>{const result=await request('permission',{emails:chosen,evidence:proof.trim()});patch({});return result.added+' consent records added'})}>Save consent for {chosen.length}</button>
 <button onClick={()=>{setRecord(false);setProof('')}}>Cancel</button></div>}
 <details open={priority}><summary>Custom queue · prioritise selected contacts</summary><p>Prioritise these rows at the next automatic check after the chosen time. The same fresh limit, contact exclusions and mailbox rules apply. Existing assignments stay unchanged.</p><section><label>How many on this page<input type="number" min={1} max={50} value={amount} onChange={e=>setAmount(+e.target.value)}/></label>
 <button disabled={!Number.isInteger(amount)||amount<1||amount>50||!data?.length} onClick={()=>choose(data.filter(r=>r.consented&&!r.reason&&!r.address).slice(0,amount).map(r=>r.email))}>Select eligible contacts</button>
 <span>{chosen.length} selected</span></section><label>Eligible from · IST<input type="datetime-local" value={when} onChange={e=>schedule(e.target.value)}/></label><div className="olab-days">{[false,true].map(clear=><button key={String(clear)} disabled={!chosen.length} onClick={()=>execute(async()=>{const r=await request("priority",{clear,when,ids:data.filter(c=>chosen.includes(c.email)).map(c=>c.id)});patch({});return r.count+" eligible contacts updated"})}>{clear?"Clear priority":"Prioritise selected"}</button>)}</div></details>
 {priority&&<details><summary>Change timing of assigned messages</summary><p>Choose pending first emails or follow-ups. Leaving time blank makes them due now. Campaign hours, pause and limits still apply.</p>
 <section><label>Pending step<select value={stage} onChange={e=>setStage(e.target.value)}>{['First email',...(info.config.value.gaps||[]).map((_,i)=>'Follow-up '+(i+1))].map((v,i)=><option key={i} value={i}>{v}</option>)}</select></label>
 <label>Due · IST<input type="datetime-local" value={timing} onChange={e=>setTiming(e.target.value)}/></label><button disabled={!chosen.length} onClick={()=>execute(async()=>{
 const r=await request('customTiming',{emails:chosen,step:Number(stage),when:timing});choose([]);return r.count+' pending messages updated out of '+chosen.length+' selected'
 })}>Update selected</button></section></details>}
 </>}
 {op==='analytics'&&<><label>Reporting month · IST<input type="month" value={filter.month} onChange={e=>patch({month:e.target.value})}/></label>
 <section className="olab-stats">{metrics.map(k=><article key={k}>{k==='contacts'?'Matched senders per inbox':k}<b>{total(k).toLocaleString()}</b></article>)}</section>
 <p>Outbound totals count SMTP acceptance. Incoming includes delivery notices.</p></>}
 {op==='queue'&&!sentOnly&&<div className="oc-quick">{['','pending','claimed','accepted','uncertain','cancelled','failed'].map(state=><button key={state} className={state==='uncertain'&&+info.review?.queue.uncertain?'attention':''} aria-pressed={filter.state===state} onClick={()=>patch({state})}>{({pending:'Pending',accepted:'Sent',claimed:'Submitting',uncertain:'Review required',cancelled:'Cancelled',failed:'Failed'})[state]||'All deliveries'}</button>)}</div>}
 
 {error&&<p role="alert">{error}</p>}
 {!data?<p>Loading…</p>:!data.length?<div className="oc-empty"><p>{error?'Could not load this view.':inbox?'No messages match this view.':op==='contacts'?'No contacts match this view.':sentOnly?'No sent messages match this view.':'No matching records.'}</p>
 {op==='contacts'&&!library&&<button className="ol-primary" onClick={()=>go(1)}>Import contacts</button>}
 {(inbox||sentOnly)&&<button className="ol-primary" onClick={()=>go(8)}>Write an email</button>}</div>:<table className={op==='contacts'||op==='analytics'?'oc-cards':''}><thead><tr>{({contacts:['Contact','Company / state','Timezone','Mailbox','Status','Campaign sends','First sent · IST','Latest incoming · IST'],queue:['Mailbox','Recipient','Step','Status','Time · IST'],analytics:['Account',...metrics],inbox:['Select','Category','Correspondent','Subject','Received · IST']})[op].map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{data.map((r,i)=><tr onClick={inbox||op==='queue'?e=>{if(!e.target.closest('input,button,label,a,details,summary,select')&&!window.getSelection()?.toString())select(inbox?r:{...r,sender:r.email})}:undefined} key={inbox?key(r):r.id||r.message_id||i} className={inbox&&!r.seen?"ol-unread":""}>
 {op==='contacts'&&<><td data-label="Contact"><label><input type="checkbox" checked={chosen.includes(r.email)} onChange={e=>choose(e.target.checked?[...chosen,r.email]:chosen.filter(x=>x!==r.email))}/>{r.email}</label><small>{r.consented?'Consent recorded':'Consent missing'}</small><details><summary>Sheet fields</summary>{Object.entries(r.fields).map(([k,v])=><p key={k}>{k} · {String(v)}</p>)}</details><EditFields row={r} execute={execute}/>{r.address&&<button onClick={()=>select({...r,sender:r.email})}>History</button>}</td><td data-label="Company / state">{r.fields['Company Name']||r.company_key} · {r.fields.State}</td><td data-label="Time zone">IST</td><td data-label="Mailbox">{r.address||'—'}</td><td data-label="Status">{r.phase==='finished'?'Finished':r.reason||(r.priority_after&&!r.address?'Priority · '+fmt(r.priority_after):r.address?'Assigned':'Not contacted')}</td><td data-label="Campaign sends">{r.sent}</td><td data-label="First sent · IST">{fmt(r.first_at)}</td><td data-label="Latest incoming · IST">{fmt(r.last_incoming)}</td></>}
 {op==='queue'&&<><td>{r.address}</td><td><strong className="sent-subject">{r.subject||'(No subject)'}</strong><button className="mail-recipient"  onClick={()=>select({...r,sender:r.email})}>{r.email}</button><small className="studio-snippet">{r.company}</small></td><td>{r.step===-1?'Manual':r.step?'Follow-up '+r.step:'First email'}</td><td><span className={'oc-badge oc-'+r.state}>{r.state}</span> {r.detail}{r.state==='uncertain'&&r.detail!=='Reviewed · no retry'&&<button onClick={()=>{
 const reason=window.prompt('Check provider records for '+r.message_id+'. Enter the outcome and reference. This closes review without resending or scheduling follow-ups.');
 if(reason)execute(async()=>{await request('reconcile',{messageId:r.message_id,reason});return 'Reviewed without retry'})
 }}>Review send</button>}{r.state==='pending'&&<Reschedule row={r} execute={execute}/>}{r.state==='pending'&&r.step===-1&&<button onClick={()=>execute(async()=>{await request('cancel',{messageId:r.message_id});return 'Message cancelled'})}>Cancel</button>}</td><td>{fmt(r.accepted_at||r.due_at)}</td></>}
 {op==='analytics'&&<><td>{r.address}</td>{metrics.map(k=><td data-label={k} key={k}>{r[k]||0}<meter value={Number(r[k])} max={total(k)||1}/></td>)}</>}
 {inbox&&<><td><input type="checkbox" aria-label={'Select '+r.subject} checked={chosen.includes(key(r))} onChange={e=>choose(e.target.checked?[...chosen,key(r)]:chosen.filter(x=>x!==key(r)))}/></td><td><span className={'studio-tag tag-'+r.category}>{r.category}</span></td><td><b>{r.sender}</b><small className="studio-snippet">to {r.address}</small></td><td><button className="studio-subject" onClick={()=>{select(r)}}>{r.subject}</button><small className="studio-snippet">{+r.attachment_count>0?'📎 ':''}{r.body_text?.slice(0,140)}</small></td><td>{fmt(r.received_at)}</td></>}
 </tr>)}</tbody></table>}
 {op!=='analytics'&&<div className="olab-days"><button disabled={!filter.offset} onClick={()=>patch({offset:filter.offset-50})}>Previous</button>Page {filter.offset/50+1}<button disabled={data?.length!==50} onClick={()=>patch({offset:filter.offset+50})}>Next</button></div>}
 </article>
 </>
}

function Outcomes({refresh}){
 const [rows,set]=useState([]),[error,fail]=useState('');
 useEffect(()=>{let active=true;request('outcomes').then(r=>{if(active){set(r);fail('')}}).catch(e=>{if(active)fail(e.message)});return ()=>{active=false}},[refresh]);
 const columns=['address','reached','replies','hot','warm','cold','automated','bounced','opted'];
 return <article><div className="studio-head"><h3>Campaign results by sender · all time</h3><details><summary>Export results</summary><DownloadRows rows={rows} name="Sender results"/></details></div>
 <p>Each contact counts once per sender using the latest classified reply.</p>
 {error?<p role="alert">{error}</p>:<table className="oc-cards"><thead><tr>{['Mailbox','Reached','Replies','Hot','Warm','Cold','Automated','Bounced','Opted out'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.address}>{columns.map(k=><td data-label={k} key={k}>{r[k]}</td>)}</tr>)}</tbody></table>}</article>
}

function Reschedule({row,execute}){
 const [when,change]=useState('');
 function update(value){
   execute(async()=>{
     await request('reschedule',{manual:row.step===-1,messageId:row.message_id,when:value});
     change('');return 'Delivery time updated'
   })
 }
 return <details><summary>Reschedule</summary>
 <label>New time · IST<input type="datetime-local" value={when} onChange={e=>change(e.target.value)}/></label>
 <button disabled={!when} onClick={()=>update(when)}>Save time</button>
 <button onClick={()=>update('')}>Next available slot</button></details>
}
