import {emailDocument} from './emailDocument';
import {aliases,detect,review} from './planner';
import React,{useEffect,useState,useMemo} from 'react';
import {Download,Paperclip} from 'lucide-react';
import {request} from './Panels';

export function DownloadRows({rows,name,sheets}){
 const [busy,set]=useState(false),[error,fail]=useState('');
 async function download(){
  set(true);fail('');
  try{
   const Excel=(await import('exceljs')).default,book=new Excel.Workbook();
   for(const [title,records] of Object.entries(sheets||{[name]:rows})){
   if(!records.length)continue;
   const sheet=book.addWorksheet(title);
   const headers=[...new Set(records.flatMap(row=>Object.keys(row)))];
   sheet.addRow(headers);sheet.getRow(1).font={bold:true};
   for(const row of records)sheet.addRow(headers.map(k=>typeof row[k]==='number'?row[k]:String(row[k]??'').slice(0,32767)));
   sheet.views=[{state:'frozen',ySplit:1}];sheet.columns.forEach(c=>c.width=24);
   sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
   sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF123952'}};
   if(sheets&&records.at(-1)[headers[0]]==='Total')sheet.lastRow.font={bold:true};
   }
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));link.download='Orbit-'+name+'.xlsx';link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }catch{fail('Could not create workbook. Try again.')}finally{set(false)}
 }
 return <><button disabled={busy||!rows.length} onClick={download}><Download/>{busy?'Preparing…':'Download Excel'}</button>{error&&<span role="alert">{error}</span>}</>
}

