import {it,expect} from 'vitest';
import {replyRecipients} from './replyRecipients';
const parent={address:'Me@example.org',sender:'From@Example.org'};
it('deduplicates visible recipients and excludes the original sender, mailbox and hidden copies',()=>{
 expect(replyRecipients(parent,{replyTo:['team@example.org'],to:['me@example.org','person@example.org'],cc:['PERSON@example.org','next@example.org','from@example.org'],bcc:['hidden@example.org']})).toEqual({known:true,to:'team@example.org',cc:['person@example.org','next@example.org']})
});
it('distinguishes missing headers from a conversation with a single recipient',()=>{
 expect(replyRecipients(parent,null).known).toBe(false);
 expect(replyRecipients(parent,{to:[parent.address],cc:[]})).toEqual({known:true,to:'from@example.org',cc:[]})
});
