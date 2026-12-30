export const aliases = {
  'Full name':['name','contact name'], F1:['first name','given name'], F2:['last name','surname'],
  Designation:['job title','title','position'], 'Linkdln Link':['linkedin','linkedin link','linkedin url'],
  'Email ID':['email','work email','email address'], 'Company Name':['company','organisation','organization'],
  Website:['company website','domain'], 'Employee Size':['employees','headcount'], Industry:['sector'], State:['region','province']
};
const canonical = key => String(key).toLowerCase().replace(/[^a-z0-9]/g,'');
export function detect(headers) {
  return Object.fromEntries(Object.entries(aliases).map(([key,names])=>{
    const accepted = [key,...names].map(canonical);
    return [key,headers.findIndex(h=>accepted.includes(canonical(h)))];
  }));
}
const zones = {
  perth:'Perth',sydney:'Sydney',melbourne:'Melbourne',adelaide:'Adelaide',
  canberra:'Sydney',brisbane:'Brisbane',darwin:'Darwin',hobart:'Hobart',
  nsw:'Sydney', newsouthwales:'Sydney', act:'Sydney', australiancapitalterritory:'Sydney',
  vic:'Melbourne',victoria:'Melbourne',qld:'Brisbane',queensland:'Brisbane',
  wa:'Perth',westernaustralia:'Perth',sa:'Adelaide',southaustralia:'Adelaide',
  nt:'Darwin',northernterritory:'Darwin',tas:'Hobart',tasmania:'Hobart'
};
const personal = new Set(['gmail.com','outlook.com','hotmail.com','yahoo.com','icloud.com','live.com']);
function company(row,email) {
  const site = String(row.Website||'').toLowerCase().trim().replace(/^https?:\/\//,'').split(/[/:?#]/)[0].replace(/^www\./,'').replace(/\.$/,'');
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(site)) return site;
  const domain = email.split('@')[1];
  return personal.has(domain) ? canonical(row['Company Name']) || email : domain;
}
export function render(template,row) {
  return template.replace(/\{([^{}]+)\}/g,(_,field)=>Object.hasOwn(row,field.trim())?String(row[field.trim()]??''):'');
}
export function review(headers,lines,mapping,prior=[]) {
  const seen = new Set(prior);
  const contacts=[], duplicates=[], invalid=[];
  const fields=Object.entries(mapping).filter(([,index])=>index>=0);
  for (let i=0;i<lines.length;i++) {
    const cells=lines[i];
    if (!cells.some(v=>String(v??'').trim())) continue;
    const email=String(cells[mapping['Email ID']]??'').trim().toLowerCase();
    if (email.length>254||!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
      invalid.push(i+2);
      continue;
    }
    if(seen.has(email)) {
      duplicates.push(i+2);
      continue;
    }
    seen.add(email);
    const row=Object.fromEntries(headers.map((h,index)=>[h,cells[index]??'']));
    for(const [key,index] of fields) row[key]=cells[index]??'';
    const key=canonical(row.State);
    const city=Object.hasOwn(zones,key)?zones[key]:null;
    contacts.push({email,row,company:company(row,email),zone:'Australia/'+(city||'Sydney'),fallback:!city});
  }
  return {contacts,duplicates,invalid};
}
export function capacity(start,end,gap) {
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  const seconds=(minutes(end)-minutes(start))*60;
  return seconds>0 && gap>0 ? Math.ceil(seconds/gap) : 0;
}
// Fresh assignments are provisional. Follow-ups always reserve the original sender first.
export function allocate(contacts,mailboxes,previous=new Map()) {
  const used = new Map();
  const counts=mailboxes.map(()=>0);
  const selected=[];
  const deferred=[];
  const total=mailboxes.reduce((sum,m)=>sum+m.room,0);
  let cursor=0;
  for(const contact of contacts){
    if(selected.length>=total) break;
    let senders=used.get(contact.company);
    if(!senders){
      senders=new Set(previous.get(contact.company));
      used.set(contact.company,senders);
    }
    let found=false;
    for(let offset=0;offset<mailboxes.length;offset++){
      const i=(cursor+offset)%mailboxes.length;
      const box=mailboxes[i];
      if(counts[i]>=box.room || senders.has(box.id)) continue;
      counts[i]++;
      senders.add(box.id);
      selected.push({contact,sender:box.id});
      cursor=(i+1)%mailboxes.length;
      found=true;
      break;
    }
    if(!found) deferred.push(contact.email);
  }
  return {selected,counts,deferred};
}

export function timeline(first,days,holidays,gaps) {
  if(!first || !days.length || gaps.some(n=>!Number.isInteger(n)||n<1||n>90))return [];
  const dt=new Date(first+'T00:00:00Z');
  if(!Number.isFinite(+dt))return [];
  const skip=new Set(holidays);
  const date=()=>dt.toISOString().slice(0,10);
  const working=()=>days.includes((dt.getUTCDay()+6)%7)&&!skip.has(date());
  const advance=()=>dt.setUTCDate(dt.getUTCDate()+1);
  while(!working())advance();
  const dates=[date()];
  for(const gap of gaps){
    for(let n=0;n<gap;){
      advance();
      if(working())n++;
    }
    dates.push(date());
  }
  return dates;
}

export const senderName=value=>(value??'').trim().replace(/^\p{L}/u,letter=>letter.toUpperCase());

// Trim only empty editor lines at the join. Never alter spacing within
// the message, logo, disclaimer or signature.
export function joinLetter(body,footer){
 const blank=/(?:<br\s*\/?>|&nbsp;|&#160;|\s|<(?:p|div)(?:\s[^>]*)?>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/(?:p|div)>)/gi;
 const parts=value=>String(value||'').split(new RegExp('('+blank.source+')','gi'));
 const left=parts(body),right=parts(footer);
 let end=left.length-1,start=0;
 while(end>=0&&!left[end])end-=2;
 while(start<right.length&&!right[start])start+=2;
 const a=left.slice(0,end+1).join('').replace(/(?:<br\s*\/?>)+(<\/(?:p|div)>)$/i,'$1');
 const b=right.slice(start).join('').replace(/^(<(?:p|div)(?:\s[^>]*)?>)(?:<br\s*\/?>)+/i,'$1');
 if(!a||!b)return a||b;
 return a+'<div style="margin:12px 0 0">'+b+'</div>';
}