function range(n,patch){
   const date=new Date(new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'})+'T00:00Z');
   const to=date.toISOString().slice(0,10);
   date.setUTCDate(date.getUTCDate()-n+1);
   patch({from:date.toISOString().slice(0,10),to})
 }
export function Dates({filter,patch}){
 return <><div className="oc-quick date-shortcuts">{[1,7,30].map(n=><button key={n} onClick={()=>range(n,patch)}>{n===1?'Today':'Last '+n+' days'}</button>)}</div>{['from','to'].map(k=><label key={k}>{k==='from'?'From':'To'} · IST<input type="date" min={k==='to'?filter.from:undefined} max={k==='from'?filter.to:undefined} value={filter[k]||''} onChange={e=>patch({[k]:e.target.value})}/></label>)}</>
}
const editableFields=['Full name','F1','F2','Designation','Company Name','Industry','Employee Size','Linkdln Link','State'];
const fieldLabel=key=>({F1:'First name',F2:'Last name','Linkdln Link':'LinkedIn URL'}[key]||key);
export function SheetActions({rows,execute,refresh}){
 const [open,setOpen]=useState(false),[field,setField]=useState(''),[value,setValue]=useState('');
 const count=rows.length;
 function save(){
  if(!value.trim()&&!window.confirm('Clear '+fieldLabel(field)+' in '+count+' selected rows?'))return;
  execute(async()=>{
   const result=await request('bulkEditFields',{contacts:rows.map(row=>({id:row.id,original:row.fields})),fields:{[field]:value}});
   setOpen(false);setField('');setValue('');refresh();
   return result.count+' rows updated'
  })
 }
 function remove(){
  if(!window.confirm('Delete '+count+' selected rows from Outreach? This stops future outreach to these contacts and keeps their sent history.'))return;
  execute(async()=>{
   const result=await request('deleteContacts',{contacts:rows.map(row=>({id:row.id}))});
   setOpen(false);refresh();
   return result.count+' rows deleted'
  })
 }
 return <>
  <div className="olab-days">
   <button disabled={!count} aria-expanded={open&&count>0} onClick={()=>setOpen(!open)}>Bulk edit{count?' ('+count+')':''}</button>
   <button className="attention" disabled={!count} onClick={remove}>Delete selected{count?' ('+count+')':''}</button>
  </div>
  {open&&count>0&&<section className="oc-proof">
   <label>Field to edit<select value={field} onChange={event=>{setField(event.target.value);setValue('')}}>
    <option value="">Choose a field</option>{editableFields.map(key=><option key={key} value={key}>{fieldLabel(key)}</option>)}
   </select></label>
   <label>Value for {count} selected rows<input maxLength={500} disabled={!field} value={value} onChange={event=>setValue(event.target.value)}/></label>
   <button className="ol-primary" disabled={!field} onClick={save}>Apply to selected rows</button>
   <button onClick={()=>setOpen(false)}>Cancel</button>
  </section>}
 </>
}
export function EditFields({row,execute}){
 const [fields,set]=useState({});
 return <details><summary>Edit contact</summary><p>Existing campaign messages keep their original details.</p>
 {editableFields.map(k=><label key={k}>{fieldLabel(k)}<input maxLength={500} value={fields[k]??row.fields[k]??''} onChange={e=>set({...fields,[k]:e.target.value})}/></label>)}
 <button disabled={!Object.keys(fields).length} onClick={()=>execute(async()=>{await request('editFields',{id:row.id,fields,original:row.fields});set({});return 'Contact updated'})}>Save contact</button></details>
}
export function Latest({refresh,go}){
 const [items,set]=useState([]),[error,fail]=useState('');
 useEffect(()=>{let active=true;request('inbox',{folder:'Inbox'}).then(rows=>{if(active){set(rows.slice(0,5));fail('')}}).catch(e=>{if(active)fail(e.message)});return ()=>{active=false}},[refresh]);
 return <article><div className="ol-line"><h3>Latest incoming</h3><button onClick={()=>go(8)}>Compose email</button></div>
 {error?<p>{error}</p>:!items.length?<p>New conversations will appear here.</p>:items.map(m=><button className="ol-recent" key={[m.mailbox_id,m.uid_validity,m.uid].join('/')} onClick={()=>go(7,m)}><b>{m.sender}</b><span>{m.subject}</span><span>{m.category}</span></button>)}</article>
}

export function Body({parent,onHeaders}){
 const [message,set]=useState(null),[error,fail]=useState('');
 const [plain,setPlain]=useState(false),[images,showImages]=useState(true),[expanded,expand]=useState(false);
 const {mailbox_id:box,uid,uid_validity:validity}=parent;
 useEffect(()=>{
   let active=true;
   request('message',{box,uid,validity}).then(data=>{
     if(!active)return;
     onHeaders?.(data?.participants||{});if(data)set(data);else fail('Original unavailable. Showing the saved text.')
   }).catch(()=>{if(active){onHeaders?.({});fail('Could not load the original. Showing the saved text.')}});
   return ()=>{active=false}
 },[box,uid,validity,onHeaders]);
 const view=useMemo(()=>message?.body_html?emailDocument(message.body_html,images):null,[message,images]);
 const text=message?.body_text||parent.body_text||'';
 if(!message&&!error)return <p role="status">Opening message…</p>;
 return <div className="ol-message">
   {message?.participants&&<div className="mail-headers">
    {message.participants.to?.length>0&&<div>To · {message.participants.to.join(', ')}</div>}
    {message.participants.cc?.length>0&&<div>Cc · {message.participants.cc.join(', ')}</div>}
    {message.participants.replyTo?.length>0&&message.participants.replyTo[0]!==parent.sender&&<div>Reply to · {message.participants.replyTo.join(', ')}</div>}
   </div>}
   {error&&<p role="alert">{error}</p>}
   {message?.body_html===null&&<p>Original formatting is pending inbox sync. Reopen this message after sync.</p>}
   {message?.attachment_names?.map((file,index)=><button key={index} onClick={async()=>{
     try{
       const {data}=await request('attachment',{box,uid,validity,index});
       const link=document.createElement('a');
       link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'application/octet-stream'}));
       link.download=file.name.replace(/[^a-z0-9_. -]/gi,'_');link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
     }catch{fail('Attachment unavailable here. Open the original in webmail for large or unsupported files.')}
   }}><Paperclip/>{file.name} · {Math.ceil(file.size/1024)} KB</button>)}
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
 <p>{!sector?'Choose a sector first.':rows.length?'Sending time · IST':'Enter an email address.'} Existing addresses keep their details.</p>
 <button disabled={!sector||!rows.length} onClick={()=>execute(async()=>{const r=await request('import',{sector,rows});set({});return r.added?'Contact added':'Existing contact linked to sector'})}>Add contact</button></details>
}
export function Worker({info}){
 const active=info.boxes.filter(b=>b.enabled);
 return <article><div className="ol-line"><h3>Orbit worker</h3><span>{info.sync?'Inbox sync enabled':'Inbox sync disabled'}</span></div>
 <section>{[['Enabled mailboxes',active.length],['Accounts with errors',info.boxes.filter(b=>b.issue).length],['Campaign',info.config.paused?'Paused':info.live?(info.review?.gate||'Enabled'):'Delivery off']].map(([label,value])=><div key={label}>{label}<h2>{value}</h2></div>)}</section>
 <details><summary>Worker errors and events</summary>{info.boxes.filter(b=>b.issue).map(b=><p key={b.id}>{b.address} · {b.issue}</p>)}{info.alerts.map(a=><p key={a.id}>{new Date(a.happened_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} · {a.info}</p>)}</details></article>
}
