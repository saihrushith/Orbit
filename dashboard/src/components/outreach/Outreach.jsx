import React,{useState,useRef,useEffect} from 'react';
import {ArrowLeft,Mail,Users,CalendarDays,FileText,FlaskConical} from 'lucide-react';
import {aliases,capacity,render,timeline} from './planner';
import './Outreach.css';

const tabs=['Schedule','Contacts','Drafts','Test queue'];
const icons=[CalendarDays,Users,FileText,FlaskConical];
const sample={F1:'Alex',F2:'Lee','Company Name':'Example Health'};
export default function Outreach({onSwitchPortal,onLogout}){
 const [tab,setTab]=useState(0);
 const [settings,setSettings]=useState({boxes:100,fresh:30,start:'09:00',end:'17:00',min:300,max:304,limit:100});
 const [days,setDays]=useState([0,1,2,3,4]);
 const [drafts,setDrafts]=useState(['','','']);
 const [first,setFirst]=useState('');
 const [holidays,setHolidays]=useState([]);
 const [gaps,setGaps]=useState([1,1]);
 const dates=timeline(first,days,holidays,gaps);
 const [subject,setSubject]=useState('');
 const [sender,setSender]=useState('Rahul');
 const [signature,setSignature]=useState('Regards,\n{Sender Name}\nOrbit Migration Advisory');
 const [step,setStep]=useState(0);
 const [file,setFile]=useState({});
 const [busy,setBusy]=useState(false);
 const worker=useRef();
 useEffect(()=>()=>worker.current?.terminate(),[]);
 const {start,end,boxes,fresh,min,max,limit}=settings;
 const slots=capacity(start,end,max);
 const valid=!!start && !!end && slots>0 && days.length>0 && min>0 && max>=min && boxes>=1 && boxes<=1000 && limit>0 && fresh>=0 && [boxes,fresh,min,max,limit].every(Number.isSafeInteger);
 const demand=fresh*drafts.length;
 const available=Math.min(limit,slots);
 const remaining=available-demand;
 function update(patch){
   setSettings(s=>({...s,...patch}));
   setFile(f=>({...f,allocation:null}));
 }
 function number(key,label){
  return <label>{label}<input type="number" min={key==='fresh'?0:1} value={settings[key]} onChange={e=>update({[key]:e.target.value===''?'':Number(e.target.value)})}/></label>;
 }
 function run(data){
   if(data.file){
    worker.current?.terminate();
    const w=new Worker(new URL('./import.worker.js',import.meta.url),{type:'module'});
    worker.current=w;
    setFile({});
    w.onmessage=({data})=>{setBusy(false);setFile(f=>({...f,error:null,...data}));};
    w.onerror=()=>{setBusy(false);setFile({error:'Could not read the file. Try a CSV export.'});};
   }
   setBusy(true);worker.current.postMessage(data);
 }
 const row=file.sample||sample;
 return <div className="orbit-lab">
 <aside><button onClick={onSwitchPortal}><ArrowLeft size={16}/> All workspaces</button>
 <h2><Mail/> Orbit Outreach</h2>
 {tabs.map((name,i)=>{const Icon=icons[i];return <button key={name} aria-pressed={tab===i} onClick={()=>setTab(i)}><Icon size={18}/>{name}</button>})}
 <button onClick={onLogout}>Sign out</button></aside>
 <main><header><h1>{tabs[tab]}</h1><strong>Test mode · Delivery off</strong></header>
 <p>Local preview only. Closing or refreshing this page clears all data and settings.</p>
 {file.error&&<p role="alert">{file.error}</p>}
 {tab===0&&<>
 <section className="olab-stats">{[['Fresh per day',fresh*boxes],['At full sequence',demand*boxes],['Slots per mailbox',available],['Spare slots per mailbox',remaining]].map(([label,value])=><article key={label}>{label}<b>{valid?value.toLocaleString():'—'}</b></article>)}</section>
 <article><h3>Recipient hours</h3><p>Each window uses local Australian time. Sydney is the fallback for unknown states.</p>
 <div className="olab-days">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,i)=><button key={d} aria-pressed={days.includes(i)} onClick={()=>{update({});setDays(days.includes(i)?days.filter(n=>n!==i):[...days,i])}}>{d}</button>)}</div>
 <section>{['start','end'].map(k=><label key={k}>{k==='start'?'Start':'End'}<input type="time" value={settings[k]} onChange={e=>update({[k]:e.target.value})}/></label>)}
 {number('min','Minimum gap (seconds)')}{number('max','Maximum gap (seconds)')}</section></article>
 <article><h3>Sequence calendar</h3>
 <p>Preview one recipient’s local dates, assuming every step sends on its due date. Holidays and unselected weekdays are skipped.</p>
 <section><label>Earliest first send<input type="date" value={first} onChange={e=>setFirst(e.target.value)}/></label>
 <label>Exclude a holiday<input type="date" onChange={e=>{const d=e.target.value;if(d&&!holidays.includes(d))setHolidays([...holidays,d].sort());e.target.value=''}}/></label></section>
 <div className="olab-days">{holidays.map(h=><button key={h} onClick={()=>setHolidays(holidays.filter(x=>x!==h))}>{h} ×</button>)}</div>
 <section>{gaps.map((gap,i)=><label key={i}>Follow-up {i+1} · working days<input type="number" min="1" max="90" value={gap} onChange={e=>setGaps(gaps.map((v,j)=>i===j?(e.target.value===''?'':Number(e.target.value)):v))}/></label>)}</section>
 {dates.length>0?<div className="olab-days">{dates.map((d,i)=><strong key={d}>{i?'F'+i:'First'} · {d}</strong>)}</div>:<p>Select a date, at least one weekday and gaps of 1–90 working days.</p>}</article>
 <article><h3>Daily capacity</h3><section>{number('boxes','Test mailboxes')}{number('fresh','Fresh per mailbox')}{number('limit','Total per mailbox')}</section>
 <p>Estimate for one local window with every contact eligible for all {drafts.length} messages. Uses the longest interval and excludes manual mail and delays.</p>
 <p role="status">{!valid?'Check the hours, days and whole-number settings.':remaining<0?'Short by '+(-remaining)+' slots per mailbox. Sustainable fresh count is '+Math.floor(available/drafts.length)+'.':'The sequence fits this window.'}</p>
 <button onClick={()=>setTab(1)}>Review contacts →</button></article></>}
 {tab===1&&<article><h3>Check a contact list</h3><p>CSV, TSV or first worksheet of an XLSX file. Only Email ID is required. Additional columns can be used in drafts.</p>
 <input type="file" disabled={busy} accept=".csv,.tsv,.xlsx" onChange={e=>{if(e.target.files[0])run({file:e.target.files[0]})}}/>
 {busy&&<p role="status">Processing list…</p>}
 {file.headers&&<><h3>{file.total.toLocaleString()} source rows</h3>
 <section>{Object.keys(aliases).map(k=><label key={k}>{k}<select disabled={busy} value={file.mapping[k]} onChange={e=>setFile({...file,summary:null,sample:null,allocation:null,mapping:{...file.mapping,[k]:Number(e.target.value)}})}><option value={-1}>Unmapped</option>{file.headers.map((h,i)=><option value={i} key={h}>{h}</option>)}</select></label>)}</section>
 <button disabled={busy||file.mapping['Email ID']<0} onClick={()=>run({mapping:file.mapping})}>Check rows</button></>}
 {file.summary&&<><h3>{file.summary.valid.toLocaleString()} unique contacts</h3><p>{file.summary.fallback} using Sydney fallback</p>
 {['duplicate','invalid'].map(k=><p key={k}>{k==='duplicate'?file.summary.duplicates:file.summary.invalid} {k} rows · {file.summary[k+'Rows'].join(', ')||'None'}</p>)}
 <button onClick={()=>setTab(2)}>Preview draft →</button></>}</article>}
 {tab===2&&<><article><h3>Universal sequence</h3><div className="olab-days">{drafts.map((_,i)=><button key={i} aria-pressed={step===i} onClick={()=>setStep(i)}>{i?'Follow-up '+i:'Initial email'}</button>)}<button onClick={()=>{setGaps([...gaps,1]);setDrafts([...drafts,'']);setStep(drafts.length)}}>+ Follow-up</button></div>
 {step>0&&<button onClick={()=>{setGaps(gaps.filter((_,i)=>i!==step-1));setDrafts(drafts.filter((_,i)=>i!==step));setStep(step-1)}}>Remove follow-up {step}</button>}
 <label>Thread subject<input value={subject} onChange={e=>setSubject(e.target.value)}/></label>
 <label>Plain text<textarea rows={7} placeholder="Hi {F1}," value={drafts[step]} onChange={e=>setDrafts(drafts.map((s,i)=>i===step?e.target.value:s))}/></label>
 <p>Use braces around a column name. Missing values appear blank.</p>
 <section><label>Preview sender<input value={sender} onChange={e=>setSender(e.target.value)}/></label><label>Shared signature<textarea rows={4} value={signature} onChange={e=>setSignature(e.target.value)}/></label></section></article>
 <article><h3>{file.sample?'First contact':'Sample contact'}</h3><b>{step?'Re: ':''}{render(subject,row)}</b><pre>{render(drafts[step],row)}{'\n\n'}{render(signature,{...row,'Sender Name':sender})}</pre></article></>}
 {tab===3&&<article><h3>Fresh contact allocation</h3><p>Rotates through test mailboxes in file order. A company can use each sender once. This preview covers the current file only.</p>
 {!file.summary?.valid?<button onClick={()=>setTab(1)}>Check a contact list</button>:<button disabled={!valid||busy} onClick={()=>run({plan:Array.from({length:boxes},(_,i)=>({id:i+1,room:Math.min(fresh,available)}))})}>Prepare test queue</button>}
 {file.allocation&&<><h3>{file.allocation.count.toLocaleString()} selected · {file.allocation.deferred} deferred by company · {file.summary.valid-file.allocation.count-file.allocation.deferred} outside capacity</h3><p>First 25 assignments</p><table><thead><tr>{['Email','Company','Zone','Mailbox'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{file.allocation.examples.map(r=><tr key={r[0]}>{r.map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></>}</article>}
 </main></div>;
}
