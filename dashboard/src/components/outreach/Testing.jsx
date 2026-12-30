import {sandbox} from './environment';
import React,{useState,useEffect,useRef} from 'react';
import {request} from './Panels';

const storage=sandbox?'outreach-sandbox-run':'outreach-test-run';
const time=value=>new Date(value).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'});
export default function Testing({box,to,steps,info,saving,execute,version}){
 const [minutes,set]=useState({}),[run,track]=useState(()=>sessionStorage.getItem(storage));
 const [progress,show]=useState([]),[error,warn]=useState('');
 const intent=useRef(null);
 const last=progress.at(-1);
 const pending=['pending','claimed'].includes(last?.state);
 useEffect(()=>{
   if(!run)return;
   let active=true,timer;
   async function refresh(){
     try{
       const data=await request('testProgress',{run});
       if(!active)return;
       show(data);warn('');
       if(!['pending','claimed'].includes(data.at(-1)?.state))return
     }catch{if(active)warn('Unable to refresh. Check Mail operations before retrying.')}
     if(active)timer=setTimeout(refresh,5000)
   }
   refresh();return ()=>{active=false;clearTimeout(timer)}
 },[run]);
 const messages=steps.map((s,i)=>({...s,minutes:i?minutes[i]??1:0}));
 const problem=messages.findIndex(s=>!s.valid||!Number.isInteger(s.minutes)||s.minutes<0||s.minutes>1440);
 const blocked=pending?'A test is running.':!info?.live?'Delivery is off.':info.config.manual_paused?'Manual mail is paused.':!box?'Select a test mailbox.':!/^\S+@\S+\.\S+$/.test(to.trim())?'Enter one test address.':problem>=0?'Check the subject, content, fields and timing for message '+(problem+1)+'.':'';
 function start(){
   if(!window.confirm('Send '+messages.length+' real test emails from '+box.address+' to '+to.trim()+'? This runs independently of the campaign.'))return;
   const payload={box:box.id,to:to.trim(),steps:messages},key=JSON.stringify(payload);
   if(intent.current?.key!==key)intent.current={key,id:crypto.randomUUID()};
   const id=intent.current.id;
   execute(async()=>{
     await request('startTest',{...payload,run:id});
     sessionStorage.setItem(storage,id);show([]);track(id);intent.current=null;
     return 'Test started. Follow each step in Testing mode.'
   })
 }
 return <div id="sequence-test" className="test-run">
 <h3>Testing mode · Version {version}</h3>
 <p>Send the current drafts to the test address only. No contacts or campaign publication required. Tests use sample values and omit the live unsubscribe link and business line.</p>
 <p>Minutes start after provider acceptance. Zero means next available slot. Mailbox spacing, daily limits, holds and manual pause still apply. Campaign hours, holidays and launch date do not apply.</p>
 {messages.map((s,i)=><div className="trial-line" key={i}><div><strong>{i?'Follow-up '+i:'Initial email'}</strong><small>{s.valid?s.subject:'Complete this draft'}</small></div>
 {i?<label>Minutes<input type="number" min="0" max="1440" aria-label={'Minutes before follow-up '+i} value={s.minutes} onChange={e=>set({...minutes,[i]:e.target.value===''?'':Number(e.target.value)})}/></label>:<b>Next slot</b>}</div>)}
 <p>{blocked}</p>
 <button className="ol-primary" disabled={!!blocked||saving||!!error||!!(run&&!last)} onClick={start}>Send test sequence</button>
 {error&&<p role="alert">{error}</p>}
 {last&&<div aria-live="polite"><h3>Latest test · {progress.filter(s=>s.state==='accepted').length} of {progress.length+last.left_count} accepted</h3>
 {progress.map(s=><p key={s.test_step}>{s.test_step?'Follow-up '+s.test_step:'Initial email'} · {s.state} · {time(s.accepted_at||s.due_at)} IST</p>)}
 {last.state==='pending'&&<button disabled={saving} onClick={()=>execute(async()=>{await request('stopTest',{run});show(await request('testProgress',{run}));return 'Remaining test messages cancelled'})}>Stop test</button>}</div>}
 </div>
}
