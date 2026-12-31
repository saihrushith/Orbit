import React,{useEffect,useState} from 'react';
import {CalendarClock,Send,RotateCw} from 'lucide-react';
import {addWorkingDays} from '../../lib/outreachAutomation';
import {stepLabel,istToday} from '../../lib/outreachCustom';
import {request} from './Panels';
import {sandbox} from './environment';
import './CustomEngine.css';

const ist=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});
const stamp=x=>x?ist.format(new Date(x)):'—';
const empty={search:'',step:'',sector:'',last:''};
function normalSlot(row,v){
 if(!v.settings?.startAt)return 'Awaiting publication';
 const t=new Date(Math.max(Date.now(),Date.parse(v.settings.startAt+'+05:30'),Date.parse(row.due_at||0))+19800000);
 const clock=()=>t.toISOString().slice(11,16);
 const date=()=>t.toISOString().slice(0,10);
 while(clock()>=v.settings.end||!v.days.includes((t.getUTCDay()+6)%7)||v.holidays.includes(date())){
   t.setUTCDate(t.getUTCDate()+1);t.setUTCHours(0,0,0,0)
 }
 return stamp(date()+'T'+(clock()<v.settings.start?v.settings.start:clock())+'+05:30')
}
function nextSteps(items,value,when){
 const groups=new Map();
 if(!value.days?.length||!when)return [];
 const calendar={weekdays:value.days.map(d=>(d+1)%7),holidays:value.holidays};
 for(const c of items){
   const key=[c.sector,c.step,c.gap].join(':');
   if(!groups.has(key)){
     const next=c.gap==null?'Sequence ends':c.gap==='varies'?'Next gap depends on assigned version':
       stepLabel(c.step+1)+(sandbox?' after '+c.gap+' min':' due '+addWorkingDays(when,c.gap,calendar));
     groups.set(key,{key,count:0,label:(c.sector||'Shared')+' · '+stepLabel(c.step)+' → '+next})
   }
   groups.get(key).count++
 }
 return [...groups.values()]
}
export default function CustomEngine({info,execute,saving,refresh,go}){
 const [filter,setFilter]=useState(empty),[result,setResult]=useState(null),[error,fail]=useState('');
 const [jobs,history]=useState([]),[historyError,warn]=useState(false);
 const [selected,pick]=useState([]),[amount,setAmount]=useState(20),[page,turn]=useState(0);
 const [extra,add]=useState(true),[later,schedule]=useState(false),[when,time]=useState('');
 const [cursors,move]=useState([]),[reload,retry]=useState(0);
 const cfg=info.config;
 const update=patch=>{setFilter({...filter,...patch});move([]);turn(0);pick([]);setResult(null)};
 useEffect(()=>{
   let active=true;
   const timer=setTimeout(()=>{
     request('batchCandidates',{filter:{...filter,after:cursors.at(-1)}}).then(data=>{
       if(active){setResult(data);fail('')}
     }).catch(e=>{if(active)fail(e.message)})
   },200);
   return ()=>{active=false;clearTimeout(timer)}
 },[filter,cursors,reload]);
 useEffect(()=>{
   let active=true;
   request('batchHistory').then(rows=>{if(active){history(rows);warn(false)}}).catch(()=>{if(active)warn(true)});
   return ()=>{active=false}
 },[refresh,reload]);
 const rows=result?.rows||[];
 const chosen=rows.filter(c=>selected.includes(c.id));
 const forecast=nextSteps(chosen,cfg.value,later?when.slice(0,10):istToday());
 const first=chosen.filter(c=>!c.step).length;
 const stale=result&&result.revision!==cfg.revision;
 function reset(){update({});retry(n=>n+1)}
 function submit(){
   const id=crypto.randomUUID();
   if(!window.confirm('Queue '+chosen.length+' real '+(sandbox?'test ':'')+'emails '+(later?'from '+when.replace('T',' ')+' IST':'now')+'? This bypasses normal campaign hours, holidays and follow-up waits.'))return;
   execute(async()=>{
     const r=await request('batchQueue',{id,revision:result.revision,items:chosen.map(({id,email,step})=>({id,email,step})),extra,when:later?when:null});
     reset();return r.count+' emails queued. Track this batch in Queue and history.'
   })
 }
 function cancel(id){
   if(!window.confirm('Cancel the waiting part of this batch? Contacts return to normal automation and may still receive due mail. Use Stop on Sheet to stop a contact completely.'))return;
   execute(async()=>{const r=await request('batchCancel',{id});reset();return r.count+' returned to normal automation.'})
 }
 return <div className="batch-editor">
 <article><div className="ol-line"><h3>Custom engine</h3><button disabled={saving} onClick={reset}><RotateCw/> Refresh candidates</button></div>
 <p>Bring forward each contact’s next email, even outside hours, on holidays or before a gap ends. Times use IST. Only eligible contacts with consent appear. {sandbox?'Testing requires approved addresses.':''}</p>
 {!cfg.version_id?<button onClick={()=>go(0)}>Publish a campaign to enable scheduling →</button>:cfg.paused?<strong>Campaign paused · Batches will wait for resume</strong>:null}
 <section><label>Search<input type="search" placeholder="Name, company or email" value={filter.search} onChange={e=>update({search:e.target.value})}/></label>
 <label>Sector<select value={filter.sector} onChange={e=>update({sector:e.target.value})}><option value="">All sectors</option>{info.sectors.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>Next email<select value={filter.step} onChange={e=>update({step:e.target.value})}><option value="">All steps</option>{(cfg.value.drafts||['','','','']).map((_,i)=><option key={i} value={i}>{stepLabel(i)}</option>)}</select></label>
 <label>Last email sent · IST<input type="date" value={filter.last} onChange={e=>update({last:e.target.value})}/></label><button onClick={()=>update(empty)}>Clear filters</button></section>
 <div className="batch-actions"><strong>{result?rows.length+(result.more?'+':'')+' eligible in this group':'Checking eligibility…'}</strong>
 <input type="number" aria-label="Number to pick" min="1" max="1000" value={amount} onChange={e=>setAmount(e.target.value)}/>
 <button disabled={!rows.length||!Number.isInteger(+amount)||amount<1||amount>1000} onClick={()=>{pick(rows.slice(0,+amount).map(c=>c.id));turn(0)}}>Pick first {Math.min(+amount,rows.length)}</button>
 <button disabled={!rows.length} onClick={()=>pick(rows.map(c=>c.id))}>Select group</button>
 <button disabled={!selected.length} onClick={()=>pick([])}>Clear selection</button></div>
 {error&&<p role="alert">{error}</p>}
 {stale&&<p role="alert">The campaign changed. Refresh candidates before queuing.</p>}
 {rows.length>0?<><div className="batch-table"><table><thead><tr>{['Contact','Sector','Next email','Sending mailbox','Last sent','Normal window from'].map(t=><th key={t}>{t}</th>)}</tr></thead>
 <tbody>{rows.slice(page*50,page*50+50).map(c=>{
 const on=selected.includes(c.id);
 const toggle=()=>pick(prev=>on?prev.filter(id=>id!==c.id):[...prev,c.id]);
 return <tr key={c.id} aria-selected={on} onClick={toggle}><td><input type="checkbox" aria-label={'Select '+c.email} checked={on} onClick={e=>e.stopPropagation()} onChange={toggle}/> {c.email}<small>{[c.name,c.company].filter(Boolean).join(' · ')}</small></td><td>{c.sector||'Shared'}</td><td>{stepLabel(c.step)}</td><td>{c.sender||'Assign on queue'}</td><td>{stamp(c.last_sent)}</td><td>{normalSlot(c,cfg.value)}</td></tr>
 })}</tbody></table></div>
 <div className="batch-actions"><button disabled={!page} onClick={()=>turn(page-1)}>Previous page</button>Page {page+1} of {Math.ceil(rows.length/50)}
 <button disabled={(page+1)*50>=rows.length} onClick={()=>turn(page+1)}>Next page</button>
 {(cursors.length>0||result.more)&&<><button disabled={!cursors.length} onClick={()=>{setResult(null);pick([]);turn(0);move(cursors.slice(0,-1))}}>Previous group</button>
 <button disabled={!result.more} onClick={()=>{setResult(null);pick([]);turn(0);move([...cursors,rows.at(-1).id])}}>Next 1,000</button></>}</div>
 <small>Normal windows are estimates before pauses, capacity and mailbox spacing. Filtering or changing groups clears the selection.</small></>:result&&<p>No matching contacts. Check consent, approval, exclusions and existing batches.</p>}
 </article>
 <article className="batch-send"><div className="ol-line"><h3>{chosen.length} selected · {first} first emails · {chosen.length-first} follow-ups</h3>
 <div className="olab-days"><button aria-pressed={!later} onClick={()=>schedule(false)}>Now</button><button aria-pressed={later} onClick={()=>schedule(true)}><CalendarClock/> Schedule</button></div></div>
 {later&&<label>Start from · IST · next 60 days<input type="datetime-local" value={when} onChange={e=>time(e.target.value)}/></label>}
 <label><input type="checkbox" checked={extra} onChange={e=>add(e.target.checked)}/> Count first emails on top of the normal fresh quota</label>
 {forecast.length>0&&<details open><summary>After this batch · estimated from the selected send date</summary>
 {forecast.map(g=><p key={g.key}>{g.count} × {g.label}</p>)}<small>Actual gaps start on acceptance. Zero waits for the next available slot.</small></details>}
 <p>Custom batches take priority over ordinary campaign mail. Campaign pause, launch time, sender spacing, total mailbox limits and domain limits still apply.</p>
 <button className="ol-primary" disabled={saving||!chosen.length||!cfg.version_id||stale||info.stale||(later&&!when)} onClick={submit}><Send/> {later?'Schedule':'Queue now'} · {chosen.length} emails</button></article>
 <article><h3>Queue and history · last 30 batches</h3>
 {historyError?<p role="alert">History unavailable. Refresh before submitting again.</p>:!jobs.length?<p>No custom batches yet.</p>:<div className="batch-table"><table><thead><tr>{['From · IST','By','Steps','Total','Waiting','Sending','Accepted','Failed','Uncertain','Cancelled','Action'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
 {jobs.map(j=><tr key={j.id}><td>{stamp(j.send_at)}</td><td>{j.actor}</td><td>{stepLabel(j.first_step)}{j.last_step!==j.first_step?' to '+stepLabel(j.last_step):''}<small>{j.extra?'Extra first emails':'Counts toward quota'}</small></td>
 {['total','waiting','sending','sent','failed','uncertain','cancelled'].map(k=><td key={k}>{j[k]}</td>)}<td>{j.waiting>0&&<button disabled={saving} onClick={()=>cancel(j.id)}>Cancel waiting</button>}</td></tr>)}
 </tbody></table></div>}</article></div>
}
