import {expect,test} from 'vitest';
import {working,split} from './working.js';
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
