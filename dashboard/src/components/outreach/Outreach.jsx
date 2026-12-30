import Notifications from './Notifications';
import RichEmailEditor from '../RichEmailEditor';
import {Library,LetterPreview,htmlOf,textOf} from './Studio';
import Launch from './Launch';
import ImportIssues from './ImportIssues';
import {SelectionTest,Overview,request,Mailboxes,Records,Composer,Sector} from './Panels';
import React,{useState,useRef,useEffect} from 'react';
import {ArrowLeft,Users,CalendarDays,FileText,FlaskConical,Inbox,Send,ChartColumn,Database,History,Bell,Orbit,LogOut,Menu,RefreshCw,Play,Pause,LayoutDashboard,CalendarClock,ListOrdered,FileWarning,Mailbox,PenLine} from 'lucide-react';
import {aliases,capacity,render,timeline} from './planner';
import './Outreach.css';
import './Studio.css';
import {Finder,Schedule,Setup} from './Controls';
import './Controls.css';

const tabs=['Schedule','Contacts','Drafts','Test queue','Mailboxes','Sheet','Mail operations','Inbox','New email','Analytics','Notifications','Overview','Follow-up gaps','Sent','Import issues','Custom queue'];
const icons=[CalendarDays,Users,FileText,FlaskConical,Mailbox,Database,History,Inbox,PenLine,ChartColumn,Bell,LayoutDashboard,CalendarClock,Send,FileWarning,ListOrdered];
const sample={F1:'Alex',F2:'Lee','Company Name':'Example Health'};
export default function Outreach({onSwitchPortal,onLogout}){
 const [tab,setTab]=useState(11);
 const [settings,setSettings]=useState({boxes:100,fresh:30,start:'09:00',end:'17:00',min:300,max:304,limit:100});
 const [days,setDays]=useState([0,1,2,3,4]);
 const [drafts,setDrafts]=useState(['','','']);
 const [first,setFirst]=useState(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Australia/Sydney'}));
 const [holidays,setHolidays]=useState([]);
 const [gaps,setGaps]=useState([1,1]);
 const dates=timeline(first,days,holidays,gaps);
 const [subject,setSubject]=useState('');
 const [sender,setSender]=useState('');
 const [senderId,setSenderId]=useState('');
 const [signature,setSignature]=useState('Regards,\n{Sender Name}\nOrbit Migration Advisory');
 const [rich,setRich]=useState([]),[footerHtml,setFooter]=useState(''),[versions,setVersions]=useState(null);
 const [step,setStep]=useState(0);
 const [evidence,setEvidence]=useState('');
 const [file,setFile]=useState({});
 const [busy,setBusy]=useState(false);
 const worker=useRef();
 const [info,setInfo]=useState(null),[notice,message]=useState(''),[saving,lock]=useState(false),[sector,setSector]=useState(''),[pauseAt,setPauseAt]=useState(''),[revision,setRevision]=useState(0),[refresh,bump]=useState(0);
 const [changing,changingPause]=useState(false),[controlError,setControlError]=useState(''),[failed,fail]=useState(false);
 const generation=useRef(0);
 const mounted=useRef(true),running=useRef(false),loaded=useRef(false);
 async function reload(initial=false){
   const stamp=++generation.current;
   const next=await request('status');
   if(!mounted.current||stamp!==generation.current)return;
   next.alerts=next.alerts.filter(a=>!/^incoming mail/i.test(a.info));
   if(next.safety)next.review=await request('review').catch(()=>null);
   if(!mounted.current||stamp!==generation.current)return;
   setInfo(next);bump(x=>x+1);
   if(initial||!loaded.current){
     loaded.current=true;
     setRevision(next.config.revision);
     const v=next.config.value;
     if(v.settings){
       setRich(v.rich||[]);setFooter(v.footerHtml||'');setSettings({...v.settings,boxes:next.boxes.filter(b=>b.enabled).length||v.settings.boxes||1});setDays(v.days);setHolidays(v.holidays);setGaps(v.gaps);setSubject(v.subject);setDrafts(v.drafts);setSignature(v.signature);setPauseAt(v.pauseAt||'');setStep(0)
     }
   }
 }
 useEffect(()=>{
   mounted.current=true;
   let ended=false;
   reload(true).catch(()=>{if(!ended){fail(true);message('Service offline. Local test mode only.')}});
   const timer=setInterval(()=>{if(!ended&&!document.hidden&&!running.current)reload().catch(()=>{fail(true);message('Refresh failed. Check connection before making changes.')})},30000);
   return ()=>{mounted.current=false;ended=true;clearInterval(timer)}
 },[]);
 async function execute(fn){
   if(running.current)return;
   lock(true);fail(false);running.current=true;message('');
   try{const msg=await fn();if(mounted.current){message(msg);await reload()}}
   catch(e){fail(true);message(e.message)}
   finally{lock(false);running.current=false}
 }
 function save(){
   execute(async()=>{
     const startAt=settings.startAt||new Date().toLocaleString('sv-SE',{timeZone:'Asia/Kolkata'}).slice(0,16).replace(' ','T');
     const r=await request('save',{revision,value:{settings:{...settings,startAt},days,holidays,gaps,subject,drafts,signature,pauseAt,rich,footerHtml}});
     if(!settings.startAt)setSettings(old=>({...old,startAt:old.startAt||startAt}));
     setRevision(r.revision);return 'Saved. Existing sequences keep their original message versions.'
   })
 }
 function persist(){
   const proof=evidence.trim();
   if(proof&&!window.confirm('Record the same documented permission for all '+file.summary.valid+' checked addresses, including existing contacts? Suppressed addresses stay stopped.'))return;
   execute(async()=>{
     const w=worker.current;
     let added=0,recorded=0;
     for(let i=0;i<file.summary.valid;i+=500){
       if(!mounted.current)break;
       const rows=await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{w.removeEventListener('message',handler);reject(Error('The file stopped responding after '+i+' rows. Recheck the file to continue.'))},30000);
        const handler=({data})=>{clearTimeout(timeout);w.removeEventListener('message',handler);if(data.batch)resolve(data.batch);else reject(Error(data.error||'Import failed'))};
        w.addEventListener('message',handler);w.postMessage({batch:i})
       });
       try{
         const r=await request('import',{sector,rows});added+=r.added;
         if(proof)recorded+=(await request('permission',{emails:rows.map(r=>r.email),evidence:proof})).added;
       }catch(error){
         throw Error('Stopped at batch '+(1+i/500)+'. '+added+' new contacts and '+recorded+' permissions confirmed. Recheck the same file to continue safely. '+error.message);
       }
       message('Imported '+(i+rows.length)+' / '+file.summary.valid)
     }
     setEvidence('');
     return added+' new contacts. '+recorded+' consent records added. Existing emails were linked without overwriting their records.'
   })
 }
 useEffect(()=>()=>worker.current?.terminate(),[]);
 const {start,end,boxes,fresh,min,max,limit}=settings;
 const [simulation,setSimulation]=useState(null);
 const simulatedBoxes=simulation??boxes;
 const slots=capacity(start,end,max);
 const badTiming=!!(pauseAt&&settings.startAt&&pauseAt<=settings.startAt);
 const valid=!!start && !!end && slots>0 && days.length>0 && fresh<=limit && min>0 && max>=min && boxes>=1 && boxes<=1000 && limit>0 && fresh>=0 && [boxes,fresh,min,max,limit].every(Number.isSafeInteger);

 const available=Math.min(limit,slots);

 function update(patch){
   setSettings(s=>({...s,...patch}));
   setFile(f=>({...f,allocation:null}));
 }
 function number(key,label){
  return <label>{label}<input id={"oc-"+key} required type="number" min={key==='fresh'?0:1} value={settings[key]??''} onChange={e=>update({[key]:e.target.value===''?'':Number(e.target.value)})}/></label>;
 }
 function run(data){
   if(data.file){
    setEvidence('');
    worker.current?.terminate();
    const w=new Worker(new URL('./import.worker.js',import.meta.url),{type:'module'});
    worker.current=w;
    setFile({});
    w.onmessage=({data})=>{if(data.batch)return;setBusy(false);setFile(f=>({...f,error:null,...data}));};
    w.onerror=()=>{setBusy(false);setFile({error:'Could not read the file. Try a CSV export.'});};
   }
   setBusy(true);worker.current.postMessage(data);
 }
 const row=file.sample||sample;
 const senders=info?.boxes.filter(b=>b.enabled)||[];
 const selected=senders.find(b=>String(b.id)===senderId);
 const mergeRow={...row,'Sender Name':selected?.display_name||sender||'Sample sender'};
 const editStep=(html,body)=>{setRich(drafts.map((_,i)=>i===step?html:rich[i]||''));setDrafts(drafts.map((d,i)=>i===step?body:d))};
 const safeRow=Object.fromEntries(Object.entries(mergeRow).map(([k,v])=>[k,String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')]));
 const previewHtml=tab===2?render((rich[step]||htmlOf(drafts[step]))+'<br>'+(footerHtml||htmlOf(signature)),safeRow):'';
 const mapped=Object.values(file.mapping||{}).filter(i=>i>=0);
 const conflict=new Set(mapped).size!==mapped.length;
 const [menu,showMenu]=useState(false);
 const main=useRef(null);
 const trigger=useRef(null);
 const nav=useRef(null);
 const [initial,open]=useState(null);
 const [draft,remember]=useState(null);
 const [composeId,resetComposer]=useState(0);
 const views=useRef(new Map());
 function leave(action){
   if(saving){message('Wait for the current operation to finish.');return}
   if((edited||draft||main.current?.querySelector('[data-unsent=true]'))&&!window.confirm('Leave Outreach and discard unsaved edits and messages?'))return;
   action()
 }
 function go(i,item){
   if(tab===8&&(draft?.sending||draft?.form.loadingFiles)){message('Wait for the message or attachments to finish processing.');return}
   if(i===8&&item&&draft&&!window.confirm('Replace your unsent email?'))return;
   if(tab!==8&&i!==tab&&main.current?.querySelector('.studio-card[data-unsent=true]')&&!window.confirm('Leave this page and discard your unsent message?'))return;
   if(i===8&&item){remember(null);resetComposer(n=>n+1)}
   message('');open(item||null);
   setTab(i);showMenu(false);
   main.current?.scrollTo(0,0);
 }
 useEffect(()=>{
   if(!menu)return;
   nav.current?.querySelector('[aria-pressed=true]')?.focus();
   const close=e=>{if(e.key==='Escape'){showMenu(false);trigger.current?.focus()}};
   document.addEventListener('keydown',close);
   return ()=>document.removeEventListener('keydown',close);
 },[menu]);
 const paused=info?.config.paused;
 const editing=[0,2,12].includes(tab);
 const missingSetup=[
   [!settings.identity?.trim(),'Business address',0],
   [!Number.isInteger(settings.domainLimit)||settings.domainLimit<1||settings.domainLimit>1000000,'Domain limit',0],
   [!valid,'Sending window and limits',0],
   [!subject.trim(),'Subject',2],
   ...drafts.map((body,i)=>[!body.trim(),i?'Follow-up '+i:'Initial email',2,i]),
   [!signature?.trim(),'Signature',2]
 ].filter(([missing])=>missing);
 const automatic=!info?.review?'Checks unavailable':!info.config.version_id?'Auto · Setup needed':info.review.gate||(!info.review.domains.some(d=>+d.healthy>0)?'Auto · Waiting for sender':!+info.review.audience.total?'Auto · Waiting for contacts':!+info.review.audience.fresh&&+info.review.queue.pending===+info.review.queue.manual?'Auto · Waiting for eligible contacts':'Automation on');
 const state=!info?'Connecting…':paused?'Campaign paused':!info.live?'Service connected · Delivery off':automatic;
 const blocked=!info?'Connecting':!info.live?'Delivery is off':!info.config.version_id?'Save the schedule and drafts first':!info.review||info.review.revision!==info.config.revision?'Refresh to check campaign status':info.review.gate==='Scheduled pause'?'Clear the scheduled pause and save':info.review.gate&&info.review.gate!=='Scheduled start'?info.review.gate:+info.review.queue.uncertain?'Review uncertain sends':!info.review.domains.some(d=>+d.healthy>0)?'Check mailbox health':'';
 async function toggleCampaign(){
   if(changing||!info)return;
   if(paused&&!window.confirm('Resume the campaign and its follow-ups at the saved times?'))return;
   changingPause(true);setControlError('');
   try{
     await request('pause',{paused:!paused});
     generation.current++;
     setInfo(old=>({...old,config:{...old.config,paused:!paused}}));
     await reload().catch(()=>setControlError('Change saved. Refresh to check the latest status.'));
   }catch{setControlError('Could not confirm the change. Refresh and check the campaign before trying again.')}
   finally{changingPause(false)}
 }
 function jump([,label,target,index]){
   if(index!==undefined)setStep(index);
   go(target);
   requestAnimationFrame(()=>{
     const selector=({'Business address':'#oc-address','Domain limit':'#oc-domainLimit','Sending window and limits':'#oc-hours input',Subject:'#oc-subject',Signature:'.studio-footer summary'})[label]||'[aria-label="Campaign message"]';
     const field=main.current?.querySelector(selector);
     if(label==='Signature'&&field)field.parentElement.open=true;
     field?.focus({preventScroll:true});field?.scrollIntoView({block:'center'})
   })
 }
 const edited=info&&!info.config.version_id?!!(subject||drafts.some(Boolean)||pauseAt||settings.identity||settings.startAt||settings.domainLimit):info?.config.version_id&&info.config.revision===revision&&['settings','days','holidays','gaps','subject','drafts','signature','pauseAt','rich','footerHtml'].some(k=>{
   const current={settings,days,holidays,gaps,subject,drafts,signature,pauseAt,rich,footerHtml}[k],saved=info.config.value[k];
   if(k==='settings')return Object.keys(settings).some(key=>key!=='boxes'&&settings[key]!==saved?.[key]);
   if(k==='rich')return drafts.some((_,i)=>(rich[i]||'')!==(saved?.[i]||''));
   return JSON.stringify(current||'')!==JSON.stringify(saved||'')
 });
 useEffect(()=>{
   if(!edited&&!draft)return;
   const warn=e=>{e.preventDefault();e.returnValue=true};
   window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn)
 },[edited,draft]);
 return <div className="orbit-lab">
 {menu&&<button aria-label="Close navigation" className="ol-shade" onClick={()=>showMenu(false)}/>}
 <aside ref={nav} className={menu?'is-open':''}>
  <button className="ol-back" onClick={()=>leave(onSwitchPortal)}><ArrowLeft/>All workspaces</button>
  <h2><span><Orbit size={21}/></span>Orbit Outreach</h2>
  <button className="studio-compose" onClick={()=>go(8)} aria-pressed={tab===8}><PenLine/>New email{draft&&<small aria-hidden="true">Draft</small>}</button>
 <nav aria-label="Outreach">
  {[['Workspace',[11,7,13,10]],['Campaign',[2,6,15,3,9]],['Audience',[1,5,14]],['Settings',[4,0,12]]].map(([group,items])=><div key={group}>
   <h4>{group}</h4>
   {items.map(i=>{const Icon=icons[i];return <button key={i} aria-pressed={tab===i} onClick={()=>go(i)}><Icon/>{tabs[i]}{i===7&&info?.unread>0&&<small aria-hidden="true">{info.unread}</small>}{i===10&&info?.boxes.some(b=>b.issue)&&' •'}</button>})}
  </div>)}
  </nav>
  <button className="ol-out" onClick={()=>leave(onLogout)}><LogOut/>Sign out</button>
 </aside>
 <main ref={main} data-page={tab}>
 <header>
   <button className="ol-menu" ref={trigger} aria-expanded={menu} aria-label="Open navigation" onClick={()=>showMenu(true)}><Menu/></button>
   <h1>{tabs[tab]}</h1>
   <span role="status" className={'ol-state '+(paused?'oc-held':state==='Automation on'?'active':'')}>{state}</span>
   <div className="ol-tools">
    <Finder {...{tabs,icons,go}}/>
    <button className="ol-refresh" aria-label="Refresh" title="Refresh current data" disabled={saving} onClick={()=>execute(async()=>{setControlError('');return 'Refreshed'})}><RefreshCw/></button>
    {info&&editing&&<button className="ol-primary oc-save" disabled={saving||!valid||badTiming} onClick={save}>Save schedule & drafts</button>}
    {info&&<button className={paused?'oc-resume':'oc-stop'} disabled={changing||(paused&&!!blocked)} onClick={toggleCampaign}>{paused?<Play/>:<Pause/>}{changing?(paused?'Resuming…':'Pausing…'):paused?'Resume campaign':'Pause campaign'}</button>}
   </div>
   {paused&&<div className="oc-hold"><Pause/>New campaign sends and follow-ups are paused. In-flight mail may finish. Manual mail is separate.
    {blocked&&<button onClick={()=>go(+info.review?.queue.uncertain?6:blocked==='Check mailbox health'?4:0)}>{blocked} →</button>}</div>}
   {controlError&&<div role="alert">{controlError}</div>}
 </header>
 {(notice||saving)&&<p className="oc-feedback" role={failed?'alert':'status'}><span>{notice||'Working…'}</span>{!saving&&<button aria-label="Dismiss notice" onClick={()=>message('')}>×</button>}</p>}
 {info?.mailStudio&&[6,8,7].includes(tab)&&<div className="oc-manual"><Send/><b>Manual mail · {info.config.manual_paused?'Paused':info.live?'Enabled':'Delivery off'}</b><span>Separate from the campaign</span>
 <button disabled={saving} onClick={()=>execute(async()=>{await request('manualPause',{paused:!info.config.manual_paused});return info.config.manual_paused?'Manual mail resumed':'Manual mail paused. Campaign settings unchanged.'})}>{info.config.manual_paused?'Resume manual mail':'Pause manual mail'}</button></div>}
 {editing&&badTiming&&<p role="alert">Schedule the pause after the start time. <button onClick={()=>go(0)}>Edit timing</button></p>}
 {info&&editing&&(!info.config.version_id||missingSetup.length>0)&&<Setup missing={missingSetup} jump={jump} paused={paused}/>}
 {info&&revision!==info.config.revision&&editing?<p role="alert">Settings changed in another session. <button onClick={()=>{if(window.confirm('Discard local changes and load the latest saved settings?'))reload(true).catch(e=>message(e.message))}}>Reload saved settings</button></p>:edited&&<div className="oc-edited">Unsaved schedule or draft changes{!editing&&<button onClick={()=>go(0)}>Review changes →</button>}</div>}
 {info&&tab===1&&<div className="oc-edited">{paused?'Campaign paused. Imports will wait.':!info.config.version_id?'Complete setup before sending.':'Eligible contacts enter the saved campaign automatically.'}<button onClick={()=>go(0)}>Review schedule →</button></div>}
 {info&&tab===1&&<article><h3>Sector library · one shared sequence</h3><Sector {...{info,sector,setSector,execute}}/></article>}
 {tab===12&&<><article><h3>Sequence calendar</h3>
 <p>Preview one recipient’s local dates, assuming every step sends on its due date. Holidays and unselected weekdays are skipped.</p>
 <section><label>Earliest first send<input type="date" value={first} onChange={e=>setFirst(e.target.value)}/></label>
 <label>Exclude a holiday<input type="date" onChange={e=>{const d=e.target.value;if(d&&!holidays.includes(d))setHolidays([...holidays,d].sort());e.target.value=''}}/></label></section>
 <div className="olab-days">{holidays.map(h=><button key={h} onClick={()=>setHolidays(holidays.filter(x=>x!==h))}>{h} ×</button>)}</div>
 <section>{gaps.map((gap,i)=><label key={i}>Follow-up {i+1} · working days<input type="number" min="1" max="90" value={gap} onChange={e=>setGaps(gaps.map((v,j)=>i===j?(e.target.value===''?'':Number(e.target.value)):v))}/></label>)}</section>
 {dates.length>0?<div className="olab-days">{dates.map((d,i)=><strong key={d}>{i?'Follow-up '+i:'First email'} · {d}</strong>)}</div>:<p>Select a date, at least one weekday and gaps of 1–90 working days.</p>}</article>
 </>}
 {tab===14&&<ImportIssues file={file} go={go}/>}
 {tab>=4&&![12,14].includes(tab)&&!info&&notice&&<article><h3>Service connection required</h3><p>Mailbox credentials and live records are available only after the secure backend connects.</p></article>}
 {!info&&!notice&&tab===11&&<p role="status">Loading overview…</p>}
 {info&&[11,9].includes(tab)&&<Launch info={info} go={go} analytics={tab===9} release={domain=>{
   const reason=window.prompt('Record the provider check and resolution for '+domain+'. Releasing allows pending sends to continue.');
   if(reason)execute(async()=>{await request('release',{domain,reason});return 'Domain hold released'})
 }}/>}
 {info&&tab===11&&<Overview {...{info,refresh}} go={go}/>}
 {info&&tab===4&&<Mailboxes initial={initial} {...{info,execute}}/>}

 {info&&tab===8&&<Composer key={composeId} draft={draft} remember={remember} go={go} initial={initial} {...{info,execute}}/>}
 {info&&tab===10&&<Notifications info={info} go={go}/>}
 {file.error&&<p role="alert">{file.error}</p>}
 {tab===0&&<Schedule {...{settings,update,number,days,setDays,pauseAt,setPauseAt,valid,available,drafts,info,go}}/>}
 {tab===1&&<article><h3>Check a contact list</h3><p>CSV, TSV or first worksheet of an XLSX file. Only Email ID is required. Additional columns can be used in drafts.</p>
 <a download="orbit-contacts.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(Object.keys(aliases).join(',')+'\r\n')}>Download contact headers</a>
 <input type="file" disabled={saving||busy} accept=".csv,.tsv,.xlsx" onChange={e=>{if(e.target.files[0])run({file:e.target.files[0]});e.target.value=""}}/>
 {busy&&<p role="status">Processing list…</p>}
 {file.headers&&<><h3>{file.total.toLocaleString()} source rows</h3>
 <section>{Object.keys(aliases).map(k=><label key={k}>{{F1:'First name',F2:'Last name','Linkdln Link':'LinkedIn URL'}[k]||k}<select disabled={saving||busy} value={file.mapping[k]} onChange={e=>setFile({...file,summary:null,sample:null,allocation:null,mapping:{...file.mapping,[k]:Number(e.target.value)}})}><option value={-1}>Unmapped</option>{file.headers.map((h,i)=><option value={i} key={h}>{h}</option>)}</select></label>)}</section>
 {conflict&&<p role="alert">Select each source column only once.</p>}
 <button className="ol-primary" disabled={saving||busy||conflict||file.mapping['Email ID']<0} onClick={()=>run({mapping:file.mapping})}>Check rows</button></>}
 {file.summary&&<><h3>{file.summary.valid.toLocaleString()} unique contacts</h3>{!!(file.summary.invalid+file.summary.duplicates)&&<button onClick={()=>go(14)}>Review all skipped rows →</button>}<p>{file.summary.fallback} using Sydney fallback</p>
 {['duplicate','invalid'].map(k=><p key={k}>{k==='duplicate'?file.summary.duplicates:file.summary.invalid} {k} rows · {file.summary[k+'Rows'].slice(0,10).join(', ')||'None'}</p>)}
 {info?.safety&&<details><summary>Optional shared consent evidence</summary>
 <p>Use only when every address in this file has the same documented permission. For mixed sources leave blank and record individual consent on Sheet. Missing consent blocks automated mail. Existing permissions and opt-outs are preserved.</p>
 <label>Basis, date, scope and evidence reference<input value={evidence} disabled={saving} maxLength={400} onChange={e=>setEvidence(e.target.value)}/></label></details>}
 {info&&!sector&&<p role="alert">Choose or create a sector above to enable import.</p>}
 {info&&<button className="ol-primary" disabled={saving||!sector||!file.summary.valid||!!(evidence.trim()&&evidence.trim().length<8)} onClick={persist}>Import checked contacts into selected sector</button>}
 <button onClick={()=>go(2)}>Preview draft →</button></>}</article>}
 {info&&[1,5,6,7,9,13,15].includes(tab)&&<Records go={go} library={tab===1} views={views} viewId={tab} initial={initial} key={tab===1?'library'+sector:tab} sentOnly={tab===13} priority={tab===15} op={({1:'contacts',5:'contacts',6:'queue',7:'inbox',9:'analytics',13:'queue',15:'contacts'})[tab]} {...{info,execute,sector,setSector,refresh}}/>}
 {tab===2&&<div className="draft-space"><article>
 <div className="studio-head"><div><h3>Shared sequence</h3><small>Version {info?.config.version_id||'unsaved'}</small></div><div>
 {info?.mailStudio&&<Library value={{subject,body:drafts[step],html:rich[step]}} apply={v=>{setSubject(v.subject);editStep(v.html||htmlOf(v.body),v.body)}} execute={execute}/>}
 <button disabled={!info?.config.version_id||saving} onClick={()=>{
 if(!window.confirm('Restore the saved sequence?'))return;
 const v=info.config.value;setRich(v.rich||[]);setFooter(v.footerHtml||'');setSubject(v.subject);setDrafts(v.drafts);setGaps(v.gaps);setSignature(v.signature);setStep(0)
 }}>Discard draft edits</button>
 <button onClick={()=>versions?setVersions(null):execute(async()=>{setVersions(await request('versions'));return ''})}>Versions</button>
 </div></div>
 {versions&&<div className="studio-versions">{versions.length?versions.map(v=><button key={v.id} onClick={()=>execute(async()=>{
 if(!window.confirm('Load this version into the editor? Save to apply to future contacts.'))return '';
 const old=await request('version',{id:v.id});setSubject(old.subject);setSignature(old.signature);setFooter(old.footer_html||'');setDrafts(old.steps.map(d=>d.body));setRich(old.steps.map(d=>d.html));setGaps(old.steps.slice(1).map(d=>d.gap_days));setStep(0);setVersions(null);return 'Version loaded for editing'
 })}>v{v.id} · {v.subject} · {new Date(v.created_at).toLocaleDateString()}</button>):'No saved versions yet.'}</div>}
 <div className="olab-days studio-tabs">{drafts.map((_,i)=><button key={i} aria-pressed={step===i} onClick={()=>setStep(i)}>{i?'Follow-up '+i:'Initial email'}</button>)}<button onClick={()=>{setGaps([...gaps,1]);setDrafts([...drafts,'']);setStep(drafts.length)}}>+ Follow-up</button></div>
 <label className="studio-line"><span>Thread subject</span><input id="oc-subject" placeholder="Subject for the sequence" value={subject} onChange={e=>setSubject(e.target.value)}/></label>
 <RichEmailEditor key={step} label="Campaign message" fields={[...new Set([...Object.keys(aliases),...Object.keys(row),'Sender Name'])]} html={rich[step]||htmlOf(drafts[step])} onChange={h=>editStep(h,textOf(h))}/>
 <div className="studio-extras">
 <button disabled={!drafts[step]||!subject||!info} onClick={()=>go(8,{box:selected?.id,subject:'[Test] '+render(subject,mergeRow),body:render(drafts[step]+'\n\n'+signature,mergeRow),html:previewHtml})}>Prepare test email</button>
 <button disabled={!drafts[step]} onClick={async()=>{try{await navigator.clipboard.writeText(render(drafts[step]+'\n\n'+signature,mergeRow));message('Preview copied')}catch{message('Select the preview text to copy it.')}}}>Copy preview</button>
 {step>0&&<><button onClick={()=>{if(!drafts[step]||window.confirm('Replace with previous message?'))editStep(rich[step-1]||'',drafts[step-1])}}>Copy previous email</button>
 <button onClick={()=>{if(drafts[step].trim()&&!window.confirm('Remove this follow-up and its gap?'))return;setGaps(gaps.filter((_,i)=>i!==step-1));setRich(drafts.map((_,i)=>rich[i]||'').filter((_,i)=>i!==step));setDrafts(drafts.filter((_,i)=>i!==step));setStep(step-1)}}>Remove follow-up {step}</button></>}
 </div>
 <details className="studio-footer"><summary>Signature &amp; branding</summary><p>Use the Sender Name field for each mailbox. Add your logo using the picture tool.</p>
 <RichEmailEditor label="Signature" fields={['Sender Name']} html={footerHtml||htmlOf(signature)} onChange={h=>{setFooter(h);setSignature(textOf(h))}}/></details>
 </article>
 <article><h3>{file.sample?'First contact':'Sample contact'}</h3><label>Test mailbox<select value={selected?.id||''} onChange={e=>setSenderId(e.target.value)}><option value="">Sample sender</option>{senders.map(b=><option key={b.id} value={b.id}>{b.display_name} · {b.address}</option>)}</select></label>
 <label>Preview sender<input disabled={!!selected} placeholder="Sample sender" value={selected?.display_name||sender} onChange={e=>setSender(e.target.value)}/></label>
 <LetterPreview html={previewHtml} subject={(step?'Re: ':'')+render(subject,mergeRow)}/>
 <p>Personalisation uses the first checked contact or sample data. The worker adds your business line and unsubscribe link to campaign messages.</p>
 </article></div>}
 {tab===3&&info&&<article><h3>Daily selection · saved database</h3><SelectionTest/></article>}
 {tab===3&&<article><h3>Test contact allocation</h3><p className="oc-edited">Simulation only · This test never sends mail. The campaign control above applies to live automation.</p><section><label>Simulated mailboxes<input type="number" disabled={busy} min="1" max="1000" value={simulatedBoxes} onChange={e=>{setSimulation(e.target.value===''?'':Number(e.target.value));setFile(f=>({...f,allocation:null}))}}/></label><button disabled={busy} onClick={()=>{setSimulation(null);setFile(f=>({...f,allocation:null}))}}>Reset to {boxes} mailboxes</button></section><p>Rotates through test mailboxes in file order. A company can use each sender once. This preview covers the current file only.</p>
 {!file.summary?.valid?<button onClick={()=>go(1)}>Check a contact list</button>:<button className="ol-primary" disabled={!valid||busy||!Number.isInteger(simulatedBoxes)||simulatedBoxes<1||simulatedBoxes>1000} onClick={()=>run({plan:Array.from({length:simulatedBoxes},(_,i)=>({id:i+1,room:Math.min(fresh,available)}))})}>Prepare test queue</button>}
 {file.allocation&&<><h3>{file.allocation.count.toLocaleString()} selected · {file.allocation.deferred} deferred by company · {file.summary.valid-file.allocation.count-file.allocation.deferred} outside capacity</h3><p>First 25 assignments</p><table className="oc-cards"><thead><tr>{['Email','Company','Zone','Mailbox'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{file.allocation.examples.map(r=><tr key={r[0]}>{r.map((v,i)=><td data-label={['Email','Company','Zone','Mailbox'][i]} key={i}>{v}</td>)}</tr>)}</tbody></table></>}</article>}
 </main></div>;
}
