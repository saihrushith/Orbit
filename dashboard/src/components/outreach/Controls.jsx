import {sandbox} from './environment';
import React,{useEffect,useRef,useState} from 'react';
import {Search,X,ArrowRight,Check,CalendarDays,SlidersHorizontal,Clock3,Mailbox,ShieldCheck,ArrowUpRight,AlertTriangle,PauseCircle} from 'lucide-react';

const keywords=['automation time pause resume limits hours days','import upload excel','templates write signature subject','simulate','sender accounts hostinger credentials','records consent people','delivery logs scheduled cancel','replies','compose send','reports export','errors warnings','home status','holidays delays','outgoing','duplicates','priorities'];
export function Finder({tabs,icons,go}){
 const modal=useRef(null);
 const [q,set]=useState('');
 function open(){set('');modal.current.showModal()}
 useEffect(()=>{
   function shortcut(e){if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open()}}
   window.addEventListener('keydown',shortcut);return ()=>window.removeEventListener('keydown',shortcut)
 },[]);
 const matches=tabs.map((name,i)=>({name,i})).filter(({name,i})=>(name+' '+keywords[i]).toLowerCase().includes(q.trim().toLowerCase()));
 function visit(i){modal.current.close();go(i)}
 return <><button className="oc-find" aria-label="Find a page" title="Find a page (Ctrl or ⌘ + K)" onClick={open}><Search/><span>Find a page</span><kbd>Ctrl K</kbd></button>
 <dialog ref={modal} aria-label="Find an Outreach page" onClick={e=>{if(e.target===modal.current)modal.current.close()}}>
 <div className="oc-search"><div><Search/><input autoFocus aria-label="Search pages" placeholder="Find a page or action…" value={q} onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&matches.length){e.preventDefault();visit(matches[0].i)}}}/><button aria-label="Close search" onClick={()=>modal.current.close()}><X/></button></div>
 {matches.map(({name,i})=>{const Icon=icons[i];return <button key={name} onClick={()=>visit(i)}><Icon/>{name}<ArrowRight/></button>})}
 {!matches.length&&<p>No matches. Try “import”, “sender” or “schedule”.</p>}</div></dialog></>
}
export function Setup({missing,jump,paused}){
 const [show,toggle]=useState(false);
 return <div className="oc-setup">
 <div><ShieldCheck/><div><strong>{missing.length?'Finish campaign setup':'Settings complete'}</strong>
 <small>{paused?'Saving keeps your campaign paused.':missing.length?'Save anytime. Complete setup to publish.':'Publish to use these settings for new contacts.'}</small></div></div>
 {missing.length>0&&<><button className="oc-next" onClick={()=>jump(missing[0])}>Next · {missing[0][1]} <ArrowRight/></button>
 <button aria-expanded={show} onClick={()=>toggle(!show)}>{show?'Hide list':missing.length+' remaining'}</button></>}
 {show&&!!missing.length&&<div className="oc-tasks">{missing.map(item=><button key={item[1]} onClick={()=>jump(item)}>{item[1]} <ArrowUpRight/></button>)}<small>Remove unused follow-ups in Drafts.</small></div>}
 </div>
}
const fmt=n=>n.toLocaleString('en-AU');
export function Schedule({settings,update,number,days,setDays,pauseAt,setPauseAt,valid,available,drafts,info,go}){
 const {start,end,fresh,domainLimit}=settings;
 const domains=info?.review?.domains;
 const count=domains?.reduce((n,d)=>n+Number(d.healthy),0);
 const demand=fresh*drafts.length;
 const known=valid&&count!=null;
 const volume=known?count*demand:0;
 const minutes=time=>String(time).split(':').reduce((hours,part)=>hours*60+Number(part),0);
 const rounds=sandbox?Infinity:Math.floor((minutes(end)-minutes(start))*60/390);
 const roundCapacity=known&&count>0?rounds*Math.min(90,count):0;
 const ceiling=known?Math.min(count*available,roundCapacity):0;
 const budget=known&&domainLimit>0?domains.reduce((n,d)=>n+Math.min(d.healthy*available,domainLimit),0):null;
 const room=Math.min(budget??ceiling,ceiling);
 const estimatedFresh=known&&count>0?Math.min(count*fresh,rounds*Math.min(count,Math.ceil(90/Math.max(4,drafts.length))),room):0;
 const choose=values=>{setDays(values);update({})};
 const dayNames=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
 return <div className="oc-schedule"><div>
 <article><h3><CalendarDays/>Sending window</h3><button onClick={()=>go(12)}>Holiday list and follow-up gaps →</button><p>Hours, weekdays and holidays use India time (IST) for all mailboxes.</p>
 <div className="oc-days">{dayNames.map((d,i)=><button key={d} aria-pressed={days.includes(i)} onClick={()=>choose(days.includes(i)?days.filter(n=>n!==i):[...days,i])}>{days.includes(i)&&<Check/>}{d}</button>)}</div>
 <div className="oc-presets"><button onClick={()=>choose([0,1,2,3,4])}>Weekdays</button><button onClick={()=>choose([0,1,2,3,4,5,6])}>Every day</button><button onClick={()=>go(12)}>Holidays &amp; follow-ups <ArrowUpRight/></button></div>
 <section id="oc-hours">{['start','end'].map(k=><label key={k}>{k==='start'?'Start':'End'}<input type="time" value={settings[k]} onChange={e=>update({[k]:e.target.value})}/></label>)}</section>
 {(!days.length||!start||!end||end<=start)&&<p role="alert">Choose at least one day and an end time after the start.</p>}
 </article>
 <article><h3><SlidersHorizontal/>Sending limits</h3><p>Daily limits reset at midnight IST. Manual sends and follow-ups use the same capacity.</p>
 {!sandbox&&<p>Automatic rounds mix Fresh and due follow-ups across up to 90 mailboxes over about 90 seconds. Each mailbox gets one slot, unused stage slots stay empty, and the next round waits five minutes after the last send. Every mailbox waits at least 300 seconds between sends.</p>}
 <section>{number('fresh','New contacts per mailbox')}{number('limit','Total sends per mailbox')}{number('min','Minimum gap (seconds)')}{number('max','Maximum gap (seconds)')}</section>
 {number('domainLimit','Recipients per domain · rolling 24 hours')}
 {!valid&&<p role="alert">Use whole numbers. New contacts must fit the daily limit, and the maximum gap must be at least the minimum. {!sandbox&&'Live requires at least 300 seconds.'}</p>}</article>
 <article><h3><ShieldCheck/>Sender details</h3>
 <label>Business name, contact and postal address<input id="oc-address" required placeholder="Included in every campaign email" maxLength={400} value={settings.identity||''} onChange={e=>update({identity:e.target.value})}/></label>
 <p>Live emails include your business details and instructions to reply REMOVE. Testing omits this line.</p></article>
 </div>
 <div><article className={'oc-forecast'+(volume>room?' over':'')}><div><Mailbox/>Daily estimate<button onClick={()=>go(4)}>{count??'—'} healthy <ArrowUpRight/></button></div>
 <strong>{known?fmt(estimatedFresh):'—'}</strong>estimated new contacts per day
 <div className="oc-bar"><i style={{width:room?Math.min(100,100*volume/room)+'%':'0%'}}/></div>
 <div><span>All {drafts.length} steps at full volume</span><b>{known?fmt(volume):'—'}</b></div>
 <div><span>Slots per mailbox</span><b>{valid?fmt(available):'—'}</b></div>
 <div><span>{budget==null?'Window capacity':'Capacity with domain limits'}</span><b>{known?fmt(room):'—'}</b></div>
 <p>{!known?'Check hours, limits and mailbox health.':!count?'No healthy mailboxes available.':volume>room?'Planned volume exceeds capacity by '+fmt(volume-room)+'. Reduce new contacts or review your limits.':budget==null?'Set a domain limit to refine this estimate.':'Estimate before manual mail, prior domain usage and unavailable stage slots.'}</p>
 </article>
 <article className="oc-timing"><h3><Clock3/>Campaign timing</h3><p>India time (IST) · Leave both dates blank to run continuously after publication.</p>
 <label>Start automatically from<input type="datetime-local" value={settings.startAt||''} onChange={e=>update({startAt:e.target.value})}/></label>
 <label><span><PauseCircle/>Schedule a pause</span><input id="oc-pauseAt" type="datetime-local" value={pauseAt} onChange={e=>setPauseAt(e.target.value)}/></label>
 {pauseAt&&<button onClick={()=>setPauseAt('')}>Clear scheduled pause</button>}
 <p>Publish to apply dates. For an immediate stop, use Pause campaign above.</p></article>
 <article><h3><AlertTriangle/>Before sending</h3><p>Check contacts with recorded consent and review your sequence. Selection runs {sandbox?'on each worker cycle':'about every five minutes'} on sending days.</p><div className="ol-line"><button onClick={()=>go(5,{controls:true})}>Review consent</button><button onClick={()=>go(2)}>Edit drafts <ArrowRight/></button></div></article></div></div>
}
