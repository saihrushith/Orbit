import React,{useRef,useState,useEffect} from 'react';
import {request} from './Panels';
import {aliases,istTimestamp} from './planner';

function csv(values){
 return values.map(value=>{
   const text=String(value??'');
   return '"'+(/^[\s]*[=+@-]/.test(text)?"'":"")+text.replaceAll('"','""')+'"'
 }).join(',')+'\r\n'
}
export default function ContactExport({filter,sector}){
 const [count,setCount]=useState(null),[error,fail]=useState('');
 const task=useRef(null);
 useEffect(()=>()=>{task.current=null},[]);
 async function download(){
   const id=Symbol();
   task.current=id;setCount(0);fail('');
   const fields=Object.keys(aliases);
   const parts=['\ufeff',csv([...fields,'Timezone','Mailbox','Status','Consent recorded','Sent','First sent (IST)','Last incoming (IST)'])];
   let after=0,total=0;
   try{
     for(;;){
       const items=await request('contacts',{...filter,sector,offset:0,after,exportRows:true});
       if(task.current!==id)return;
       if(!items.length)break;
       if(+items.at(-1).id<=+after)throw Error('Refresh to reconnect to the export service.');
       parts.push(items.map(r=>csv([...fields.map(k=>k==='Email ID'?r.email:r.fields[k]),'IST',r.address,
         r.phase||r.reason||(r.address?'Assigned':r.priority_after?'Priority':'Not contacted'),r.consented?'Yes':'No',r.sent,istTimestamp(r.first_at),istTimestamp(r.last_incoming)])).join(''));
       after=items.at(-1).id;total+=items.length;setCount(total)
     }
     if(!total)throw Error('No matching contacts.');
     const link=document.createElement('a');
     link.href=URL.createObjectURL(new Blob(parts,{type:'text/csv;charset=utf-8'}));
     link.download='Orbit-filtered-contacts.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
   }catch(e){if(task.current===id)fail(e.message)}
   finally{if(task.current===id){task.current=null;setCount(null)}}
 }
 return <><button onClick={count===null?download:()=>{task.current=null;setCount(null)}}>{count===null?'Export all matches · CSV':'Cancel export · '+count.toLocaleString()}</button>{error&&<span role="alert">{error}</span>}</>
}
