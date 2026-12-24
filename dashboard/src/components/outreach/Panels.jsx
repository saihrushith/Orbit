import React,{useEffect,useState,useRef} from 'react';
import {getAccessToken} from '../../lib/dbClient';
export async function request(op,args={}){
 const response=await fetch('/api/db',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await getAccessToken()},body:JSON.stringify({outreach:{...args,op}})});
 const result=await response.json();
 if(!response.ok)throw Error(result.error?.message||result.error||'Request failed');
 return result.data
}
const fmt=value=>value?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
export function Sector({info,sector,setSector,execute}){
 const [name,setName]=useState('');
 return <section><label>Sector<select value={sector} onChange={e=>setSector(e.target.value)}><option value="">All sectors</option>{info.sectors.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>New sector<input value={name} onChange={e=>setName(e.target.value)}/></label>
 <button disabled={!name.trim()} onClick={()=>execute(async()=>{const s=await request('sector',{name});setSector(s.id);setName('');return 'Sector created'})}>Add sector</button></section>
}
export function Mailboxes({info,execute}){
 const [fields,setFields]=useState({address:'',name:'',password:''}),[headers,setHeaders]=useState([]),[map,setMap]=useState({}),[ids,setIds]=useState([]),[progress,setProgress]=useState('');
 const w=useRef();
 useEffect(()=>()=>w.current?.terminate(),[]);
 function connect(accounts){
   execute(async()=>{
    let done=0;const failed=[];
    for(const record of accounts){
     setProgress('Testing '+(done+1)+' / '+accounts.length);
     try{await request('box',record)}catch{failed.push(record.address||'missing email')}
     record.password='';done++
    }
    setFields({address:'',name:'',password:''});setHeaders([]);setProgress('');
    return (done-failed.length)+' verified. '+(failed.length?'Check '+failed.join(', '):'New accounts start disabled.')
   })
 }
 function upload(file){
   if(!file)return;
   w.current?.terminate();setHeaders([]);
   w.current=new Worker(new URL('./import.worker.js',import.meta.url),{type:'module'});
   w.current.onmessage=({data})=>{
    if(data.error){setProgress(data.error);return}
    if(data.accounts){w.current.terminate();connect(data.accounts);return}
    setHeaders(data.headers);
    setMap(Object.fromEntries(Object.entries({address:/^e-?mail( id| address)?$|^address$/i,name:/^(sender |display |full )?name$/i,password:/password/i}).map(([k,re])=>[k,data.headers.findIndex(x=>re.test(x))])))
   };
   w.current.postMessage({file,mailboxes:true});
 }
 return <><article><h3>Connect Hostinger accounts</h3><p>Verify SMTP and IMAP without sending a message. Only use a private file with Email, Name and Password. Delete the plaintext file after setup.</p>
 <section>{Object.keys(fields).map(key=><label key={key}>{key}<input type={key==='password'?'password':'text'} autoComplete="off" value={fields[key]} onChange={e=>setFields({...fields,[key]:e.target.value})}/></label>)}</section>
 <button disabled={!Object.values(fields).every(Boolean)} onClick={()=>connect([{...fields}])}>Verify account</button>
 <a download="orbit-mailboxes.csv" href="data:text/csv;charset=utf-8,Email%2CName%2CPassword%0D%0A">Download mailbox headers</a>
 <label>Bulk connection<input type="file" accept=".csv,.xlsx,.tsv" onChange={e=>upload(e.target.files[0])}/></label>
 {headers.length>0&&<><section>{Object.keys(map).map(k=><label key={k}>{k}<select value={map[k]} onChange={e=>setMap({...map,[k]:Number(e.target.value)})}><option value={-1}>Choose column</option>{headers.map((h,i)=><option key={h} value={i}>{h}</option>)}</select></label>)}</section>
 <button disabled={Object.values(map).includes(-1)||new Set(Object.values(map)).size!==3} onClick={()=>w.current.postMessage({boxMap:map})}>Verify mapped accounts</button></>}<p>{progress}</p></article>
 <article><div className="olab-days"><button onClick={()=>setIds(ids.length?[]:info.boxes.map(b=>b.id))}>{ids.length?'Clear selection':'Select all'}</button>
 {[true,false].map(enabled=><button key={String(enabled)} disabled={!ids.length} onClick={()=>execute(async()=>{await request('enable',{ids,enabled});setIds([]);return 'Accounts updated'})}>{enabled?'Enable':'Disable'} selected</button>)}</div>
 <table><thead><tr><th>Mailbox</th><th>Status</th><th>Last sync · IST</th></tr></thead><tbody>{info.boxes.map(b=><tr key={b.id}><td><label><input type="checkbox" checked={ids.includes(b.id)} onChange={e=>setIds(e.target.checked?[...ids,b.id]:ids.filter(x=>x!==b.id))}/>{b.address}</label></td><td>{b.issue||(b.enabled?'Enabled':'Disabled')}</td><td>{fmt(b.checked_at)}</td></tr>)}</tbody></table></article></>
}
function Box({info,value,change,all}){
 return <label>Mailbox<select value={value||''} onChange={e=>change(e.target.value)}><option value="">{all?'All accounts':'Choose sender'}</option>{info.boxes.filter(b=>all||b.enabled).map(b=><option value={b.id} key={b.id}>{b.address}</option>)}</select></label>
}
export function Composer({parent,info,execute}){
 const [form,set]=useState({});
 const field=(key,label,type='text')=><label>{label}<input type={type} value={form[key]||''} onChange={e=>set({...form,[key]:e.target.value})}/></label>;
 return <article><h3>{parent?'Reply from '+parent.address:'New email'}</h3>
 {parent?<p>To {parent.sender} · {parent.subject}</p>:<><Box info={info} value={form.box} change={box=>set({...form,box})}/>{field('to','To','email')}{field('subject','Subject')}</>}
 <section>{field('cc','Cc')}{field('bcc','Bcc')}{field('when','Schedule · IST','datetime-local')}</section>
 <label>Plain text message<textarea rows={8} value={form.body||''} onChange={e=>set({...form,body:e.target.value})}/></label>
 <p>Manual messages share mailbox spacing, pause and daily limits. Scheduled times use IST. Replies preserve line breaks and use the original sender.</p>
 <button disabled={!form.body?.trim()||!info.live||info.config.paused} onClick={()=>execute(async()=>{await request('manual',{...form,...(parent?{box:parent.mailbox_id,uid:parent.uid,validity:parent.uid_validity}:{})});set({});return 'Queued'})}>Queue {parent?'reply':'message'}</button></article>
}
export function Overview({info,refresh,go}){
 const [report,set]=useState(),[error,fail]=useState('');
 useEffect(()=>{let done=false;request('overview').then(d=>{if(!done)set(d)}).catch(e=>fail(e.message));return ()=>{done=true}},[refresh]);
 if(!report)return <p>{error||'Loading report…'}</p>;
 const {stats:s,trend}=report,peak=Math.max(1,...trend.map(d=>Number(d.sent)));
 const boxes=info.boxes.filter(b=>b.enabled);
 return <><article className="olab-hero"><h3>Orbit Migration Advisory</h3><b>{(+s.fresh + +s.followups + +s.manual).toLocaleString()} messages accepted today</b>
 <p>{s.fresh} first emails · {s.followups} follow-ups · {s.manual} manual · India time</p>
 <div className="olab-days"><button onClick={()=>go(6)}>Review queue</button><button onClick={()=>go(7)}>Open inbox</button></div></article>
 <section className="olab-stats">{[['Contacts',s.contacts],['Campaign queue',s.pending],['Incoming today',s.incoming],['Enabled accounts',boxes.length]].map(([name,n])=><article key={name}>{name}<b>{Number(n).toLocaleString()}</b></article>)}</section>
 <article><h3>Daily sends · last 14 days</h3><div className="olab-chart">{trend.map(d=><div key={d.label}><small>{d.sent}</small><i style={{height:Math.max(2,128*d.sent/peak)}}/><small>{d.label}</small></div>)}</div></article>
 <article><h3>Needs attention</h3><p>{s.uncertain} uncertain sends · {boxes.filter(b=>b.issue).length} accounts with sync issues · {s.suppressed} suppressed addresses</p>
 <button onClick={()=>go(10)}>View notifications</button></article></>
}
function HistoryPanel({parent}){
 const [messages,set]=useState([]),[error,fail]=useState('');
 useEffect(()=>{let done=false;request('history',{address:parent.sender,box:parent.mailbox_id}).then(d=>{if(!done)set(d)}).catch(e=>fail(e.message));return ()=>{done=true}},[parent]);
 return <article><h3>Recent correspondence · {parent.sender}</h3>{error&&<p>{error}</p>}{messages.map((m,i)=><details key={i}><summary>{fmt(m.stamp)} · {m.kind} · {m.subject}</summary><pre>{m.body}</pre></details>)}</article>
}
export function Records({op,info,execute,sector,setSector,refresh,sentOnly,priority}){
 const [when,schedule]=useState('');
 const [filter,set]=useState({state:sentOnly?'accepted':'',month:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'}).slice(0,7),offset:0}),[data,setData]=useState(null),[error,fail]=useState(''),[parent,select]=useState(null),[chosen,choose]=useState([]);
 function patch(x){set({...filter,offset:0,...x});select(null);choose([]);setData(null)}
 useEffect(()=>{
   let cancelled=false;
   const timer=setTimeout(()=>request(op,{...filter,sector}).then(rows=>{if(!cancelled){setData(rows);fail('')}}).catch(e=>{if(!cancelled)fail(e.message)}),180);
   return ()=>{cancelled=true;clearTimeout(timer)}
 },[op,filter,sector,refresh]);
 const metrics=['fresh','followups','manual','incoming','contacts'];
 const total=k=>data?.reduce((n,r)=>n+Number(r[k]),0)||0;
 return <><article>
 {op==='contacts'&&<><Sector {...{info,sector,execute}} setSector={s=>{setSector(s);patch({})}}/><label>Find email<input value={filter.search||''} onChange={e=>patch({search:e.target.value})}/></label>
 <div className="olab-days"><button onClick={()=>choose(chosen.length?[]:data?.map(c=>c.email)||[])}>Toggle page</button>
 <button disabled={!chosen.length} onClick={()=>{if(window.confirm('Stop future outreach to '+chosen.length+' contacts?'))execute(async()=>{await request('stop',{emails:chosen});patch({});return 'Contacts suppressed'})}}>Stop selected</button></div><details open={priority}><summary>Custom queue · prioritise selected contacts</summary><p>Prioritise these rows at the next 00:30 IST selection after the chosen time. The same fresh limit, contact exclusions and mailbox rules apply. Existing assignments stay unchanged.</p><label>Eligible from · IST<input type="datetime-local" value={when} onChange={e=>schedule(e.target.value)}/></label><div className="olab-days">{[false,true].map(clear=><button key={String(clear)} disabled={!chosen.length} onClick={()=>execute(async()=>{const r=await request("priority",{clear,when,ids:data.filter(c=>chosen.includes(c.email)).map(c=>c.id)});patch({});return r.count+" eligible contacts updated"})}>{clear?"Clear priority":"Prioritise selected"}</button>)}</div></details></>}
 {op==='analytics'&&<><label>Reporting month · IST<input type="month" value={filter.month} onChange={e=>patch({month:e.target.value})}/></label>
 <section className="olab-stats">{metrics.map(k=><article key={k}>{k==='contacts'?'Matched senders per inbox':k}<b>{total(k).toLocaleString()}</b></article>)}</section>
 <p>Outbound totals count SMTP acceptance. Incoming includes delivery notices.</p></>}
 {op==='queue'&&!sentOnly&&<label>Delivery status<select onChange={e=>patch({state:e.target.value})}>{['','pending','claimed','accepted','uncertain','cancelled','failed'].map(s=><option key={s} value={s}>{s||'All'}</option>)}</select></label>}
 {op==='inbox'&&<Box all info={info} value={filter.box} change={box=>patch({box})}/>}
 {error&&<p role="alert">{error}</p>}
 {!data?<p>Loading…</p>:!data.length?<p>No matching records</p>:<table><thead><tr>{({contacts:['Contact','Website','Timezone','Mailbox','Status'],queue:['Mailbox','Recipient','Step','Status','Time · IST'],analytics:['Account',...metrics],inbox:['From','To mailbox','Subject','Received · IST']})[op].map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{data.map((r,i)=><tr key={i}>
 {op==='contacts'&&<><td><label><input type="checkbox" checked={chosen.includes(r.email)} onChange={e=>choose(e.target.checked?[...chosen,r.email]:chosen.filter(x=>x!==r.email))}/>{r.email}</label><details><summary>Sheet fields</summary>{Object.entries(r.fields).map(([k,v])=><p key={k}>{k} · {String(v)}</p>)}</details></td><td>{r.company_key}</td><td>{r.zone}</td><td>{r.address||'—'}</td><td>{r.reason||(r.priority_after&&!r.address?'Priority · '+fmt(r.priority_after):'Active')}</td></>}
 {op==='queue'&&<><td>{r.address}</td><td><button onClick={()=>select({sender:r.email,mailbox_id:r.mailbox_id})}>{r.email}</button></td><td>{r.step===-1?'Manual':r.step?'F'+r.step:'First'}</td><td>{r.state} {r.detail}{r.state==='pending'&&r.step===-1&&<button onClick={()=>execute(async()=>{await request('cancel',{messageId:r.message_id});return 'Message cancelled'})}>Cancel</button>}</td><td>{fmt(r.accepted_at||r.due_at)}</td></>}
 {op==='analytics'&&<><td>{r.address}</td>{metrics.map(k=><td key={k}>{r[k]||0}<meter value={Number(r[k])} max={total(k)||1}/></td>)}</>}
 {op==='inbox'&&<><td>{r.sender}</td><td>{r.address}</td><td><button onClick={()=>select(r)}>{r.subject}</button></td><td>{fmt(r.received_at)}</td></>}
 </tr>)}</tbody></table>}
 {op!=='analytics'&&<div className="olab-days"><button disabled={!filter.offset} onClick={()=>patch({offset:filter.offset-50})}>Previous</button>Page {filter.offset/50+1}<button disabled={data?.length!==50} onClick={()=>patch({offset:filter.offset+50})}>Next</button></div>}
 </article>
 {parent&&<HistoryPanel parent={parent}/>}{parent&&op==='inbox'&&<><article><h3>{parent.subject}</h3><pre>{parent.body_text}</pre></article><Composer key={[parent.mailbox_id,parent.uid_validity,parent.uid].join('-')} {...{parent,info,execute}}/></>}</>
}
