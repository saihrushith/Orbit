import {expect,test} from 'vitest';
import {summary,progress} from './analytics.js';
test('Rates use accepted emails, separating manual replies and first sends',()=>{
 const result=summary({sent:10,manual:4,direct:1,fresh:4,followups:2,steps:{1:2},bounced:2,replies:3});
 expect(result).toMatchObject({'Est. delivery':'80.0%','Bounce rate':'20.0%','Response rate':'30.0%','New manual':3,'Replies by hand':1,'Follow-up 1':2,'Follow-up 4':0})
});
test('No false delivery percentage with no sends or late bounces',()=>{
 expect(summary({bounced:2})['Est. delivery']).toBe('—');
 expect(summary({sent:1,bounced:2})['Est. delivered']).toBe(0)
});
test('Today includes pending and failures, separate from future jobs',()=>{
 expect(progress([{step:1,sent:100,today:8,pending:3,failed:1,remaining:20}])[0]).toMatchObject({'Due today':12,'Still queued':20})
});
