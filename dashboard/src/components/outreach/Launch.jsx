import React from 'react';
const count=n=>Number(n).toLocaleString('en-AU');
export default function Launch({info}){
 const audit=info.review;
 if(!audit)return <p role="alert">Launch checks unavailable. Refresh before resuming.</p>;
 const {results}=audit;
 return <article><h3>Campaign outcomes · all time</h3>
   <p>Unique contacts since first SMTP acceptance. Rates use {count(results.reached)} reached addresses. Mark qualified leads and booked meetings in Inbox.</p>
   <section className="olab-stats">{[['Human replies','replies'],['Positive','positive'],['Qualified','qualified'],['Meetings','meetings'],['Bounced','bounced'],['Opted out','opted']].map(([label,key])=>
    <article key={key}>{label}<b>{count(results[key])}</b>{+results.reached?((100*results[key])/results.reached).toFixed(1)+'%':'—'}</article>)}</section></article>;
}
