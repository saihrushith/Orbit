import {emailDocument} from './emailDocument';
import {aliases,detect,review} from './planner';
import React,{useEffect,useState,useMemo} from 'react';
import {Download,Paperclip} from 'lucide-react';
import {request} from './Panels';

export function DownloadRows({rows,name}){
 const [busy,set]=useState(false),[error,fail]=useState('');
 async function download(){
  set(true);fail('');
  try{
   const Excel=(await import('exceljs')).default,book=new Excel.Workbook(),sheet=book.addWorksheet(name);
   const headers=[...new Set(rows.flatMap(row=>Object.keys(row)))];
   sheet.addRow(headers);sheet.getRow(1).font={bold:true};
   for(const row of rows)sheet.addRow(headers.map(k=>typeof row[k]==='number'?row[k]:String(row[k]??'').slice(0,32767)));
   sheet.views=[{state:'frozen',ySplit:1}];sheet.columns.forEach(c=>c.width=24);
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));link.download='Orbit-'+name+'.xlsx';link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }catch{fail('Could not create workbook. Try again.')}finally{set(false)}
 }
 return <><button disabled={busy||!rows.length} onClick={download}><Download/>{busy?'Preparing…':'Download Excel'}</button>{error&&<span role="alert">{error}</span>}</>
}

export function Attach({form,set}){
 const [error,fail]=useState(''),[busy,lock]=useState(false);
 async function add(e){
  const files=Array.from(e.target.files);e.target.value='';fail('');
  if(files.length>5||files.reduce((n,f)=>n+f.size,0)>2000000||files.some(f=>!f.size||!/[.](pdf|png|jpe?g|txt|csv|xlsx|docx)$/i.test(f.name))){fail('Choose up to 5 supported files, 2 MB total.');return}
  lock(true);set(v=>({...v,loadingFiles:true}));
  try{
   const items=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve({name:file.name,data:reader.result.split(',')[1]});reader.onerror=reject;reader.readAsDataURL(file)
   })));
   set(v=>({...v,files:items,loadingFiles:false}))
  }catch{fail('Unable to read files.');set(v=>({...v,loadingFiles:false}))}finally{lock(false)}
 }
 return <><label><Paperclip/> {form.files?.length?'Replace files':'Attach files'} · 2 MB total<input type="file" multiple disabled={busy} accept=".pdf,.png,.jpeg,.jpg,.txt,.csv,.xlsx,.docx" onChange={add}/></label>
 {form.files?.map((f,i)=><button key={i} onClick={()=>set({...form,files:form.files.filter((_,j)=>i!==j)})}>{f.name} ×</button>)}{error&&<p role="alert">{error}</p>}</>
}
export function Dates({filter,patch}){
 return <>{['from','to'].map(k=><label key={k}>{k==='from'?'From':'To'} · IST<input type="date" min={k==='to'?filter.from:undefined} max={k==='from'?filter.to:undefined} value={filter[k]||''} onChange={e=>patch({[k]:e.target.value})}/></label>)}</>
}
const stepName=n=>({'-1':'Manual','-2':'Matched incoming','-3':'Bounced','-4':'Automated','-5':'Other incoming','0':'First email'})[n]||'Follow-up '+n;
export function Report({info,refresh}){
 const [filter,set]=useState({}),[period,change]=useState('Day'),[events,show]=useState([]),[error,fail]=useState('');
 const patch=x=>set({...filter,...x});
 useEffect(()=>{let active=true;request('report',filter).then(r=>{if(active){show(r);fail('')}}).catch(e=>{if(active)fail(e.message)});return ()=>{active=false}},[filter,refresh]);
 const grouped={},counts={};
 for(const {day,step,n} of events){
   const key=period==='Day'?day:day.slice(0,7),row=grouped[key]??={[period]:key};
   const label=stepName(step);
   row[label]=(row[label]||0)+n;counts[step]=(counts[step]||0)+n
 }
 const steps=Object.keys(counts).map(Number).sort((a,b)=>a-b),rows=Object.values(grouped);
 return <article><div className="ol-line"><h3>Sequence funnel</h3><DownloadRows rows={rows} name="Activity"/></div>
 <section><Dates {...{filter,patch}}/><label>Sending account<select value={filter.box||''} onChange={e=>patch({box:e.target.value})}><option value="">All accounts</option>{info.boxes.map(b=><option key={b.id} value={b.id}>{b.address}</option>)}</select></label><button onClick={()=>set({})}>Clear filters</button></section>
 {error&&<p role="alert">{error}</p>}
 {steps.filter(k=>k>=0).map(k=><div key={k} className="ol-funnel"><span>{stepName(k)}</span><progress value={counts[k]} max={Math.max(...Object.values(counts))}/><b>{counts[k]}</b></div>)}
 <div className="olab-days">{['Day','Month'].map(k=><button key={k} aria-pressed={period===k} onClick={()=>change(k)}>{k} by {k.toLowerCase()}</button>)}</div>
 {!rows.length?<p>No activity in this range.</p>:<table><thead><tr><th>{period}</th>{steps.map(k=><th key={k}>{stepName(k)}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row[period]}><td>{row[period]}</td>{steps.map(k=><td key={k}>{row[stepName(k)]||0}</td>)}</tr>)}</tbody></table>}
 </article>
}
export function EditFields({row,execute}){
 const [fields,set]=useState({});
 return <details><summary>Edit contact</summary><p>Existing campaign messages keep their original details.</p>
 {['Full name','F1','F2','Designation','Company Name','Industry','Employee Size','Linkdln Link'].map(k=><label key={k}>{k}<input maxLength={500} value={fields[k]??row.fields[k]??''} onChange={e=>set({...fields,[k]:e.target.value})}/></label>)}
 <button disabled={!Object.keys(fields).length} onClick={()=>execute(async()=>{await request('editFields',{id:row.id,fields,original:row.fields});set({});return 'Contact updated'})}>Save contact</button></details>
}
export function Latest({refresh,go}){
 const [items,set]=useState([]),[error,fail]=useState('');
 useEffect(()=>{let active=true;request('inbox',{folder:'Inbox'}).then(rows=>{if(active){set(rows.slice(0,5));fail('')}}).catch(e=>{if(active)fail(e.message)});return ()=>{active=false}},[refresh]);
 return <article><div className="ol-line"><h3>Latest incoming</h3><button onClick={()=>go(8)}>Compose email</button></div>
 {error?<p>{error}</p>:!items.length?<p>New conversations will appear here.</p>:items.map(m=><button className="ol-recent" key={[m.mailbox_id,m.uid_validity,m.uid].join('/')} onClick={()=>go(7,m)}><b>{m.sender}</b><span>{m.subject}</span><span>{m.category}</span></button>)}</article>
}

