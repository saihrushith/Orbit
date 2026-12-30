import {expect,test} from 'vitest';
import {working,split,holidayEntries,keepVerified,testDesign} from './working.js';
test('three follow-ups for new campaigns, existing sequences keep their depth',()=>{
 expect(working({},[],1).drafts).toHaveLength(4);
 const config={value:{drafts:['a','b'],gaps:[1]}};
 const schedule={section:'schedule',value:{settings:{fresh:12},days:[0]}};
 const calendar={section:'calendar',value:{holidays:['2027-01-01'],gaps:[0,2]}};
 const saved=working(config,[schedule,calendar],3);
 expect(saved.gaps).toEqual([0]);expect(saved.settings.fresh).toBe(12);
 expect(split(saved).drafts.settings).toBeUndefined();
 expect(split(saved).schedule.drafts).toBeUndefined();
 expect(config.value.gaps).toEqual([1]);
});

test('direct save combines picker and Australian or ISO pasted dates, deduplicates, and flags impossible dates',()=>{
 expect(holidayEntries(['2027-01-01'],'2027-01-26','1/1/2027, 26/01/2027;2028-02-29\n29/02/2027')).toEqual({
  dates:['2027-01-01','2027-01-26','2028-02-29'],invalid:['29/02/2027']
 })
});
test('verify the persisted values, revision and stamp before confirming a save',async()=>{
 const value={holidays:['2027-01-26'],gaps:[0,1,2]};
 const row={section:'calendar',stamp:'8',revision:'4',value:{gaps:value.gaps,holidays:value.holidays}};
 const persist=stored=>keepVerified(async op=>op==='keep'?{stamp:'8'}:stored,'calendar',value,4);
 expect(await persist([row])).toEqual(row);
 for(const stale of [[],[{...row,revision:3}],[{...row,stamp:'7'}],[{...row,value:{...value,holidays:[]}}]]){
  await expect(persist(stale)).rejects.toThrow(/verify/)
 }
});
test('sector routing is based on name across databases and leaves shared draft untouched',async()=>{
 const design={variants:[{sector:'1'}],excluded:['2']};
 const applied=await testDesign(design,[{id:'1',name:'One'},{id:'2',name:'Two'}],[{id:'1',name:'Two'}],async name=>({id:'3',name}));
 expect(applied).toEqual({variants:[{sector:'3'}],excluded:['1']});
 expect(design.variants[0].sector).toBe('1')
});
