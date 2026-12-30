import React,{useState} from 'react';

export default function ImportIssues({file,go}){
 const [page,setPage]=useState(0);
 const {summary:s}=file;
 if(!s)return <article><h3>Check a contact list</h3><p>{file.name?'Finish mapping columns and check rows in Contacts.':'Choose a CSV or Excel file in Contacts to check for invalid and repeated email addresses.'}</p><button onClick={()=>go(1)}>Open Contacts</button></article>;
 const total=s.invalid+s.duplicates;
 const issue=i=>i<s.invalid?[s.invalidRows[i],'Invalid email','Check the email column and correct the address']:[s.duplicateRows[i-s.invalid],'Repeated email','Compare with the first occurrence before merging'];
 function download(){
   const lines=['Source row,Issue,Action'];
   for(let i=0;i<total;i++)lines.push(issue(i).join(','));
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv'}));
   a.download='Orbit-import-issues.csv';
   a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 return <article><h3>{file.name} · {total?total.toLocaleString()+' rows skipped':'All rows passed'}</h3>
 <p>{s.valid} unique contacts · {s.invalid} invalid · {s.duplicates} repeated. Results cover the latest file checked in this session.</p>
 <div className="olab-days"><button onClick={()=>go(1)}>Back to Contacts</button>{total>0&&<button className="ol-primary" onClick={download}>Download all issues (CSV)</button>}</div>
 {total>0&&<><p>Correct the source file and check it again. Row 1 contains the column headings.</p>
 {Array.from({length:Math.min(25,total-page*25)},(_,i)=>{
   const [row,reason,action]=issue(page*25+i);
   return <p className="issue-line" key={row}><strong>Row {row} · {reason}</strong> {action}</p>
 })}
 <div className="olab-days"><button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>Page {page+1} of {Math.ceil(total/25)}<button disabled={(page+1)*25>=total} onClick={()=>setPage(page+1)}>Next</button></div></>}
 </article>
}
