// "To" stays the primary reply address. Other visible recipients are editable in Cc.
export function replyRecipients(parent,headers){
 const clean=s=>s?.trim().toLowerCase();
 const [to,...other]=(headers?.replyTo?.length?headers.replyTo:[parent.sender]).map(clean);
 const exclude=new Set([to,clean(parent.sender),clean(parent.address)]);
 const cc=[...new Set([...other,...headers?.to||[],...headers?.cc||[]].map(clean).filter(s=>s&&!exclude.has(s)))];
 return {to,cc,known:Array.isArray(headers?.to)&&Array.isArray(headers.cc)};
}
