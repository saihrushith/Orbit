import CustomEngine from "./CustomEngine";
import TestRecipients from './TestRecipients';
import {sandbox,switchMode} from './environment';
import {working,split,defaults,holidayEntries,equal,keepVerified,testDesign} from './working';
import Holidays from './Holidays';
import {campaign} from './campaignStatus';
import Notifications from './Notifications';
import DraftStudio from './DraftStudio';
import ContactSheet from './ContactSheet';

import ImportIssues from './ImportIssues';
import {SelectionTest,Overview,request,Mailboxes,Records,Composer,Sector} from './Panels';
import React,{useState,useRef,useEffect} from 'react';
import {ArrowLeft,Users,CalendarDays,FileText,FlaskConical,Inbox,Send,ChartColumn,Database,History,Bell,Orbit,LogOut,Menu,RefreshCw,Play,Pause,LayoutDashboard,CalendarClock,ListOrdered,FileWarning,Mailbox,PenLine} from 'lucide-react';
import {aliases,capacity,timeline} from './planner';
import './Outreach.css';
import './Studio.css';
import {Finder,Schedule,Setup} from './Controls';
import './Controls.css';
import './ControlRoom.css';

const tabs=['Schedule','Contacts','Drafts','Test queue','Mailboxes','Sheet','Mail operations','Inbox','New email','Analytics','Notifications','Overview','Follow-up gaps','Sent','Import issues','Custom queue'];
const icons=[CalendarDays,Users,FileText,FlaskConical,Mailbox,Database,History,Inbox,PenLine,ChartColumn,Bell,LayoutDashboard,CalendarClock,Send,FileWarning,ListOrdered];
const profiles=[
 ['Amelia','Brooks','Harbourstone Medical','medical practices'],
 ['Ethan','Clarke','Banksia Grove Care','aged care providers'],
 ['Maya','Patel','Fernvale Allied Health','allied health clinics'],
 ['Liam','Foster','Cedar Bay Dental','dental practices']
];
const [first,last,company,industry]=profiles[Math.floor(Math.random()*profiles.length)];
const sample={F1:first,F2:last,'Full name':first+' '+last,'Company Name':company,Industry:industry,Designation:'People and Culture Manager','Employee Size':'51–200'};
export default function Outreach({member,onSwitchPortal,onLogout}){
 const [tab,setTab]=useState(11);
 const [settings,setSettings]=useState({boxes:100,fresh:30,start:'09:00',end:'17:00',min:300,max:304,limit:100});
 const [days,setDays]=useState([0,1,2,3,4]);
 const [drafts,setDrafts]=useState(defaults.drafts);
 const [previewStart,setFirst]=useState('');
 const [today]=useState(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'}));
 const first=previewStart||today;
 const [picker,setPicker]=useState(''),[text,type]=useState('');
 const [older,setOlder]=useState([]);
 const [preview,setPreview]=useState({});
 const [holidays,setHolidays]=useState([]);
 const [gaps,setGaps]=useState(defaults.gaps);
 const entries=holidayEntries(holidays,picker,text);
 const dates=timeline(first,days,entries.dates,gaps);
 function apply(){
   if(entries.invalid.length)throw Error('Correct invalid dates in Follow-up gaps before saving.');
   setHolidays(entries.dates);setPicker('');type('')
 }
 const [subject,setSubject]=useState('');

 const [signature,setSignature]=useState('Regards,\n{Sender Name}\nOrbit Migration Advisory');
 const [rich,setRich]=useState([]),[footerHtml,setFooter]=useState(''),[design,setDesign]=useState({});
 const [copies,setCopies]=useState([]);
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
   const [next,shared]=await Promise.all([request('status'),sandbox?request('sharedSetup'):null]);
   next.shared=shared?.config||next.config;
   next.sharedSectors=shared?.sectors||next.sectors;
   if(!mounted.current||stamp!==generation.current)return;
   next.alerts=next.alerts.filter(a=>!/^incoming mail/i.test(a.info));
   if(next.safety)next.review=await request('review').catch(()=>null);
   if(!mounted.current||stamp!==generation.current)return;
   const initialise=initial||!loaded.current;
   const work=initialise?await request('work'):[];
   if(initialise&&work.some(c=>Number(c.revision)!==next.shared.revision))throw Error('The campaign changed while loading. Refresh to load the current version.');
   const previous=initialise&&sandbox?await request('oldWork'):[];
   if(!mounted.current||stamp!==generation.current)return;
   setInfo({...next,checked:Date.now()});bump(x=>x+1);
   if(initial||!loaded.current){
     loaded.current=true;
     setRevision(next.shared.revision);setOlder(previous);setPicker('');type('');
     setCopies(work);
     const v=working(next.shared,work,next.boxes.filter(b=>b.enabled).length);
     if(v.settings){
       setFirst(v.previewStart||'');setPreview(v.design?.preview||{});
       setDesign(v.design||{});setRich(v.rich||[]);setFooter(v.footerHtml||'');setSettings({...v.settings,boxes:next.boxes.filter(b=>b.enabled).length||v.settings.boxes||1});setDays(v.days);setHolidays(v.holidays);setGaps(v.gaps);setSubject(v.subject);setDrafts(v.drafts);setSignature(v.signature);setPauseAt(v.pauseAt||'');setStep(0)
     }
   }
 }
 useEffect(()=>{
   mounted.current=true;
   let ended=false;
   reload(true).catch(()=>{if(!ended){fail(true);message('Service unavailable. Sending and saving are offline.')}});
   const timer=setInterval(()=>{if(!ended&&!document.hidden&&!running.current)reload().catch(()=>{setInfo(prev=>prev?{...prev,stale:true}:prev);fail(true);message('Refresh failed. Check connection before making changes.')})},30000);
   return ()=>{mounted.current=false;ended=true;clearInterval(timer)}
 },[]);
 async function execute(fn,refreshAfter=true){
   if(running.current)return;
   lock(true);fail(false);running.current=true;message('');
   try{const msg=await fn();if(mounted.current){message(msg);if(refreshAfter)await reload().catch(()=>{fail(true);message((msg||'Operation completed.')+' Status refresh failed. Refresh before making other changes.')})}}
   catch(e){fail(true);message(e.message)}
   finally{lock(false);running.current=false}
 }
 function save(){
   if(info.live&&!paused&&!window.confirm('Pending follow-ups will use the new content and gaps from the last send. Removed steps will be cancelled. A shorter gap can make mail due now.\n\n'+(sandbox?'Publish in Testing? Approved test contacts can receive real emails.':'Publish the current drafts, calendar and schedule? Eligible contacts can start receiving email automatically.')))return;
   execute(async()=>{
     apply();
     if(sandbox){
       for(const part of changed)await persistPart(part);
     }
     const targetDesign=sandbox?await testDesign(draftDesign,info.sharedSectors,info.sectors,name=>request('sector',{name})):draftDesign;
     const startAt=settings.startAt||new Date().toLocaleString('sv-SE',{timeZone:'Asia/Kolkata'}).slice(0,16).replace(' ','T');
     const r=await request('save',{revision:sandbox?info.config.revision:revision,stamps:sandbox?undefined:Object.fromEntries(copies.map(c=>[c.section,c.stamp])),value:{settings:{...settings,startAt},days,holidays:entries.dates,gaps,subject,drafts,signature,pauseAt,rich,footerHtml,design:targetDesign}});
     const published=await request('status');
     if(published.config.revision!==r.revision||!equal(published.config.value.holidays,entries.dates))throw Error('Publication could not be verified. Refresh to check campaign status.');
     const changes=r.updated+' pending steps updated · '+r.removed+' removed.';
     if(sandbox)return 'Test campaign published. Live sending settings unchanged. '+changes;
     if(!settings.startAt)setSettings(old=>({...old,startAt:old.startAt||startAt}));
     setCopies([]);setRevision(r.revision);return 'Saved. Existing senders and version letters kept. '+changes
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
 const valid=!!start && !!end && slots>0 && days.length>0 && fresh<=limit && min>=(sandbox?1:300) && max>=min && boxes>=1 && boxes<=1000 && limit>0 && fresh>=0 && [boxes,fresh,min,max,limit].every(Number.isSafeInteger);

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
 const [state,,tone]=info?campaign(info):['Connecting…'];
 const blocked=!info?'Connecting':!info.live?'Delivery is off':!info.config.version_id?'Publish the campaign first':!info.review||info.review.revision!==info.shared.revision?'Refresh to check campaign status':info.review.gate==='Scheduled pause'?'Clear the scheduled pause and save':info.review.gate&&info.review.gate!=='Scheduled start'?info.review.gate:+info.review.queue.uncertain?'Review uncertain sends':!info.review.domains.some(d=>+d.healthy>0)?'Check mailbox health':'';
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
     const selector=({'Business address':'#oc-address','Domain limit':'#oc-domainLimit','Sending window and limits':'#oc-hours input',Subject:'#oc-subject',Signature:'[data-footer-tab]' })[label]||'[aria-label="Campaign message"]';
     const field=main.current?.querySelector(selector);
     if(label==='Signature'&&field)field.click();
     field?.focus({preventScroll:true});field?.scrollIntoView({block:'center'})
   })
 }
 const draftDesign=Object.keys(preview).length?{...design,preview}:design;
 const parts=split({subject,rich,drafts,signature,footerHtml,design:draftDesign,gaps,days,holidays:entries.dates,pauseAt,settings,previewStart});
 const section=tab===2?'drafts':tab===12?'calendar':'schedule';
 const names={drafts:'Save drafts',calendar:'Save gaps & holidays',schedule:'Save schedule'};
 const enabled=info?.boxes.filter(b=>b.enabled).length;
 const baseline=split(working(info?.shared||{},copies,enabled));
 const changed=Object.keys(parts).filter(k=>!equal(parts[k],baseline[k])||(k==='calendar'&&(picker||text.trim())));
 const edited=!!info&&changed.length>0;
 const priorHolidays=sandbox?(older.find(c=>c.section==='calendar')?.value.holidays||info?.config.value.holidays||[]).filter(d=>!entries.dates.includes(d)):[];
 async function persistPart(part){
   if(part==='calendar')apply();
   const row=await keepVerified(request,part,parts[part],revision,copies.find(c=>c.section===part)?.stamp);
   setCopies(prev=>[...prev.filter(c=>c.section!==part),row]);
 }
 function keep(){
   execute(async()=>{
     await persistPart(section);
     const label=section==='drafts'?'Draft copy saved':section==='calendar'?'Gaps and holidays saved · '+entries.dates.length+' dates':'Schedule saved';
     return label+'. Verified for Live and Testing. Published campaigns unchanged.'
   },false)
 }
 function restorePrevious(){
   if(!window.confirm('Load the earlier testing copy into the editor? Save each section to share it.'))return;
   const v=working({},older,enabled);
   for(const item of older){
     if(item.section==='schedule'){setSettings(v.settings);setDays(v.days);setPauseAt(v.pauseAt)}
     if(item.section==='calendar'){setHolidays(v.holidays);type('');setPicker('');setGaps(current=>current.map((x,i)=>item.value.gaps[i]??x))}
     if(item.section==='drafts'){
       setDrafts(v.drafts);setRich(v.rich);setGaps(v.gaps);setSubject(v.subject);setSignature(v.signature);setFooter(v.footerHtml);
       setPreview({});setStep(0);setDesign({...v.design,excluded:[],variants:(v.design.variants||[]).map(x=>x.sector?{...x,off:true,sector:''}:x)})
     }
   }
   message('Previous test edits loaded. Review sector assignments before saving.')
 }
 useEffect(()=>{
   if(!edited&&!draft)return;
   const warn=e=>{e.preventDefault();e.returnValue=true};
   window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn)
 },[edited,draft]);
 return <div className={sandbox?"orbit-lab testing":"orbit-lab"}>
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
   <span role="status" className={'ol-state '+(paused?'oc-held':tone==='active'?'active':tone==='hold'?'oc-held':'')}>{state==='Setup needed'?<button className="setup-jump" onClick={()=>go(0)}>Setup needed →</button>:state}</span>
   <div className="ol-tools">
    <button className="mode-switch" onClick={()=>leave(switchMode)} disabled={saving}><FlaskConical size={15}/>{sandbox?'Return to Live':'Test workspace'}</button>
    <Finder {...{tabs,icons,go}}/>
    <button className="ol-refresh" aria-label="Refresh" title="Refresh current data" disabled={saving} onClick={()=>execute(async()=>{setControlError('');await reload(!edited);return edited?'Status refreshed. Your unsaved edits are still open.':'Refreshed from the database'},false)}><RefreshCw/></button>
    {info&&editing&&<button className="ol-primary oc-save" disabled={saving} onClick={keep}>{names[section]}</button>}
    {info&&<button className={paused?'oc-resume':'oc-stop'} disabled={changing||(paused&&!!blocked)} onClick={toggleCampaign}>{paused?<Play/>:<Pause/>}{changing?(paused?'Resuming…':'Pausing…'):paused?'Resume campaign':'Pause campaign'}</button>}
   </div>
   {sandbox&&<div className="testing-line"><b>TEST · {info?.live?'Real mail':'Delivery off'}</b><span>Separate database · Shared senders · Gaps in minutes</span><button onClick={()=>{go(11);setTimeout(()=>{const el=document.querySelector('.test-addresses details');if(el)el.open=true},0)}}>Approved addresses · {info?.approved?.length??'…'}</button></div>}
   {paused&&<div className="oc-hold"><Pause/>New campaign sends and follow-ups are paused. In-flight mail may finish. Manual mail is separate.
    {blocked&&<button onClick={()=>go(+info.review?.queue.uncertain?6:blocked==='Check mailbox health'?4:0)}>{blocked} →</button>}</div>}
   {controlError&&<div role="alert">{controlError}</div>}
 </header>
 {(notice||saving)&&<p className="oc-feedback" role={failed?'alert':'status'}><span>{notice||'Working…'}</span>{!saving&&<button aria-label="Dismiss notice" onClick={()=>message('')}>×</button>}</p>}
 {info?.mailStudio&&[6,8,7].includes(tab)&&<div className="oc-manual"><Send/><b>Manual mail · {info.config.manual_paused?'Paused':info.live?'Enabled':'Delivery off'}</b><span>Separate from the campaign</span>
 <button disabled={saving} onClick={()=>execute(async()=>{await request('manualPause',{paused:!info.config.manual_paused});return info.config.manual_paused?'Manual mail resumed':'Manual mail paused. Campaign settings unchanged.'})}>{info.config.manual_paused?'Resume manual mail':'Pause manual mail'}</button></div>}
 {tab===0&&badTiming&&<p role="alert">Schedule the pause after the start time. <button onClick={()=>go(0)}>Edit timing</button></p>}
 {info&&tab===0&&(!info.config.version_id||missingSetup.length>0)&&<Setup missing={missingSetup} jump={jump} paused={paused}/>}
 {info&&revision!==info.shared.revision&&editing?<p role="alert">Settings changed in another session. <button onClick={()=>{if(window.confirm('Discard local changes and load the latest saved settings?'))reload(true).catch(e=>message(e.message))}}>Reload saved settings</button></p>:info&&(edited||copies.length>0)&&<div className="oc-edited">{edited?'Unsaved changes · '+changed.join(', '):'Saved for Live and Testing · Publish separately'}{!editing&&<button onClick={()=>go(0)}>Review changes →</button>}</div>}
 {sandbox&&editing&&older.some(c=>c.section!=='calendar')&&<button disabled={saving} onClick={restorePrevious}>Recover previous test edits</button>}
 {info&&editing&&<article className="release-strip"><div><strong>Campaign publication</strong><p>Drafts, schedule and holidays are shared. Gaps use minutes in Testing and working days in Live. Publishing applies all open changes here{paused?' while paused.':' and allows automatic sending to eligible contacts.'}</p></div>
 {missingSetup.length||badTiming||!dates.length?<button onClick={()=>missingSetup.length?jump(missingSetup[0]):go(badTiming?0:12)}>{missingSetup.length?'Complete '+missingSetup[0][1]:badTiming?'Check schedule':'Check gaps'}</button>:<button disabled={saving} onClick={save}>Publish campaign</button>}</article>}
 {info&&tab===1&&<div className="oc-edited">{paused?'Campaign paused. Imports will wait.':!info.config.version_id?'Complete setup before sending.':'Eligible contacts enter the saved campaign automatically.'}<button onClick={()=>go(0)}>Review schedule →</button></div>}
 {info&&tab===1&&<article><h3>Sector library · one shared sequence</h3><Sector {...{info,sector,setSector,execute}}/></article>}
 {!info&&editing&&<p role="status">Waiting for saved settings…</p>}
 {info&&tab===12&&<><article><h3>Sequence calendar</h3>
 <p>{sandbox?'Waits start after acceptance. Sending hours, holidays and shared mailbox limits still apply.':'Preview local dates. Holidays and unselected weekdays are skipped.'}</p>
 {!sandbox&&<section><label>Earliest first send<input type="date" disabled={saving} value={first} onChange={e=>setFirst(e.target.value)}/></label>
 </section>}
 {priorHolidays.length>0&&<div className="oc-edited">Earlier test dates · {priorHolidays.join(', ')} <button disabled={saving} onClick={()=>setHolidays([...new Set([...holidays,...priorHolidays])].sort())}>Include previous test dates</button></div>}
 <Holidays {...{holidays,setHolidays,picker,setPicker,text,type,entries,apply,saving}} save={keep} stored={baseline.calendar.holidays} published={info.config.value.holidays||[]}/>
 <h3>Follow-up timing</h3>
 <p>Each gap starts when the mail server accepts the previous email. Publishing recalculates pending steps. Contacts keep their mailbox and version letter, even if you turn that version off for new contacts.</p><p>{sandbox?'0 minutes means the next available slot.':'0 means the same working day, subject to mailbox spacing and available hours.'}</p>
 <button onClick={()=>go(2,'testing')}>Testing mode · minutes →</button>
 <section>{gaps.map((gap,i)=><label key={i}>Follow-up {i+1} · {sandbox?"minutes":"working days"}<input type="number" min="0" max="90" value={gap} onChange={e=>setGaps(gaps.map((v,j)=>i===j?(e.target.value===''?'':Number(e.target.value)):v))}/></label>)}</section>
 {(design.variants||[]).length>0&&<><h3>Timing by version</h3><p>Select a gap to edit it in Drafts. Save drafts to keep version overrides.</p>
 {design.variants.map(v=><div key={v.key} className="olab-days"><strong>{v.key} · {info?.sharedSectors?.find(x=>String(x.id)===String(v.sector))?.name||'Shared audience'}{v.off?' · Existing contacts only':''}</strong>
 {gaps.map((g,i)=><button key={i} onClick={()=>{setStep(i+1);go(2,{version:v.key})}}>Follow-up {i+1} · {v.steps?.[i+1]?.gap??g} {sandbox?'min':'days'}{v.steps?.[i+1]?.gap==null?' (default)':''}</button>)}</div>)}</>}
 {sandbox?<p>Test intervals · {gaps.join(' → ')} minutes</p>:dates.length>0?<div className="olab-days">{dates.map((d,i)=><strong key={i}>{i?'Follow-up '+i:'First email'} · {d}</strong>)}</div>:<p>Select a date, at least one weekday and gaps of 0–90 working days.</p>}</article>
 </>}
 {tab===14&&<ImportIssues file={file} go={go}/>}
 {tab>=4&&![12,14].includes(tab)&&!info&&notice&&<article><h3>Service connection required</h3><p>Mailbox credentials and live records are available only after the secure backend connects.</p></article>}
 {!info&&!notice&&tab===11&&<p role="status">Loading overview…</p>}

 {sandbox&&info&&[11,1].includes(tab)&&<TestRecipients {...{info,execute,saving,go}}/>}
 {info&&tab===11&&<Overview info={info} refresh={refresh} go={go} release={domain=>{
   const reason=window.prompt('Record the provider check and resolution for '+domain+'. Releasing allows pending sends to continue.');
   if(reason)execute(async()=>{await request('release',{domain,reason});return 'Domain hold released'})
 }}/>}

 {info&&tab===4&&<Mailboxes initial={initial} {...{info,execute}}/>}

 {info&&tab===8&&<Composer key={composeId} draft={draft} remember={remember} go={go} initial={initial} {...{info,execute}}/>}
 {info&&tab===10&&<Notifications info={info} go={go}/>}
 {file.error&&<p role="alert">{file.error}</p>}
 {info&&tab===0&&<Schedule {...{settings,update,number,days,setDays,pauseAt,setPauseAt,valid,available,drafts,info,go}}/>}
 {tab===1&&<article><h3>Check a contact list</h3><p>CSV, TSV or first worksheet of an XLSX file. Only Email ID is required. Additional columns can be used in drafts.</p>
 <a download="orbit-contacts.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(Object.keys(aliases).join(',')+'\r\n')}>Download contact headers</a>
 <input type="file" disabled={saving||busy} accept=".csv,.tsv,.xlsx" onChange={e=>{if(e.target.files[0])run({file:e.target.files[0]});e.target.value=""}}/>
 {busy&&<p role="status">Processing list…</p>}
 {file.headers&&<><h3>{file.total.toLocaleString()} source rows</h3>
 <section>{Object.keys(aliases).map(k=><label key={k}>{{F1:'First name',F2:'Last name','Linkdln Link':'LinkedIn URL'}[k]||k}<select disabled={saving||busy} value={file.mapping[k]} onChange={e=>setFile({...file,summary:null,sample:null,allocation:null,mapping:{...file.mapping,[k]:Number(e.target.value)}})}><option value={-1}>Unmapped</option>{file.headers.map((h,i)=><option value={i} key={h}>{h}</option>)}</select></label>)}</section>
 {conflict&&<p role="alert">Select each source column only once.</p>}
 <button className="ol-primary" disabled={saving||busy||conflict||file.mapping['Email ID']<0} onClick={()=>run({mapping:file.mapping})}>Check rows</button></>}
 {file.summary&&<><h3>{file.summary.valid.toLocaleString()} unique contacts</h3>{!!(file.summary.invalid+file.summary.duplicates)&&<button onClick={()=>go(14)}>Review all skipped rows →</button>}<p>All sending times use India Standard Time (IST).</p>
 {['duplicate','invalid'].map(k=><p key={k}>{k==='duplicate'?file.summary.duplicates:file.summary.invalid} {k} rows · {file.summary[k+'Rows'].slice(0,10).join(', ')||'None'}</p>)}
 {info?.safety&&<details><summary>Optional shared consent evidence</summary>
 <p>Use only when every address in this file has the same documented permission. For mixed sources leave blank and record individual consent on Sheet. Missing consent blocks automated mail. Existing permissions and opt-outs are preserved.</p>
 <label>Basis, date, scope and evidence reference<input value={evidence} disabled={saving} maxLength={400} onChange={e=>setEvidence(e.target.value)}/></label></details>}
 {info&&!sector&&<p role="alert">Choose or create a sector above to enable import.</p>}
 {info&&<button className="ol-primary" disabled={saving||!sector||!file.summary.valid||!!(evidence.trim()&&evidence.trim().length<8)} onClick={persist}>Import checked contacts into selected sector</button>}
 <button onClick={()=>go(2)}>Preview draft →</button></>}</article>}
 {info&&tab===15&&<CustomEngine {...{info,execute,saving,refresh,go}}/>}
 {info&&tab===5&&<ContactSheet {...{member,info,execute,go,sector,setSector,views,refresh}}/>}
 {info&&[1,6,7,9,13,15].includes(tab)&&<Records go={go} library={tab===1} views={views} viewId={tab} initial={initial} key={tab===1?'library'+sector:tab} sentOnly={tab===13} priority={tab===15} op={({1:'contacts',6:'queue',7:'inbox',9:'analytics',13:'queue',15:'contacts'})[tab]} {...{info,execute,sector,setSector,refresh}}/>}
 {info&&tab===2&&<DraftStudio initialVersion={initial?.version} testing={initial==='testing'} info={{...info,config:{...info.shared,manual_paused:info.config.manual_paused},sectors:info.sharedSectors}} {...{execute,saving,go,message,settings,update,step,setStep,drafts,setDrafts,rich,setRich,signature,setSignature,footerHtml,setFooter,subject,setSubject,gaps,setGaps,design,setDesign,row,previewSettings:preview,setPreview}}/>}
 {tab===3&&info&&<article><button onClick={()=>go(2,'testing')}>Testing mode · send a real sequence to one address →</button><h3>Daily selection · saved database</h3><SelectionTest/></article>}
 {tab===3&&<article><h3>Test contact allocation</h3><p className="oc-edited">Simulation only · This test never sends mail. The campaign control above applies to live automation.</p><section><label>Simulated mailboxes<input type="number" disabled={busy} min="1" max="1000" value={simulatedBoxes} onChange={e=>{setSimulation(e.target.value===''?'':Number(e.target.value));setFile(f=>({...f,allocation:null}))}}/></label><button disabled={busy} onClick={()=>{setSimulation(null);setFile(f=>({...f,allocation:null}))}}>Reset to {boxes} mailboxes</button></section><p>Rotates through test mailboxes in file order. A company can use each sender once. This preview covers the current file only.</p>
 {!file.summary?.valid?<button onClick={()=>go(1)}>Check a contact list</button>:<button className="ol-primary" disabled={!valid||busy||!Number.isInteger(simulatedBoxes)||simulatedBoxes<1||simulatedBoxes>1000} onClick={()=>run({plan:Array.from({length:simulatedBoxes},(_,i)=>({id:i+1,room:Math.min(fresh,available)}))})}>Prepare test queue</button>}
 {file.allocation&&<><h3>{file.allocation.count.toLocaleString()} selected · {file.allocation.deferred} deferred by company · {file.summary.valid-file.allocation.count-file.allocation.deferred} outside capacity</h3><p>First 25 assignments</p><table className="oc-cards"><thead><tr>{['Email','Company','Time zone','Mailbox'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{file.allocation.examples.map(r=><tr key={r[0]}>{r.map((v,i)=><td data-label={['Email','Company','Time zone','Mailbox'][i]} key={i}>{v}</td>)}</tr>)}</tbody></table></>}</article>}
 </main></div>;
}
