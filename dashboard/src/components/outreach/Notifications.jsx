import React from 'react';
import {ArrowRight,CheckCircle2,TriangleAlert,MailWarning,History} from 'lucide-react';

export default function Notifications({info,go}){
 const issues=info.boxes.filter(b=>b.issue);
 const holds=info.review?.domains.filter(d=>d.reason)||[];
 const uncertain=Number(info.review?.queue.uncertain||0);
 const blocked=Number(info.review?.queue.blocked||0);
 const events=info.alerts.filter(a=>!/^incoming mail/i.test(a.info));
 const cards=[
   [issues.length,'Mailbox issues',4,issues.slice(0,3).map(b=>b.address+' · '+b.issue).join(' / ')],
   [holds.length,'Domains on hold',11,holds.map(d=>d.domain+' · '+d.reason).join(' / ')],
   [uncertain,'Unconfirmed sends',6,'Check provider records before retrying.'],
   [blocked,'Blocked messages',6,'Check consent and mailbox health.']
 ].filter(([n])=>n>0);
 return <div className="mail-notifications">
 <article><h3>Needs attention</h3>
 {!info.review&&<p role="alert">Delivery checks unavailable. Refresh to retry.</p>}
 {cards.map(([n,title,tab,detail])=><button key={title} onClick={()=>go(tab,tab===4?{status:'issue'}:title==='Unconfirmed sends'?{state:'uncertain'}:null)}><TriangleAlert/><span><b>{title} · {n}</b>{detail}</span><ArrowRight/></button>)}
 {info.review&&!cards.length&&<div className="mail-clear"><CheckCircle2/><span><b>No active issues</b>Mailbox and delivery checks are clear.</span></div>}
 </article>
 <article><h3>Recent activity</h3>
 <p>Delivery notices, account changes and reviews. Incoming messages stay in Inbox.</p>
 {!events.length&&<div className="oc-empty">No recent delivery or account events.</div>}
 {events.map(a=>{
 const warning=/^(delivery notice|check delivery|verification failed)/i.test(a.info);
 const box=/verification failed/i.test(a.info);
 return <button key={a.id} onClick={()=>go(box?4:6)}>{warning?<MailWarning/>:<History/>}<span><b>{a.info}</b>{new Date(a.happened_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})} IST</span><ArrowRight/></button>
 })}
 </article></div>
}
