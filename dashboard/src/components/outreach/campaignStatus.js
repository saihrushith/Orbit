export function campaign(info){
 const {config,review:r}=info;
 if(config.paused)return ['Campaign paused','New campaign messages and follow-ups are on hold.','hold'];
 if(!info.live)return ['Service connected · Delivery off','The service cannot submit messages while delivery or sync is off.','hold'];
 if(!r||r.revision!==config.revision||info.stale)return ['Status unavailable','Refresh to check the saved campaign and mailbox health.','hold'];
 if(r.gate==='Scheduled start')return ['Scheduled start','Starts '+config.value.settings.startAt.replace('T',' ')+' IST, subject to IST sending hours.','idle'];
 if(r.gate==='Scheduled pause')return ['Scheduled pause','Clear the pause in Schedule to continue.','hold'];
 if(!config.version_id||r.gate)return ['Setup needed','Publish the schedule and email sequence to enable automatic selection.','hold'];
 if(!r.domains.some(d=>+d.healthy))return ['No healthy senders','Check mailbox connections and domain holds.','hold'];
 const pending=+r.queue.pending-Number(r.queue.manual);
 if(!pending&&!+r.audience.fresh)return ['Waiting for contacts','No campaign mail pending or new consented contacts available.','idle'];
 return ['Automation on',pending?pending.toLocaleString()+' campaign messages pending. Delivery follows IST sending hours and limits.':'New contacts are checked about every five minutes on sending days.','active']
}

export function resumeBlocker(info){
 if(!info)return 'Connecting';
 const {config,review}=info;
 if(!info.live)return 'Delivery is off';
 if(!config.version_id)return 'Publish the campaign first';
 if(!review||info.stale||review.revision!==config.revision)return 'Refresh to check campaign status';
 if(review.gate==='Scheduled pause')return 'Clear the scheduled pause and publish';
 if(review.gate&&review.gate!=='Scheduled start')return review.gate;
 if(+review.queue.uncertain)return 'Review uncertain sends';
 if(!review.domains.some(d=>+d.healthy>0))return 'Check mailbox health';
 return '';
}

// The API orders pending mail latest first. Read the tail and reject a
// truncated snapshot when the queue changes between review and retrieval.
export async function upcoming(count,request){
 if(!count)return [];
 const offset=Math.max(0,count-3);
 if(offset>10000000)throw Error('Open Mail operations to review this queue.');
 const rows=await request('queue',{state:'pending',offset});
 if(rows.length!==count-offset)throw Error('Queue changed. Refresh for updated times.');
 return rows.reverse()
}
