import React from 'react';
const count=n=>Number(n).toLocaleString('en-AU');
export default function Launch({info,go,release,analytics}){
 const audit=info.review;
 if(!audit)return <p role="alert">Launch checks unavailable. Refresh before resuming.</p>;
 const {domains,queue,audience,results,gate}=audit;
 const s=info.config.value.settings||{};
 const healthy=domains.reduce((n,d)=>n+Number(d.healthy),0);
 const enabled=domains.reduce((n,d)=>n+Number(d.enabled),0);
 if(analytics)return <article><h3>Campaign outcomes · all time</h3>
   <p>Unique contacts since first SMTP acceptance. Rates use {count(results.reached)} reached addresses. Mark qualified leads and booked meetings in Inbox.</p>
   <section className="olab-stats">{[['Human replies','replies'],['Positive','positive'],['Qualified','qualified'],['Meetings','meetings'],['Bounced','bounced'],['Opted out','opted']].map(([label,key])=>
    <article key={key}>{label}<b>{count(results[key])}</b>{+results.reached?((100*results[key])/results.reached).toFixed(1)+'%':'—'}</article>)}</section></article>;
 const next=!info.config.version_id?['Complete one-time setup',0]:info.config.paused?['Review pause',0]:!healthy?['Check mailboxes',4]:!+audience.total?['Import contacts',1]:+audience.missing?['Review consent',5]:['Review schedule',0];
 return <article className="ol-launch">
  <div className="studio-banner"><div><h2>{info.config.paused?'Campaign paused':!info.config.version_id?'Set up your campaign':!healthy?'No healthy senders':!+audience.total?'Ready for contacts':'Campaign overview'}</h2>
  <p>{info.config.paused?'Paused by an operator':!info.config.version_id?'Save the schedule and email sequence once. Future eligible imports start automatically.':gate==='Scheduled start'?'Automatic start · '+s.startAt.replace('T',' ')+' IST':gate||('Automatic selection · '+s.start+'–'+s.end+' recipient local time')}</p></div><button onClick={()=>go(next[1])}>{next[0]} →</button></div>
  <section className="olab-stats">{[['Healthy senders',healthy+' / '+enabled,4],['Consented, unassigned',count(audience.fresh),5],['Missing consent',count(audience.missing),5],['Uncertain sends',count(queue.uncertain),6]].map(([label,n,tab])=>
   <article key={label}><button className={(tab===6&&+queue.uncertain||label==='Missing consent'&&+audience.missing||tab===4&&healthy<enabled)?'attention':''} onClick={()=>go(tab,tab===6?{state:'uncertain'}:null)}>{label}</button><b>{n}</b></article>)}</section>
  <p>{count(audience.total)} contacts · {count(audience.suppressed)} suppressed · {queue.pending} pending including {queue.manual} manual · {queue.blocked} held for consent or mailbox health · {queue.sending} in progress</p>
  {(!healthy||!+audience.fresh||+queue.uncertain>0||+queue.blocked>0)&&<p role="status">{!healthy?'No healthy sender. ':''}{!+audience.fresh?'No new consented contacts. ':''}{+queue.uncertain>0?'Reconcile uncertain jobs with the provider before resuming. ':''}{+queue.blocked>0?'Review held work in Mail operations.':''}</p>}
  <details open={domains.some(d=>d.reason)}><summary>Domain usage &amp; holds</summary>{domains.map(d=><p key={d.domain}><strong>{d.domain}</strong> · {d.healthy}/{d.enabled} healthy · {d.used} / {s.domainLimit||'unset'} recipients in 24h {d.reason&&<> · Held for {d.reason} <button onClick={()=>release(d.domain)}>Review hold</button></>}</p>)}
  <p>All sectors share this queue. Check domain limits against other sending activity. Pausing leaves in-flight submissions unchanged.</p></details>
 </article>
}
