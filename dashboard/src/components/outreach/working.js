export const defaults={
 settings:{boxes:100,fresh:30,start:'09:00',end:'17:00',min:300,max:304,limit:100},
 days:[0,1,2,3,4],holidays:[],pauseAt:'',drafts:['','','',''],gaps:[1,1,1],
 subject:'',signature:'Regards,\n{Sender Name}\nOrbit Migration Advisory',rich:[],footerHtml:'',design:{}
};
export function working(config,sections,enabled){
 const v={...defaults,...config.value};
 for(const {section,value} of sections){
   if(section==='calendar'){
     v.holidays=value.holidays;v.previewStart=value.previewStart||'';
     v.gaps=v.gaps.map((g,i)=>value.gaps[i]??g)
   }else Object.assign(v,value)
 }
 v.settings={...v.settings,boxes:enabled||v.settings.boxes||1};
 return {...v,footerHtml:v.footerHtml||'',pauseAt:v.pauseAt||'',design:v.design||{},rich:v.rich||[]}
}
export function split({settings,days,pauseAt,holidays,previewStart,gaps,drafts,subject,signature,rich,footerHtml,design}){
 return {schedule:{settings,days,pauseAt},calendar:{holidays,gaps,previewStart:previewStart||''},drafts:{drafts,subject,signature,rich,footerHtml,design,gaps}}
}

// Normalize both Australian entry and ISO dates without applying a time zone.
export function holidayEntries(existing,picker,text){
 const all=new Set(existing),invalid=[];
 for(const token of [picker,...text.trim().split(/[\s,;]+/)].filter(Boolean)){
   const local=/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(token);
   const date=local?local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0'):token;
   if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)invalid.push(token);
   else all.add(date)
 }
 return {dates:[...all].sort(),invalid}
}
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const equal=(a,b)=>canonical(a)===canonical(b);

export async function keepVerified(request,section,value,revision,stamp){
 const payload=JSON.parse(JSON.stringify(value));
 let receipt,problem;
 try{receipt=await request('keep',{section,value:payload,revision,stamp})}
 catch(e){problem=e}
 const rows=await request('work').catch(()=>null);
 const row=rows?.find(r=>r.section===section);
 if(!row||Number(row.revision)!==revision||!row.stamp||!equal(row.value,payload)||(!problem&&row.stamp!==receipt?.stamp)){
   throw problem||Error('Could not verify the saved '+section+'. Keep this page open and retry.')
 }
 return row
}

// Sector identifiers are local to each database. Never match them by numeric ID.
export async function testDesign(design,shared,local,create){
 const mapping=new Map();
 const ids=[...(design.excluded||[]),...(design.variants||[]).map(v=>v.sector)].filter(Boolean);
 for(const id of new Set(ids)){
   const name=shared.find(s=>String(s.id)===String(id))?.name;
   if(!name)throw Error('Check the shared sector selection before testing.');
   const target=local.find(s=>s.name.toLowerCase()===name.toLowerCase())||await create(name);
   mapping.set(id,target.id)
 }
 return {...design,excluded:(design.excluded||[]).map(id=>mapping.get(id)),variants:(design.variants||[]).map(v=>v.sector?{...v,sector:mapping.get(v.sector)}:v)}
}
