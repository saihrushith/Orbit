import {sandbox} from './environment';
import Testing from './Testing';
import React,{useState,useRef} from 'react';
import RichEmailEditor from '../RichEmailEditor';
import {sanitizeEmailHtml} from '../../lib/security';
import {outreachPlaceholders} from '../../lib/outreachEmail';
import {Library,LetterPreview,htmlOf,textOf} from './Studio';
import {istTimestamp,senderName,joinLetter,render,aliases} from './planner';
import {request} from './Panels';
import './DraftStudio.css';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const normalize=html=>(html||'').replace(/\{\{?\s*(First Name|Last Name|Full Name|Email|LinkedIn URL)\s*\}\}?/gi,(_,s)=>'{'+({'first name':'F1','last name':'F2','full name':'Full name',email:'Email ID','linkedin url':'Linkdln Link'}[s.toLowerCase()])+'}').replace(/\{\{([^{}]+)\}\}/g,'{$1}');
const letter=i=>String.fromCharCode(65+i);
function standaloneSubject(raw,step,earlier){
 const subject=raw.replace(/^(?:\s*re\s*:\s*)+/i,'').trim()||raw;
 if(!step||!earlier.some(x=>x.subject.trim().toLowerCase()===subject.toLowerCase()))return subject;
 return (step===1?'Following up on ':step===2?'A quick question about ':('Follow-up '+step+' · '))+subject
}
export default function DraftStudio({initialVersion,testing,info,execute,saving,go,message,settings,step,setStep,drafts,setDrafts,rich,setRich,signature,setSignature,footerHtml,setFooter,subject,setSubject,gaps,setGaps,design,setDesign,row,previewSettings,setPreview}){
 const [previewTime]=useState(()=>Date.now());
 const [key,choose]=useState(initialVersion||'A'),[code,source]=useState(false),[panel,open]=useState(testing?'Testing mode':'Emails');
 const [history,list]=useState(null),[results,show]=useState(null);
 const {sender='',senderId='',values={},to='',minutes={}}=previewSettings;
 const field=k=>value=>setPreview(prev=>({...prev,[k]:value}));
 const setSender=field('sender'),setSenderId=field('senderId'),fill=field('values'),setTo=field('to');
 const [footerCode,raw]=useState(false),intent=useRef(null);
 const variants=design.variants||[],current=variants.find(v=>v.key===key);
 const patch=x=>setDesign({...design,...x});
 const change=x=>patch({variants:variants.map(v=>v===current?{...v,...x}:v)});
 const override=current?.steps?.[step]||{};
 const edit=x=>change({steps:{...current.steps,[step]:{...override,...x}}});
 const baseTitle=step?design.subjects?.[step]||'':subject;
 const title=override.subject??baseTitle;
 const initial=current?.steps?.[0]?.subject||subject;
 const actual=step?title||baseTitle||initial:initial;
 const body=override.body??drafts[step];
 const html=override.body!==undefined?override.html:rich[step]||htmlOf(body);
 const gap=override.gap??gaps[step-1];
 const boxes=info?.boxes.filter(b=>b.enabled)||[],box=boxes.find(b=>String(b.id)===senderId);
 const name=senderName(design.sender||box?.display_name||sender)||'Sample sender';
 const sample={...row,...values,'Sender Name':name};
 const columns=[...new Set([...Object.keys(aliases),...Object.keys(row),'Sender Name'])];
 const used=outreachPlaceholders([normalize(actual),normalize(html||''),normalize(footerHtml||signature)]);
 const unknown=used.filter(k=>!columns.includes(k));
 const safe=Object.fromEntries(Object.entries(sample).map(([k,v])=>[k,esc(v)]));
 const brand=i=>i?'':(design.logo&&/^https:\/\//i.test(design.logo)?'<img width="160" alt="Logo" src="'+esc(design.logo)+'">':'')+(design.disclaimer?'<p style="font-size:11px">'+esc(design.disclaimer).replace(/\n/g,'<br>')+'</p>':'');
 const messages=[];
 drafts.forEach((base,i)=>{
   const o=current?.steps?.[i]||{};
   const text=o.body??base;
   const markup=o.body!==undefined?o.html||htmlOf(text):rich[i]||htmlOf(text);
   const sub=i?o.subject||design.subjects?.[i]||initial:initial;
   const fields=outreachPlaceholders([normalize(sub),normalize(markup),normalize(footerHtml||signature)]);
   messages.push({subject:standaloneSubject(render(normalize(sub),sample),i,messages),valid:!!initial.trim()&&!!text.trim()&&fields.every(k=>columns.includes(k)),
    body:render(normalize(text.trimEnd()+'\n\n'+signature.trimStart()),sample)+(!i&&design.disclaimer?'\n\n'+design.disclaimer:''),
    html:render(normalize(joinLetter(markup,footerHtml||htmlOf(signature))),safe)+brand(i)})
 });
 const earlier=messages.slice(0,step).reverse();
 let {html:preview,body:plain,subject:previewTitle}=messages[step];
 for(const [index,item] of earlier.entries()){
   const n=step-index-1;
   const fields=[['From',name+(box?' <'+box.address+'>':'')],['Sent',new Date(previewTime-(step-n)*60000).toLocaleString('en-US',{timeZone:'Asia/Kolkata',dateStyle:'full',timeStyle:'short'})],['To',to||sample['Email ID']||sample['Full name']],['Subject',item.subject]];
   preview+='<div style="border-top:1px solid #999;margin:18px 0 10px"></div><p>'+fields.map(([k,v])=>'<b>'+k+':</b> '+esc(v)).join('<br>')+'</p>'+item.html;
   plain+='\n\n----------------\n'+fields.map(([k,v])=>k+': '+v).join('\n')+'\n\n'+item.body
 }
 const ready=!!body.trim()&&!!initial.trim()&&!unknown.length;
 const test={box:box?.id,to:to.trim(),subject:previewTitle,body:plain,html:preview};
 const excluded=design.excluded||[];
 const [sectorName,renameSector]=useState('');
 function restore(v){
   setDrafts(v.drafts);setRich(v.rich||[]);setSignature(v.signature);setFooter(v.footerHtml||'');setGaps(v.gaps);setSubject(v.subject);
   setPreview(v.design?.preview||{});setDesign(v.design||{});setStep(0);choose('A');source(false);open('Emails')
 }
 function write(value,sub){
   const text=textOf(sanitizeEmailHtml(value));
   if(current){edit({html:value,body:text,...(sub===undefined?{}:{subject:sub})});return}
   setRich(drafts.map((_,i)=>i===step?value:rich[i]||''));setDrafts(drafts.map((d,i)=>i===step?text:d));
   if(sub!==undefined)rename(sub)
 }
 function rename(value){
   if(current)edit({subject:value});
   else if(!step)setSubject(value);
   else patch({subjects:drafts.map((_,i)=>i===step?value:design.subjects?.[i]||'')})
 }
 function remove(){
   if(!window.confirm('Delete this follow-up and its timing from every version in this draft?'))return;
   const omit=arr=>drafts.map((_,i)=>arr?.[i]).filter((_,i)=>i!==step);
   patch({subjects:omit(design.subjects),variants:variants.map(v=>({...v,steps:omit(v.steps)}))});
   field('minutes')(Object.fromEntries(Object.entries(minutes).filter(([k])=>Number(k)!==step).map(([k,v])=>[Number(k)>step?Number(k)-1:k,v])));
   setRich(omit(rich));setDrafts(omit(drafts));setGaps(gaps.filter((_,i)=>i!==step-1));setStep(step-1);source(false)
 }
 function sendTest(){
   if(!window.confirm('Send this test from '+box.address+' to '+test.to+' using manual mail?'))return;
   execute(async()=>{
     const content=JSON.stringify(test);
     if(intent.current?.content!==content)intent.current={content,id:crypto.randomUUID()};
     await request('manual',{...test,independent:true,requestId:intent.current.id});
     intent.current=null;return 'Test queued. Check Mail operations for the result.'
   })
 }
 const active=[{off:design.off},...variants].filter(v=>!v.off&&!v.sector);
 const canDisable=!!current?.sector||active.length>1;
 return <div className="draft-work">
 <article className="draft-actions">
 <div className="olab-days">{['Emails','Footer and sender','Testing mode','Versions & results'].map(p=><button key={p} data-footer-tab={p==='Footer and sender'?true:undefined} aria-pressed={panel===p} onClick={()=>open(p)}>{p}</button>)}</div>
 <div className="olab-days">
 <button disabled={!info||saving} onClick={()=>execute(async()=>{const copy=await request('draftCopy');if(!copy)return 'No saved draft copy yet.';
 if(window.confirm('Replace edits with the team draft from '+istTimestamp(copy.created_at)+' IST'+'?')){restore(copy.value)}return ''})}>Restore draft</button>
 <button disabled={!info||saving} onClick={()=>{if(window.confirm('Discard local changes and return to the published sequence?'))restore(info.config.version_id?info.config.value:{subject:'',drafts:['','','',''],signature:'Regards,\n{Sender Name}\nOrbit Migration Advisory',gaps:[2,3,3]})}}>Undo changes</button>
 </div><small>Save drafts includes your test settings and sample fields. The team can open this copy in Live and Testing.</small></article>
 {panel==='Versions & results'&&<article><h3>Version history</h3>
 <div className="olab-days"><button onClick={()=>execute(async()=>{list(await request('versions'));return ''})}>Versions</button>
 <button onClick={()=>execute(async()=>{show(await request('variantResults'));return ''})}>Compare results</button></div>
 {results&&<table><thead><tr>{['Version','Subject','Assigned','First sent','Replied','Bounced'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{results.map(r=><tr key={r.id}>{[r.letter+' · '+r.id,r.subject,r.assigned,r.sent,r.replies,r.bounced].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table>}
 {history&&<div className="studio-versions">{history.length?history.map(v=><button key={v.id} onClick={()=>execute(async()=>{
 if(!window.confirm('Load this published version as a new single-version draft?'))return '';
 const old=await request('version',{id:v.id});
 restore({subject:old.subject,signature:old.signature,footerHtml:old.footer_html,drafts:old.steps.map(d=>d.body),rich:old.steps.map(d=>d.html),gaps:old.steps.slice(1).map(d=>d.gap_days),design:{...old.branding,subjects:old.steps.map(d=>d.subject)}});return 'Version loaded for editing'
 })}>v{v.id} · {v.subject} · {istTimestamp(v.created_at)} IST</button>):'No saved versions yet.'}</div>}
 </article>}
 {panel==='Testing mode'&&<article>
 <h3>Test delivery</h3>
 <section><label>From mailbox<select value={box?.id||''} onChange={e=>setSenderId(e.target.value)}><option value="">Select mailbox</option>{boxes.map(b=><option key={b.id} value={b.id}>{b.address}</option>)}</select></label>
 <label>Send only to<input type="email" placeholder="Your test address" value={to} onChange={e=>setTo(e.target.value)}/></label>
 <label>Test version<select value={key} onChange={e=>choose(e.target.value)}>{['A',...variants.map(v=>v.key)].map(k=><option key={k}>{k}</option>)}</select></label></section>
 <Testing minutes={minutes} set={field('minutes')} {...{box,to,info,saving,execute}} version={key} steps={messages}/>
 </article>}
 {panel!=='Testing mode'&&panel!=='Versions & results'&&<div className="draft-space">
 <article><div className="studio-head"><h3>{panel==='Emails'?'Shared sequence':'Footer and sender'}</h3>
 {panel==='Emails'&&info?.mailStudio&&<Library value={{subject:actual,body,html}} apply={v=>write(v.html||htmlOf(v.body),v.subject)} execute={execute}/>}</div>
 <div className="olab-days studio-tabs">{drafts.map((_,i)=><button key={i} aria-pressed={step===i} onClick={()=>{setStep(i);source(false)}}>{i?'Follow-up '+i:'Initial email'}</button>)}
 {panel==='Emails'&&<button onClick={()=>{setGaps([...gaps,gaps.length?3:2]);setDrafts([...drafts,'']);setStep(drafts.length);source(false)}}>+ Follow-up</button>}</div>
 {panel==='Emails'?<>
 <div className="olab-days">{[{key:'A',off:design.off},...variants].map(v=><button key={v.key} aria-pressed={key===v.key} onClick={()=>{choose(v.key);source(false)}}>Version {v.key}{v.off?' · Off':''}</button>)}
 {variants.length<25&&<button onClick={()=>{const id=Array.from({length:25},(_,i)=>letter(i+1)).find(k=>!variants.some(v=>v.key===k));patch({variants:[...variants,{key:id,steps:{},off:true}]});choose(id)}}>+ Add version</button>}</div>
 <details className="dv-options"><summary>Manage sectors · {excluded.length} excluded</summary>
 <p>Excluding a sector stops new assignments after publishing. Existing sequences continue. Contacts in multiple sectors are excluded if any of them is excluded.</p>
 <div className="olab-days">{info?.sectors.map(s=><button key={s.id} onClick={()=>patch({excluded:excluded.includes(s.id)?excluded.filter(k=>k!==s.id):[...excluded,s.id]})}>{excluded.includes(s.id)?'Restore':'Exclude'} {s.name}</button>)}</div>
 <section><label>New sector name<input value={sectorName} onChange={e=>renameSector(e.target.value)}/></label><button disabled={!sectorName.trim()||saving} onClick={()=>execute(async()=>{await request('sharedSector',{name:sectorName.trim()});renameSector('');return 'Sector added to Contacts'})}>Add sector</button></section>
 </details>
 {variants.length>0&&<div className="dv-options">
 <label><input type="checkbox" checked={!(current?current.off:design.off)} disabled={!canDisable&&!(current?current.off:design.off)} onChange={e=>current?change({off:!e.target.checked}):patch({off:!e.target.checked})}/> Give version {key} to new contacts</label>
 {current&&<>
 <section><label>Audience<select value={current.sector||''} disabled={!canDisable&&!current.off} onChange={e=>change({sector:e.target.value,cap:null})}><option value="">Shared campaign</option>{info?.sectors.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 {current.sector&&<label>Sector daily limit<input type="number" min="0" placeholder="Shared capacity" value={current.cap??''} onChange={e=>change({cap:e.target.value===''?null:Number(e.target.value)})}/></label>}</section>
 <p>Unedited fields follow A. Enabled sector versions take priority over shared versions. A contact in several matching sectors uses the oldest sector. New contacts receive a random active version for their audience.</p>
 <div className="olab-days"><button onClick={()=>change({steps:{...current.steps,[step]:{}}})}>Use version A for this email</button>
 <button disabled={!canDisable&&!current.off} onClick={()=>{if(window.confirm('Remove this version from the draft?')){patch({variants:variants.filter(v=>v!==current)});choose('A')}}}>Remove version {key}</button></div>
 </>}</div>}
 <section className="dv-fields"><label>{step?'Follow-up subject':'Initial subject'}<input id="oc-subject" value={title} placeholder={step?previewTitle:'Subject for the sequence'} onChange={e=>rename(e.target.value)}/></label>
 {step>0&&<label>{sandbox?'Minutes':'Working days'} after previous email<input type="number" min="0" max="90" value={gap} onChange={e=>{const n=e.target.value===''?'':Number(e.target.value);if(current)edit({gap:n});else setGaps(gaps.map((x,i)=>i===step-1?n:x))}}/></label>}</section>
 <div className="studio-head"><strong>Email</strong><button aria-pressed={code} onClick={()=>source(!code)}>{code?'Back to writing':'HTML code'}</button></div>
 {code?<textarea className="dv-html" aria-label="Email HTML" value={html} onChange={e=>write(e.target.value)} spellCheck={false}/>:<RichEmailEditor key={key+step} label="Campaign message" fields={columns} html={html} onChange={write}/>}
 <p>Enter starts a paragraph. Shift+Enter starts a new line. HTML uses email-safe formatting.</p>
 {unknown.length>0&&<p role="alert">Unknown fields · {unknown.join(', ')}</p>}
 <div className="studio-extras">
 {step>0&&<><button onClick={()=>{if(!body||window.confirm('Replace with the previous email?'))write(current?.steps?.[step-1]?.html||rich[step-1]||htmlOf(drafts[step-1]))}}>Copy previous email</button>
 <button onClick={remove}>Delete this follow-up</button></>}</div>
 <button onClick={()=>go(0)}>Daily limit · {settings.fresh} new contacts per mailbox · Edit in Schedule</button>
 </>:<>
 <label>Sender name in signature<input placeholder="Use each mailbox name" value={design.sender||''} onChange={e=>patch({sender:e.target.value})}/></label>
 <p>Use {'{Sender Name}'} for the selected mailbox. A name entered above overrides it across the campaign.</p>
 <div className="studio-head"><strong>Signature</strong><button onClick={()=>raw(!footerCode)}>{footerCode?'Back to writing':'HTML code'}</button></div>
 {footerCode?<textarea className="dv-html" aria-label="Signature HTML" value={footerHtml||htmlOf(signature)} onChange={e=>{setFooter(e.target.value);setSignature(textOf(sanitizeEmailHtml(e.target.value)))}}/>:<RichEmailEditor label="Signature" fields={['Sender Name']} html={footerHtml||htmlOf(signature)} onChange={h=>{setFooter(h);setSignature(textOf(h))}}/>}
 <p>The signature appears on every step. The optional logo and disclaimer below appear on the first email only.</p>
 <label>Logo (HTTPS image address)<input type="url" value={design.logo||''} onChange={e=>patch({logo:e.target.value})}/></label>
 <label>Disclaimer<textarea rows={5} value={design.disclaimer||''} onChange={e=>patch({disclaimer:e.target.value})}/></label>
 </>}
 </article>
 <article className="draft-preview"><h3>Preview · {key} · {step?'Follow-up '+step:'Initial email'}</h3>
 <label>Test mailbox<select value={box?.id||''} onChange={e=>setSenderId(e.target.value)}><option value="">Sample sender</option>{boxes.map(b=><option key={b.id} value={b.id}>{b.display_name} · {b.address}</option>)}</select></label>
 {!box&&<label>Preview sender<input placeholder="Sample sender" value={sender} onChange={e=>setSender(e.target.value)}/></label>}
 <details><summary>Edit sample contact · {used.filter(k=>k!=='Sender Name').length} fields</summary>
 {used.filter(k=>k!=='Sender Name').map(k=><label key={k}>{k}<input aria-label={'Sample value for '+k} value={sample[k]??''} onChange={e=>fill({...values,[k]:e.target.value})}/></label>)}
 <button onClick={()=>fill({})}>Reset sample</button></details>
 {step>0&&<small>Each follow-up is a new email with earlier messages quoted below. Use a distinct subject for each step.</small>}
 <LetterPreview html={preview} subject={previewTitle}/>
 <label>Test email address<input type="email" value={to} onChange={e=>setTo(e.target.value)}/></label>
 <div className="studio-extras"><button className="ol-primary" disabled={!ready||saving||!box||!info?.live||info?.config.manual_paused||!/^\S+@\S+\.\S+$/.test(to.trim())} onClick={sendTest}>Send test</button>
 <button disabled={!ready||!info} onClick={()=>go(8,test)}>Prepare test email</button>
 <button disabled={!body} onClick={async()=>{try{await navigator.clipboard.writeText(plain);message('Preview copied')}catch{message('Select the preview text to copy it.')}}}>Copy preview</button></div>
 <p>{!ready?'Add a subject and body and check the merge fields.':!box?'Choose a mailbox to send a test.':info?.config.manual_paused?'Manual mail is paused.':'Tests use manual mail and the sample values.'} Edit sender details and opt-out wording in Signature &amp; branding.</p>
 </article></div>}
 </div>
}
