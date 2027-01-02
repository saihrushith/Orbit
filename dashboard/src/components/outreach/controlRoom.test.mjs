import {test,expect} from 'vitest';
import {campaign,resumeBlocker,upcoming} from './campaignStatus.js';

const data=()=>({config:{revision:3,version_id:1,value:{settings:{startAt:'2026-12-30T09:00'}}},live:true,review:{revision:3,domains:[{healthy:'1'}],queue:{pending:'2',manual:'2'},audience:{fresh:'0'}}});
test('Manual work alone cannot make an idle campaign appear active',()=>{
 const info=data();
 expect(campaign(info)[0]).toBe('Waiting for contacts');
 info.review.queue.pending='3';
 expect(campaign(info)[0]).toBe('Automation on');
 info.review.domains[0].healthy='0';
 expect(campaign(info)[0]).toBe('No healthy senders');
});
test('Schedule, pause and delivery state take precedence over queued work',()=>{
 const info=data();
 info.review.gate='Scheduled start';
 expect(campaign(info)[1]).toContain('09:00 IST');
 info.review.gate='Scheduled pause';
 expect(campaign(info)[0]).toBe('Scheduled pause');
 info.live=false;
 expect(campaign(info)[0]).toContain('Delivery off');
 info.config.paused=true;
 expect(campaign(info)[0]).toBe('Campaign paused');
});
test('Unverified status cannot appear active',()=>{
 const info=data();
 info.review.revision=4;
 expect(campaign(info)[0]).toBe('Status unavailable');
 info.review=null;
 expect(campaign(info)[0]).toBe('Status unavailable');
});
test('Testing resumes against its own verified revision, regardless of the shared drafts revision',()=>{
 const info={...data(),shared:{revision:0}};
 expect(resumeBlocker(info)).toBe('');
 expect(resumeBlocker({...info,stale:true})).toBe('Refresh to check campaign status');
 info.review.revision=0;
 expect(resumeBlocker(info)).toBe('Refresh to check campaign status');
});
test('Upcoming mail retrieves the earliest three beyond the first page',async()=>{
 expect(await upcoming(0)).toEqual([]);
 expect(await upcoming(200,async(op,args)=>{
   expect(op).toBe('queue');
   expect(args).toEqual({state:'pending',offset:197});
   return [3,2,1]
 })).toEqual([1,2,3]);
 await expect(upcoming(3,async()=>[2,1])).rejects.toThrow('Queue changed');
});
