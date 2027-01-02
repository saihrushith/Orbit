import React,{useEffect,useState} from 'react';
import {Activity,AlertTriangle,ArrowUpRight,CheckCircle2,ChevronRight,Clock3,Inbox,Mailbox,Send,Users} from 'lucide-react';
import {campaign,upcoming} from './campaignStatus';

const num=n=>Number.isFinite(Number(n))?Number(n).toLocaleString('en-AU'):'—';
const time=(stamp,date=false)=>new Date(stamp).toLocaleString('en-GB',{timeZone:'Asia/Kolkata',...(date?{day:'numeric',month:'short'}:{}),hour:'2-digit',minute:'2-digit'});
export default function ControlRoom({info,report,go,request,release}){
 const [snapshot,update]=useState(null);
 const [title,detail,tone]=campaign(info);
 const r=info.review;
 const pending=Number(r?.queue.pending);
 useEffect(()=>{
   if(!r||info.stale)return;
   let active=true;
   upcoming(pending,request).then(rows=>{if(active)update({r,rows})}).catch(e=>{if(active)update({r,error:e.message})});
   return ()=>{active=false}
 },[pending,r,request,info.stale]);
 const {config:c}=info;
 if(!r||info.stale||r.revision!==c.revision)return <article role="alert"><h3>Campaign checks unavailable</h3>Use Refresh to retrieve current delivery status. The figures below may be outdated.</article>;
 const {queue:q,domains,audience:a,gate}=r;
 const settings=c.value.settings||{};
 const healthy=domains.reduce((n,d)=>n+Number(d.healthy),0);
 const enabled=info.boxes.filter(b=>b.enabled).length;
 const issues=info.boxes.filter(b=>b.issue).length;
 const pool=[
   ['Enrolled',Number(a.total)-a.fresh-a.missing-a.suppressed,'#04766d'],
   ['Unassigned with consent',+a.fresh,'#5697dd'],
   ['Missing consent',+a.missing,'#de902a'],
   ['Suppressed',+a.suppressed,'#96a3b5']
 ];
 const alerts=[];
 const add=(label,action,tab,args)=>alerts.push([label,action,()=>go(tab,args)]);
 if(!info.live)add('Delivery or inbox sync is off','Check service',6);
 if(!c.version_id||gate==='Complete launch settings')add('Campaign setup incomplete','Finish setup',0);
 if(gate==='Scheduled pause')add('Scheduled pause reached','Edit timing',0);
 if(+q.uncertain)add(num(q.uncertain)+' sends unconfirmed','Review sends',6,{state:'uncertain'});
 for(const d of domains)if(d.reason)alerts.push([d.domain+' · '+d.reason,'Review hold',()=>release(d.domain)]);
 if(!enabled)add('No mailboxes enabled','Manage mailboxes',4);
 else if(healthy<enabled||issues)add(healthy+' of '+enabled+' enabled mailboxes healthy','Check accounts',4,issues?{status:'issue'}:null);
 if(+q.blocked)add(num(q.blocked)+' pending held for consent or mailbox health','Check queue',6,{state:'pending'});
 if(+a.missing)add(num(a.missing)+' contacts missing consent','Review consent',5,{controls:true});
 if(!+a.total)add('No contacts imported','Add contacts',1);
 for(const d of domains)if(settings.domainLimit&&+d.used>=settings.domainLimit)add(d.domain+' reached its 24h limit','Review limit',0);
 const s=report.stats;
 const rows=snapshot?.r===r?snapshot:null;
 return <div className="cr">
 <div className={'cr-banner '+tone}>
 <div className="cr-top"><div><small><Activity/> CAMPAIGN STATUS · {time(info.checked)} IST</small>
 <h2>{title==='Service connected · Delivery off'?'Delivery off':title}</h2><p>{detail}</p></div>
 <div className="cr-services">
 <button onClick={()=>go(6,{state:'claimed'})}><i/>{q.sending} submitting across all mail<ChevronRight/></button>
 <button onClick={()=>go(6)}>Manual mail · {!info.live?'Off':c.manual_paused?'Paused':'Enabled'}<ChevronRight/></button>
 <button onClick={()=>go(0)}>{settings.start?settings.start+' – '+settings.end+' IST':'Set sending hours'}<ChevronRight/></button>
 </div></div>
 <div className="ol-metrics">
 {[[Send,'Accepted today',num(+s.fresh + +s.followups + +s.manual),13],[Clock3,'Pending',num(pending),6],[Mailbox,'Healthy senders',healthy+' / '+enabled,4],[Users,'New with consent',num(a.fresh),5],[Inbox,'Incoming today',num(s.incoming),7]].map(([Icon,label,value,id])=><button key={label} onClick={()=>go(id,id===6?{state:'pending'}:null)}><span><Icon/>{label}</span><b>{value}</b><ArrowUpRight/></button>)}
 </div></div>
 <div className="cr-grid" data-attention={alerts.length>0}>
 <article><div className="cr-head"><h3><Clock3/>Next due · IST</h3><button onClick={()=>go(6,{state:'pending'})}>Queue <ArrowUpRight/></button></div>
 <p>{num(pending-Number(q.manual))} campaign · {num(q.manual)} manual · {q.blocked} held</p>
 {!pending?<div className="cr-blank"><Clock3/><strong>No messages queued</strong><span>{tone==='active'?'Waiting for automatic selection.':detail}</span></div>:!rows?<p role="status">Checking due times…</p>:rows.error?<p role="alert">{rows.error}</p>:<>
 {rows.rows.map(m=><button key={m.message_id} className="cr-row" onClick={()=>go(6,{state:'pending',search:m.email})}><strong>{time(m.due_at,true)}</strong><span>{m.step===-1?'Manual':m.step?'Follow-up '+m.step:'First email'} · {m.email}</span><ChevronRight/></button>)}
 <p>Due times can pass during pauses, holds or outside sending hours.</p></>}
 </article>
 <article><div className="cr-head"><h3>{alerts.length?<AlertTriangle/>:<CheckCircle2/>}Needs attention <b>{alerts.length}</b></h3><button onClick={()=>go(10)}>Activity <ArrowUpRight/></button></div>
 {!alerts.length?<div className="cr-blank"><CheckCircle2/><strong>Checks clear</strong><span>No issues detected in the latest review.</span></div>:alerts.map(([label,action,click])=><button className="cr-row" key={label} onClick={click}><span>{label}</span><strong>{action}</strong><ChevronRight/></button>)}
 </article>
 </div>
 {+a.total>0&&<article className="cr-pool">
 <div className="cr-head"><h3>Contact progress · {num(a.total)} total</h3><button onClick={()=>go(5)}>Sheet <ArrowUpRight/></button></div>
 <div className="cr-bar" aria-hidden="true">{pool.map(([label,n,color])=><i key={label} style={{flex:n,background:color}}/>)}</div>
 <div className="cr-key">{pool.map(([label,n,color])=><span key={label}><i style={{background:color}}/>{label} <b>{num(n)}</b></span>)}</div>
 </article>}
 <details className="cr-domain"  open={domains.some(d=>d.reason)}><summary>Domain usage &amp; holds</summary>
 {domains.map(d=><p key={d.domain}>{d.domain} · {d.healthy}/{d.enabled} healthy · {d.used} / {settings.domainLimit||'unset'} recipients in 24h {d.reason&&' · Held for '+d.reason}</p>)}
 </details></div>
}
