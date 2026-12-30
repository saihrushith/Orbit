export const rate=(n,base)=>base?((n||0)*100/base).toFixed(1)+'%':'—';
export const stage=n=>n===-1?'Manual':n?'Follow-up '+n:'First email';
export function summary(row={},depth=4){
 const {sent=0,fresh=0,followups=0,manual=0,direct=0,bounced=0}=row;
 const estimated=Math.max(0,sent-bounced);
 const steps=Object.fromEntries(Array.from({length:depth},(_,i)=>[stage(i+1),row.steps?.[i+1]||0]));
 return {'First email':fresh,...steps,'Follow-ups':followups,'New manual':manual-direct,'Replies by hand':direct,
   Sent:sent,'Est. delivered':estimated,'Est. delivery':rate(estimated,sent),Bounced:bounced,'Bounce rate':rate(bounced,sent),
   Incoming:row.incoming||0,'Matched incoming':row.matched||0,'Other incoming':row.other||0,'Automated replies':row.automated||0,'Unique replies':row.replies||0,'Response rate':rate(row.replies,sent),
   Hot:row.hot||0,Warm:row.warm||0,Cold:row.cold||0,Qualified:row.qualified||0,Meetings:row.meetings||0}
}
export function progress(rows){
 return rows.map(r=>({Step:stage(r.step),'Due today':r.today+r.pending+r.failed,'Sent today':r.today,'Pending due':r.pending,
   'Failed today':r.failed,'Sent overall':r.sent,'Still queued':r.remaining,'Replied after':r.replies||0,'Bounced after':r.bounced||0}))
}
