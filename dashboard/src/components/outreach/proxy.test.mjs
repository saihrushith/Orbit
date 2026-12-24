import {test,expect,vi} from 'vitest';
import handler from '../../../api/db.js';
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
  expect(await invoke({role:'admin'})).toBe(503);
  vi.stubEnv('OUTREACH_STAGE','sandbox');
  expect(await invoke({role:'admin',recruiterDemo:true})).toBe(403);
  expect(await invoke({role:'email_lead',name:'Other'})).toBe(403);
  expect(mock).not.toHaveBeenCalled();
  for(const role of [{role:'admin'},{role:'email_lead',name:'Rahul'},{role:'email_lead',name:'Srikanth'}])expect(await invoke(role)).toBe(200);
 }finally{vi.unstubAllGlobals();vi.unstubAllEnvs()}
});
