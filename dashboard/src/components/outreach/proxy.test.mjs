import {test,expect,vi} from 'vitest';
import handler from '../../../api/db.js';
import { OUTREACH_OWNER_ID, OUTREACH_OWNER_EMAIL } from '../../lib/portalAccess.js';
const state=vi.hoisted(()=>({member:{}}));
vi.mock('../../../api/_lib/server.js',()=>({
 assertSameOrigin:vi.fn(),rateLimit:vi.fn(),
 requireTeamMember:async()=>({member:state.member}),
 sendError:(res,e)=>res.status(e.status||500).json({error:e.message})
}));
vi.mock('../../../api/_lib/mailboxConnection.js',()=>({default:vi.fn()}));
vi.mock('../../../api/_lib/orbitData.js',()=>({callData:vi.fn()}));
test('Outreach checks workspace access before contacting the private service',async()=>{
 vi.stubEnv('OUTREACH_URL','https://sandbox.invalid/outreach');
 vi.stubEnv('OUTREACH_TOKEN','fixture');
 vi.stubEnv('VERCEL_ENV','preview');
 const mock=vi.fn(async()=>({status:200,json:async()=>({data:{}})}));
 vi.stubGlobal('fetch',mock);
 const invoke=async member=>{
  state.member=member;
  const res={setHeader(){},status(code){this.code=code;return this},json(){return this.code}};
  return handler({method:'POST',body:{outreach:{op:'status'}}},res)
 };
 try{
  const owner={id:OUTREACH_OWNER_ID,email:OUTREACH_OWNER_EMAIL,role:'admin',status:'approved',is_active:true};
  expect(await invoke(owner)).toBe(503);
  vi.stubEnv('OUTREACH_STAGE','sandbox');
  expect(await invoke({...owner,recruiterDemo:true})).toBe(403);
  for(const member of [{role:'admin'},{role:'email_lead',name:'Rahul'},{role:'email_lead',name:'Srikanth'}])
    expect(await invoke({...member,status:'approved'})).toBe(403);
  expect(mock).not.toHaveBeenCalled();
  expect(await invoke(owner)).toBe(200);
 }finally{vi.unstubAllGlobals();vi.unstubAllEnvs()}
});
test('public unsubscribe ignores preview GET and limits POST to the token action',async()=>{
 const token='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
 const mock=vi.fn(async()=>({ok:true,json:async()=>({data:{}})}));
 vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('OUTREACH_URL','https://test.invalid');vi.stubEnv('OUTREACH_TOKEN','fixture');
 vi.stubGlobal('fetch',mock);
 const res={setHeader(){},status(n){this.code=n;return this},send(){return this.code}};
 const invoke=(method,body)=>handler({query:{unsubscribe:token},method,body},res);
 try{
   expect(await invoke('GET')).toBe(200);
   expect(await invoke('POST',{})).toBe(400);
   expect(mock).not.toHaveBeenCalled();
   expect(await invoke('POST','List-Unsubscribe=One-Click')).toBe(200);
   expect(JSON.parse(mock.mock.calls[0][1].body)).toEqual({op:'unsubscribe',token})
 }finally{vi.unstubAllGlobals();vi.unstubAllEnvs()}
});
