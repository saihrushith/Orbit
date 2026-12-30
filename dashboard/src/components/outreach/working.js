export const defaults={
 settings:{boxes:100,fresh:30,start:'09:00',end:'17:00',min:300,max:304,limit:100},
 days:[0,1,2,3,4],holidays:[],pauseAt:'',drafts:['','','',''],gaps:[1,1,1],
 subject:'',signature:'Regards,\n{Sender Name}\nOrbit Migration Advisory',rich:[],footerHtml:'',design:{}
};
export function working(config,sections,enabled){
 const v={...defaults,...config.value};
 for(const {section,value} of sections){
   if(section==='calendar'){
     v.holidays=value.holidays;
     v.gaps=v.gaps.map((g,i)=>value.gaps[i]??g)
   }else Object.assign(v,value)
 }
 v.settings={...v.settings,boxes:enabled||v.settings.boxes||1};
 return {...v,footerHtml:v.footerHtml||'',pauseAt:v.pauseAt||'',design:v.design||{},rich:v.rich||[]}
}
export function split({settings,days,pauseAt,holidays,gaps,drafts,subject,signature,rich,footerHtml,design}){
 return {schedule:{settings,days,pauseAt},calendar:{holidays,gaps},drafts:{drafts,subject,signature,rich,footerHtml,design,gaps}}
}
