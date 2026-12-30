import React,{useState,useEffect} from 'react';
import {summary,rate,stage,progress} from './analytics';
import {Dates,DownloadRows} from './Tools';
import {request} from './Panels';
import './Reports.css';

function Grid({title,rows,total,drill}){
 if(!rows.length)return <p>No {title.toLowerCase()} data for this selection.</p>;
 const keys=Object.keys(rows[0]);
 const line=r=>keys.map((k,i)=><td key={k}>{drill&&!i&&r!==total?<button onClick={()=>drill(r[k])}>{r[k]} →</button>:r[k]}</td>);
 return <><h4>{title}</h4><div className="ar-scroll" tabIndex={0}><table aria-label={title}>
 <thead><tr>{keys.map(k=><th key={k}>{k}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr key={r[keys[0]]}>{line(r)}</tr>)}</tbody>
 {total&&<tfoot><tr>{line(total)}</tr></tfoot>}</table></div></>
}

export function Report({info,refresh}){
 const [filter,set]=useState({}),[view,switchTo]=useState('Months and days'),[month,pick]=useState('');
 const [result,show]=useState(null);
 const invalid=filter.from&&filter.to&&filter.from>filter.to;
 function patch(next){set({...filter,...next});pick('')}
 useEffect(()=>{
   if(invalid)return;
   let active=true;
   Promise.all([request('insights',filter),request('stageProgress',{box:filter.box})])
    .then(([rows,stages])=>{if(active)show({filter,rows,stages})})
    .catch(e=>{if(active)show({filter,error:e.message})});
   return ()=>{active=false}
 },[filter,refresh,invalid]);
 const data=result?.filter===filter?result:null;
 const rows=data?.rows||[],total=rows.find(r=>r.period==='Total');
 const depth=Math.max(4,info.config.value.gaps?.length||0,...Object.keys(total?.steps||{}).map(Number));
 const stats=summary(total,depth);
 const months=rows.filter(r=>r.period.length===7).map(r=>({Month:r.period,'Active days':r.active,...summary(r,depth)}));
 const days=rows.filter(r=>r.period.length===10).map(r=>({Date:r.period,...summary(r,depth),Notes:r.sent?'Outbound activity':'Incoming only'}));
 const visible=days.filter(r=>r.Date.startsWith(month));
 const monthly={Month:'Total','Active days':total?.active||0,...stats};
 const daily={Date:'Total',...summary(month?rows.find(r=>r.period===month):total,depth),Notes:''};
 const stages=progress(data?.stages||[]);
 const stageTotal=Object.fromEntries(Object.keys(stages[0]||{}).map(k=>[k,k==='Step'?'Total':stages.reduce((n,r)=>n+r[k],0)]));
 const funnel=Array.from({length:depth+1},(_,i)=>({Step:stage(i),Sent:total?.steps?.[i]||0,'Share of first emails':rate(total?.steps?.[i],total?.fresh)}));
 const sheets={Months:[...months,monthly],Days:[...days,{Date:'Total',...stats,Notes:''}],Sequence:funnel,
   'Current queue and overall':stages.length?[...stages,stageTotal]:[],Scope:[{Mailbox:info.boxes.find(b=>String(b.id)===filter.box)?.address||'All',From:filter.from||'Beginning',To:filter.to||'Latest',Timezone:'IST',Notes:'Rates use accepted messages. Estimated delivered subtracts bounce notices. Queue and overall use the selected mailbox across dates.'}]};
 return <article className="ar">
 <div className="ol-line"><h3>Email performance</h3><DownloadRows name="Activity" rows={days} sheets={sheets}/></div>
 <section className="ar-filters"><label>Mailbox<select value={filter.box||''} onChange={e=>patch({box:e.target.value})}><option value="">All mailboxes</option>{info.boxes.map(b=><option key={b.id} value={b.id}>{b.address}</option>)}</select></label>
 <Dates {...{filter,patch}}/><button onClick={()=>{pick('');set({})}}>Clear filters</button></section>
 {invalid?<p role="alert">Choose an end date on or after the start date.</p>:!data?<p>Loading reports…</p>:data.error?<p role="alert">Reports unavailable. {data.error}</p>:<>
 <div className="ar-kpis">{[['Sent',stats['First email']+' first · '+stats['Follow-ups']+' follow-ups'],['Est. delivery',stats['Est. delivered']+' estimated'],['Bounced',stats['Bounce rate']+' of sent'],['Response rate',stats['Unique replies']+' unique respondents']].map(([key,hint])=><div key={key}>{key}<b>{stats[key]}</b><small>{hint}</small></div>)}</div>
 <div className="ar-tags">{['Hot','Warm','Cold','Qualified','Meetings','Automated replies','Replies by hand','New manual'].map(k=><span key={k}>{k} <b>{stats[k]}</b></span>)}</div>
 <p>Sent counts server acceptances. Estimated delivery subtracts bounce notices. Responses count each known contact once per period using their latest classification. Rates use emails sent in the same period.</p>
 <details open><summary>Sequence funnel</summary>
 {funnel.map(r=><div className="ol-funnel" key={r.Step}><span>{r.Step}</span><progress value={r.Sent} max={Math.max(1,...funnel.map(x=>x.Sent))}/><b>{r.Sent} · {r['Share of first emails']}</b></div>)}
 <p>Each percentage compares sends with first emails during the selected dates. Follow-ups can belong to earlier batches.</p></details>
 <div className="olab-days">{['Months and days','Month by month','Day by day'].map(label=><button key={label} aria-pressed={view===label} onClick={()=>switchTo(label)}>{label}</button>)}
 {view!=='Month by month'&&<select aria-label="Show days for month" value={month} onChange={e=>pick(e.target.value)}><option value="">All months</option>{months.map(r=><option key={r.Month}>{r.Month}</option>)}</select>}</div>
 {view!=='Day by day'&&<Grid title="Monthly results" rows={months} total={monthly} drill={m=>{pick(m);switchTo('Day by day')}}/>}
 {view!=='Month by month'&&<Grid title="Daily results" rows={visible} total={daily}/>}
 <p>Totals count unique respondents across the full period. Download Excel includes both reports for the entire date range.</p>
 <Grid title="Today and overall by step" rows={stages} total={stageTotal}/>
 <p>Mailbox selection applies here. Today includes overdue pending work in IST. Overall counts queued jobs and attributes replies and hard bounces to the preceding send. Future unassigned contacts are excluded.</p>
 </>}
 </article>
}