export function Body({parent}){
 const [message,set]=useState(null),[error,fail]=useState('');
 const [plain,setPlain]=useState(false),[images,showImages]=useState(false),[expanded,expand]=useState(false);
 const {mailbox_id:box,uid,uid_validity:validity}=parent;
 useEffect(()=>{
   let active=true;
   request('message',{box,uid,validity}).then(data=>{
     if(!active)return;
     if(data)set(data);else fail('Original unavailable. Showing the saved text.')
   }).catch(()=>{if(active)fail('Could not load the original. Showing the saved text.')});
   return ()=>{active=false}
 },[box,uid,validity]);
 const view=useMemo(()=>message?.body_html?emailDocument(message.body_html,images):null,[message,images]);
 const text=message?.body_text||parent.body_text||'';
 if(!message&&!error)return <p role="status">Opening message…</p>;
 return <div className="ol-message">
   {error&&<p role="alert">{error}</p>}
   {message?.body_html===null&&<p>Original formatting is pending inbox sync. Reopen this message after sync.</p>}
   {view&&<div className="ol-message-tools">
     <button aria-pressed={!plain} onClick={()=>setPlain(false)}>Formatted</button>
     <button aria-pressed={plain} onClick={()=>setPlain(true)}>Plain text</button>
     {!plain&&view.remote&&<button onClick={()=>showImages(!images)}>{images?'Hide external images':'Show images'}</button>}
     {!plain&&<button onClick={()=>expand(!expanded)}>{expanded?'Standard view':'Expand'}</button>}
   </div>}
   {view&&!plain?<>{view.remote&&!images&&<p className="ol-image-hint">External images are hidden. Loading them can tell the sender you opened this email.</p>}
     <iframe className={expanded?'ol-mail-frame expanded':'ol-mail-frame'} title="Formatted email" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={view.source}/>
   </>:<pre>{text.replace(/\n(?:[ \t\r\u200b\u00a0]*\n){2,}/g,'\n\n')||'No text version available.'}</pre>}
 </div>
}
export function AddContact({sector,execute}){
 const [fields,set]=useState({});
 const headers=Object.keys(aliases);
 const rows=review(headers,[headers.map(k=>fields[k]||'')],detect(headers)).contacts;
 return <details><summary>Add one contact</summary>
 <section>{headers.map(k=><label key={k}>{k}<input value={fields[k]||''} onChange={e=>set({...fields,[k]:e.target.value})}/></label>)}</section>
 <p>{!sector?'Choose a sector first.':rows.length?'Recipient time zone · '+rows[0].zone:'Enter an email address.'} Existing addresses keep their details.</p>
 <button disabled={!sector||!rows.length} onClick={()=>execute(async()=>{const r=await request('import',{sector,rows});set({});return r.added?'Contact added':'Existing contact linked to sector'})}>Add contact</button></details>
}
export function Worker({info}){
 const active=info.boxes.filter(b=>b.enabled);
 return <article><div className="ol-line"><h3>Orbit worker</h3><span>{info.sync?'Inbox sync enabled':'Inbox sync disabled'}</span></div>
 <section>{[['Enabled mailboxes',active.length],['Accounts with errors',info.boxes.filter(b=>b.issue).length],['Campaign',info.config.paused?'Paused':info.live?(info.review?.gate||'Enabled'):'Delivery off']].map(([label,value])=><div key={label}>{label}<h2>{value}</h2></div>)}</section>
 <details><summary>Worker errors and events</summary>{info.boxes.filter(b=>b.issue).map(b=><p key={b.id}>{b.address} · {b.issue}</p>)}{info.alerts.map(a=><p key={a.id}>{new Date(a.happened_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} · {a.info}</p>)}</details></article>
}
