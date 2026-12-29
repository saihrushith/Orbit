import {test,expect} from 'vitest';
import {mailboxRows,mailboxSheet,validMapping} from './mailboxImport.js';

test('two-column files accept missing sender names and preserve exact password text',()=>{
 for(const header of ['Email','E-mail ID','Email Address','Emal']){
   const {rows,mapping,offset}=mailboxSheet([[header,'Password'],[' Demo@example.org ','  sample !#  ']]);
   expect(validMapping(mapping)).toBe(true);
   expect(mailboxRows(rows,mapping,offset).accounts).toEqual([{address:'demo@example.org',password:'  sample !#  ',name:'',line:2}])
 }
});
test('existing three-column mapping and row-specific failures',()=>{
 const {rows,mapping,offset}=mailboxSheet([[],['Name','Password','Email'],['Test','sample','test@example.org'],['','sample','TEST@example.org'],['','','b@example.org'],['','sample','bad']]);
 const result=mailboxRows(rows,mapping,offset);
 expect(result.accounts[0].name).toBe('Test');
 expect(result.issues).toEqual(['Row 4 · Duplicate email','Row 5 · Missing password','Row 6 · Missing or invalid email']);
 expect(validMapping({...mapping,name:mapping.password})).toBe(false)
});
test('headerless first mailbox remains a row and credentials never become column labels',()=>{
 const {headers,rows,mapping,offset}=mailboxSheet([['sample','test@example.org']]);
 expect(headers).toEqual(['Column 1','Column 2']);
 expect(mailboxRows(rows,mapping,offset).accounts[0].line).toBe(1)
});
