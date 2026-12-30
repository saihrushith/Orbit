import React from 'react';
import {CalendarDays,CheckCircle2,X} from 'lucide-react';
import {sandbox} from './environment';

const weekday=new Intl.DateTimeFormat('en-AU',{weekday:'short',timeZone:'UTC'});
export default function Holidays({holidays,setHolidays,picker,setPicker,text,type,entries,apply,save,saving,stored,published}){
 const pending=!!(picker||text.trim());
 const dirty=pending||JSON.stringify(holidays)!==JSON.stringify(stored);
 const mode=sandbox?'Testing':'Live';
 const other=published.filter(d=>!entries.dates.includes(d));
 return <div className="holiday-list">
 <div className="studio-head"><h3><CalendarDays size={18}/> Holiday list · {entries.dates.length}</h3>
 <button className="ol-primary" onClick={save} disabled={saving}>Save holidays</button></div>
 <p>Pick a date or paste a list. Save includes both fields. Campaigns skip these dates in each recipient’s local time.</p>
 <section><label>Exclude a holiday<input type="date" value={picker} disabled={saving} onChange={e=>setPicker(e.target.value)}/></label>
 <label>Paste dates · YYYY-MM-DD or DD/MM/YYYY<textarea rows="2" disabled={saving} placeholder="01/01/2027, 26/01/2027" value={text} onChange={e=>type(e.target.value)}/></label>
 <button disabled={saving||!pending||!!entries.invalid.length} onClick={apply}>Add dates</button></section>
 {!!entries.invalid.length&&<p role="alert">Correct these dates before saving · {entries.invalid.join(', ')}</p>}
 <div className="holiday-status" role="status">
 <strong className={dirty?'is-dirty':''}>{!dirty&&<CheckCircle2 size={15}/>} {dirty?'Unsaved changes':stored.length+' saved holidays'}</strong>
 <span>Shared list · {stored.length} saved</span><span>{mode} · {published.length} published</span>
 </div>
 <div className="holiday-dates">{entries.dates.length?entries.dates.map(h=><div key={h}>
 <span>{weekday.format(new Date(h))}</span><b>{h}</b>
 <small>{!stored.includes(h)?'Unsaved':published.includes(h)?'Published':'Saved'}</small>
 <button disabled={saving||!!entries.invalid.length} aria-label={'Remove '+h} title="Remove date" onClick={()=>{apply();setHolidays(entries.dates.filter(x=>x!==h))}}><X size={15}/></button>
 </div>):<p>No dates selected</p>}</div>
 {other.length>0&&<p>Still published in {mode} · {other.join(', ')}</p>}
 {(other.length>0||entries.dates.some(d=>!published.includes(d)))&&<p>Publish the campaign in {mode} to apply changes to sending. Saving alone keeps the current sending calendar.</p>}
 </div>
}
