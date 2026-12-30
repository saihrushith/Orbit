import React,{useState} from 'react';
export default function Holidays({holidays,setHolidays}){
 const [text,type]=useState(''),[error,warn]=useState('');
 function add(input){
   const dates=input.trim().split(/[\s,;]+/);
   const bad=dates.filter(d=>!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d);
   if(bad.length){warn('Check these dates · '+bad.join(', '));return}
   setHolidays([...new Set([...holidays,...dates])].sort());warn('');type('')
 }
 return <div className="holiday-list"><h3>Holiday list · {holidays.length}</h3>
 <p>Skip campaign mail on these local dates for all regions. Save gaps &amp; holidays to keep the list, then publish to apply it.</p>
 <section><label>Exclude a holiday<input type="date" onChange={e=>{if(e.target.value)setHolidays([...new Set([...holidays,e.target.value])].sort());e.target.value=''}}/></label>
 <label>Paste dates · YYYY-MM-DD<textarea rows="3" placeholder="2027-01-01, 2027-01-26" value={text} onChange={e=>type(e.target.value)}/></label>
 <button disabled={!text.trim()} onClick={()=>add(text)}>Add dates</button></section>
 {error&&<p role="alert">{error}</p>}
 <div className="olab-days">{holidays.length?holidays.map(h=><button key={h} aria-label={'Remove '+h} onClick={()=>setHolidays(holidays.filter(x=>x!==h))}>{h} · {new Date(h).toLocaleDateString('en-AU',{weekday:'short',timeZone:'UTC'})} ×</button>):'No dates excluded'}</div></div>
}
