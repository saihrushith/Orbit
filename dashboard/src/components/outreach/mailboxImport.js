const aliases={
 address:['email','emailid','emailaddress','address','mailbox','mailboxaddress','username','emal','mailid','mail'],
 password:['password','mailpassword','emailpassword','mailboxpassword','apppassword','smtppassword','pass','pwd'],
 name:['name','sendername','displayname','fullname','fromname']
};
const canonical=value=>String(value??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const validEmail=value=>value.length<=254&&/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);
export function mailboxSheet(raw){
 const start=raw.findIndex(row=>row.some(v=>String(v??'').trim()));
 if(start<0)throw Error('The first worksheet is empty.');
 const first=raw[start];
 const mapping=Object.fromEntries(Object.entries(aliases).map(([key,names])=>[key,first.findIndex(v=>names.includes(canonical(v)))]));
 const headerless=first.some(v=>validEmail(String(v??'').trim()));
 if(headerless){
   mapping.address=first.findIndex(v=>validEmail(String(v??'').trim()));
   mapping.password=first.length===2?1-mapping.address:-1;
   mapping.name=-1;
 }
 const offset=start+(headerless?0:1);
 const rows=raw.slice(offset);
 if(!rows.some(row=>row.some(Boolean)))throw Error('Add at least one mailbox below the headers.');
 // Keep raw header values in the worker, even when a password appears on row one.
 const headers=Array.from(first,(_,i)=>{
   const role=headerless?null:Object.keys(mapping).find(key=>mapping[key]===i);
   return 'Column '+(i+1)+(role?' · '+role:'');
 });
 return {headers,mapping,rows,offset};
}
export function validMapping({address,password,name}){
 return address>=0&&password>=0&&address!==password&&(name===-1||(name>=0&&name!==address&&name!==password));
}
export function mailboxRows(rows,map,offset){
 if(!validMapping(map))throw Error('Choose different columns for email and password.');
 const accounts=[],issues=[],seen=new Set();
 rows.forEach((row,i)=>{
   if(!row.some(Boolean))return;
   const line=offset+i+1;
   const address=String(row[map.address]??'').trim().toLowerCase();
   const password=String(row[map.password]??'');
   const name=String(row[map.name]??'').trim();
   const problem=!validEmail(address)?'Missing or invalid email':!password.trim()?'Missing password':seen.has(address)?'Duplicate email':null;
   if(problem){issues.push('Row '+line+' · '+problem);return}
   seen.add(address);accounts.push({address,password,name,line});
 });
 return {accounts,issues};
}
