import { test } from 'vitest';
import {allocate,capacity,detect,review,render,timeline} from './planner.js';
test('Orbit Outreach contact review, allocation and calendar',()=>{
function check(ok,description){if(!ok)throw Error(description);}
const headers=['Email ID','Website','State','First Name'];
const rows=[['a@a.com','https://www.test.com/','WA','Alice'],[' A@a.com '],['bad'],['b@a.com','test.com',''],['c@a.com','test.com','NT']];
const result=review(headers,rows,detect(headers));
check(result.invalid[0]===4 && result.duplicates[0]===3,'row numbers');
check(result.contacts.every(c=>c.zone==='Asia/Kolkata'),'zones');
check(render('Hi {F1}{missing}',result.contacts[0].row)==='Hi Alice','alias');
const plan=allocate(result.contacts,[{id:1,room:2},{id:2,room:2}]);
check(plan.selected.length===2 && plan.deferred.length===1 && plan.selected[0].sender!==plan.selected[1].sender,'company rotation');
check(allocate(result.contacts,[{id:1,room:0}]).selected.length===0,'zero fresh');
check(capacity('09:00','17:00',304)===95,'eight hours');
check(capacity('09:00','09:05',300)===1,'exclusive end');
check(timeline('2026-12-25',[0,1,2,3,4],['2026-12-28'],[1,2]).join()==='2026-12-25,2026-12-29,2026-12-31','holiday weekend');
check(!timeline('2026-12-25',[],[],[1]).length,'no working days');

});
test('city names keep IST and malformed addresses stay out of batches',()=>{
 const headers=['Email ID','State'];
 const result=review(headers,[['valid@example.org','Perth'],['bad@example.1','WA']],detect(headers));
 if(result.contacts.length!==1||result.contacts[0].zone!=='Asia/Kolkata'||result.invalid[0]!==3)throw Error('Unexpected review');
});

import {senderName,joinLetter,istTimestamp} from './planner.js';
test('Sender display name capitalizes only the first letter',()=>{
 for(const [input,output] of [['sophia','Sophia'],['éva','Éva'],['McKay','McKay'],['aLi','ALi'],['','']]){
   if(senderName(input)!==output)throw Error('Unexpected sender capitalization')
 }
});
test('Extra blank lines are removed only at the signature boundary',()=>{
 const a='<p>First</p><p><br></p><p>Last?</p>',b='<p>Kind regards,<br>Sophia</p><img src="logo">';
 if(joinLetter(a+'<br><p>&nbsp;</p>', '<div><br></div>'+b)!==a+'<div style="margin:12px 0 0">'+b+'</div>')throw Error('Unexpected signature spacing');
});

test('same day timing and holiday rollover',()=>{
 const dates=timeline('2027-01-01',[0,1,2,3,4],['2027-01-01'],[0,0,1]);
 if(dates.join()!=='2027-01-04,2027-01-04,2027-01-04,2027-01-05')throw Error('Unexpected sequence dates')
});

test('IST date changes at 18:30 UTC regardless of browser timezone',()=>{
 if(istTimestamp('2026-12-31T18:29:59Z')!=='2026-12-31 23:59:59'||istTimestamp('2027-01-01T05:30:00+11:00')!=='2027-01-01 00:00:00'||istTimestamp(null)!=='')throw Error('IST rollover');
});
