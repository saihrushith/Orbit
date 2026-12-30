import React,{useState} from 'react';
import {request} from './Panels';

export default function TestRecipients({info,execute,saving,go}){
 const [input,type]=useState('');
 const list=info.approved;
 function change(email,allow){
   if(!window.confirm(allow?'Allow real test mail to '+email+'? Use only a personal address you have permission to test.':'Remove '+email+' and cancel pending test mail to it? A message already in flight may finish.'))return;
   execute(async()=>{await request('approveTest',{email,allow});type('');return allow?'Approved for tests. Add a contact or send a manual message.':'Test address removed.'})
 }
 return <article className="test-addresses">
 <details open={!list.length||undefined}>
 <summary>Approved test addresses · {list.length}</summary>
 <p>Shared by the Outreach team. Only these addresses can receive test mail, including Cc and Bcc. Live senders and provider limits are shared. All test records stay in the testing database.</p>
 <form onSubmit={e=>{e.preventDefault();change(input.trim().toLowerCase(),true)}}>
 <label>Personal email<input type="email" placeholder="Your personal inbox" required value={input} onChange={e=>type(e.target.value)}/></label>
 <button className="ol-primary" disabled={saving||!input.trim()}>Approve address</button></form>
 {list.map(email=><div key={email}><strong>{email}</strong>
 <button onClick={()=>go(8,{to:email})}>New test email</button>
 <button disabled={saving} onClick={()=>change(email,false)}>Remove</button></div>)}
 <p>For automation, add approved addresses in Contacts and record permission. Set the schedule and publish your test campaign. Follow-up gaps use minutes.</p>
 <button onClick={()=>go(1)}>Open contacts →</button>
 </details></article>
}
