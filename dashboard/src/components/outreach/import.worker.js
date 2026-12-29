import {mailboxSheet,mailboxRows} from './mailboxImport.js';
let offset=0;
import Excel from 'exceljs';
import { detect, review, allocate } from './planner.js';
let headers=[], rows=[], contacts=[];
function csv(text) {
  const records=[];
  let line=[], field='', quoted=false;
  const delimiter=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      if(quoted && text[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
    } else if(!quoted && ch===delimiter){line.push(field);field='';}
    else if(!quoted && (ch==='\n'||ch==='\r')){
      records.push([...line,field]);line=[];field='';
      if(ch==='\r' && text[i+1]==='\n')i++;
    }else field+=ch;
  }
  if(quoted) throw Error('Unclosed quote in CSV.');
  if(line.length||field)records.push([...line,field]);
  return records;
}
self.onmessage=async ({data})=>{
  try{
    if(data.file){
      const file=data.file;
      let raw;
      if(/\.xlsx$/i.test(file.name)){
        
        const book=new Excel.Workbook();
        await book.xlsx.load(await file.arrayBuffer());
        raw=[];
        book.worksheets[0].eachRow({includeEmpty:true},row=>{
          const cells=[];
          row.eachCell({includeEmpty:true},(cell,index)=>{cells[index-1]=cell.text;});
          raw.push(cells);
        });
      }else raw=csv(await file.text());
      if(data.mailboxes){
        const sheet=mailboxSheet(raw);
        rows=sheet.rows;offset=sheet.offset;
        self.postMessage({headers:sheet.headers,mapping:sheet.mapping});
        return;
      }
      if(raw.length<2)throw Error('Include headers and at least one contact.');
      headers=Array.from(raw.shift(),v=>String(v??'').trim());
      if(headers.some(h=>!h)||new Set(headers.map(h=>h.toLowerCase())).size!==headers.length)
        throw Error('Give each column a unique, non-empty header.');
      if(!data.mailboxes&&headers.some(h=>/password|app secret|api key|access token/i.test(h)))throw Error('Use Mailboxes → Bulk connection for email and password files. Remove credentials from contact lists.');
      rows=raw;
      self.postMessage({headers,mapping:detect(headers),total:rows.length});
    }else if(data.batch!=null){
      self.postMessage({batch:contacts.slice(data.batch,data.batch+500)});
    }else if(data.boxMap){
      self.postMessage(mailboxRows(rows,data.boxMap,offset));
      rows=[];
    }else if(data.mapping){
      const result=review(headers,rows,data.mapping);
      contacts=result.contacts;
      self.postMessage({summary:{valid:contacts.length,duplicates:result.duplicates.length,invalid:result.invalid.length,
        fallback:contacts.filter(c=>c.fallback).length,duplicateRows:result.duplicates.slice(0,30),invalidRows:result.invalid.slice(0,30)},sample:contacts[0]?.row});
    }else if(data.plan){
      
      const {selected,counts,deferred}=allocate(contacts,data.plan);
      self.postMessage({allocation:{count:selected.length,counts,deferred:deferred.length,examples:selected.slice(0,25).map(({contact,sender})=>[contact.email,contact.company,contact.zone,sender])}});
    }
  }catch(error){self.postMessage({error:error.message});}
};