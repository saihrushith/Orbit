// Run only against the disposable CI database. Stand in for Orbit login on localhost.
import Excel from 'exceljs';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
if(process.env.CI!=='true'||new URL(process.env.DATABASE_URL).pathname!=='/outreach_test')throw Error('CI test database required');
const token=randomBytes(32).toString('hex');
const service=spawn(process.execPath,['../vps-db/orbit-outreach/server.mjs'],{stdio:'inherit',env:{...process.env,OUTREACH_TOKEN:token,MAIL_KEY:randomBytes(32).toString('hex'),SYNC:'off',DELIVERY:'off'}});
let browser,site;
try{
 site=await createServer({optimizeDeps:{include:["exceljs"]},server:{host:'127.0.0.1',port:5199,strictPort:true},plugins:[{
   name:'isolated-outreach-test',
   configureServer(s){s.middlewares.use('/api/db',async(req,res)=>{
     let data='';for await(const chunk of req)data+=chunk;
     const r=await fetch('http://127.0.0.1:8080/outreach',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify(JSON.parse(data).outreach)});
     res.statusCode=r.status;res.end(await r.text());
   })},
   transformIndexHtml:{order:'pre',handler(){return '<div id="root"></div><script type="module" src="/outreach-ci.jsx"></script>'}}
 }]});
 await site.listen();
 browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage();
 let external=0;await page.route('https://example.org/**',route=>{external++;return route.abort()});
 page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5199/');
 const click=name=>page.getByRole('button',{name,exact:true}).first().click();
 await page.getByText(/Service connected/).waitFor();
 assert.equal((await fetch('http://127.0.0.1:8080/outreach',{method:'POST'})).status,403);
 await page.locator('.ol-metrics').waitFor();
 await page.getByRole('heading',{name:'Next due · IST'}).waitFor();
 await page.getByRole('heading',{name:/Needs attention/}).waitFor();
 await page.getByRole('heading',{name:'Delivery off'}).waitFor();
 for(const width of [1920,1440,1280,1024,390]){
   await page.setViewportSize({width,height:width===1920?959:850});
   const dimensions=await page.evaluate(()=>{
     const main=document.querySelector('.orbit-lab main'),last=document.querySelector('.cr-banner').getBoundingClientRect();
     return [main.getBoundingClientRect().right,main.scrollWidth-main.clientWidth,window.innerWidth-last.right]
   });
   console.log('LAYOUT',width,dimensions);
   assert.equal(dimensions[0],width);assert.ok(dimensions[1]<=1);assert.ok(dimensions[2]<52);
 }
 await page.getByLabel('Open navigation').click();
 await click('Schedule');
 for(const width of [320,390,1280,1920]){
   await page.setViewportSize({width,height:800});
   assert.ok(await page.locator('main').evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollWidth<=el.clientWidth+1}));
   const pause=await page.getByRole('button',{name:'Pause campaign',exact:true}).boundingBox();
   assert.ok(pause&&pause.y>=0&&pause.y<100&&pause.x+pause.width<=width+1)
 }
 await click('Find a page');
 await page.getByLabel('Search pages').fill('sender');
 await page.keyboard.press('Enter');
 await page.getByLabel('Find a mailbox').waitFor();
 assert.equal(await page.locator('dialog').getAttribute('open'),null);
 await click('Overview');
 await page.setViewportSize({width:390,height:850});
 await click('Test daily selection');
 const preview=page.getByRole('region',{name:'Selection preview'});
 await preview.getByText(/selected · .*healthy mailboxes/).waitFor();
 await click('Close preview');
 await page.getByLabel('Open navigation').click();
 await click('Contacts');
 await page.setViewportSize({width:1440,height:900});
 await page.getByLabel('New sector').fill('Browser test');
 await click('Add sector');
 await page.getByText('Sector created',{exact:true}).waitFor();
 await page.locator('input[type=file]').setInputFiles({name:'sample.csv',mimeType:'text/csv',buffer:Buffer.from('Email ID,F1,Website,State\na@fixture.test,Test,fixture.test,WA\nb@fixture.test,Two,fixture.test,VIC')});
 await click('Check rows');
 await page.getByText('2 unique contacts').waitFor();
 await page.getByText('Optional shared consent evidence').click();
 await page.getByLabel('Basis, date, scope and evidence reference').fill('Synthetic browser fixture only');
 page.once('dialog',dialog=>dialog.accept());
 await click('Import checked contacts into selected sector');
 await page.getByText(/2 new contacts. 2 consent records added/).waitFor();
 await click('Test queue');await page.getByLabel('Simulated mailboxes').fill('4');await click('Prepare test queue');await page.getByText(/2 selected/).waitFor();
 await click('Contacts');
 const book=new Excel.Workbook(),sheet=book.addWorksheet('Contacts');
 sheet.addRows([['Email','First Name','State'],['new@fixture.test','Aria','SA']]);
 await page.locator('input[type=file]').setInputFiles({name:'upload.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await book.xlsx.writeBuffer())});
 await page.getByText('1 source rows').waitFor();
 await click('Check rows');await page.getByText('1 unique contacts').waitFor();
 await click('Drafts');await click('HTML code');
 await page.getByLabel('Email HTML',{exact:true}).waitFor();
 await click('Back to writing');await click('Footer and sender');
 await page.getByLabel('Disclaimer').waitFor();await click('Emails');
 await click('+ Add version');await page.getByLabel('Give version B to new contacts').waitFor();
 page.once('dialog',dialog=>dialog.accept());await click('Remove version B');
 await click('Save drafts');await page.getByText(/Draft copy saved/).waitFor();
 await click('+ Follow-up');await page.getByRole('textbox',{name:'Campaign message'}).fill('New follow up');await click('Testing mode');await page.getByLabel('Minutes before follow-up 2').fill('0');
 await click('Emails');await click('Publish campaign');
 await page.getByText(/Saved\. Existing/).waitFor();
 await page.reload();await page.getByText(/Service connected/).waitFor();
 await click('Drafts');await click('Follow-up 2');assert.equal(await page.getByRole('textbox',{name:'Campaign message'}).innerText(),'New follow up');
 await click('Prepare test email');await page.getByLabel('Subject',{exact:true}).waitFor();const testSubject=await page.getByLabel('Subject',{exact:true}).inputValue();
 await click('Sheet');await click('New email');
 assert.equal(await page.getByLabel('Subject',{exact:true}).inputValue(),testSubject);
 page.once('dialog',dialog=>dialog.accept());await click('Discard message');await click('Sheet');await page.getByText('a@fixture.test',{exact:true}).first().waitFor();
 const contactRow=page.getByRole('row').filter({hasText:'a@fixture.test'}).first();
 const designation=contactRow.getByRole('gridcell').nth(5);
 await designation.dblclick();
 const editor=page.getByRole('textbox',{name:'Edit cell'});
 await editor.fill('Director');await editor.press('Enter');
 await page.getByText('Cell saved.',{exact:true}).waitFor();
 assert.equal(await designation.innerText(),'Director');
 await click('Inbox');await click('Hello');await page.getByText(/Reply from/).waitFor();await page.getByText(/Campaign · Hi Sam/).first().waitFor();
 const frame=page.frameLocator('iframe[title="Formatted email"]');
 await frame.getByRole('heading',{name:'Interested'}).waitFor();
 assert.equal(await frame.locator('script').count(),0);
 assert.equal(await frame.locator('img[src^="data:image/png"]').count(),1);
 assert.equal(await frame.getByRole('link',{name:'See details'}).getAttribute('target'),'_blank');
 await frame.locator('img[src^="https:"]').waitFor({state:'attached'});
 await click('Hide external images');
 await frame.locator('img[src^="https:"]').waitFor({state:'detached'});
 await click('Show images');
 await frame.locator('img[src^="https:"]').waitFor({state:'attached'});
 await click('Plain text');
 await page.locator('.ol-message pre').getByText('Interested',{exact:true}).or(page.locator('.ol-message pre').filter({hasText:'Interested'})).first().waitFor();
 await click('Formatted');
 await frame.getByRole('heading',{name:'Interested'}).waitFor();
 await click('Reply all');
 const cc=page.locator('#studio-reply').getByLabel('Cc',{exact:true});
 assert.equal(await cc.inputValue(),'recipient@example.org, copy@example.org');
 await click('Reply');assert.equal(await cc.inputValue(),'');
 await click('Hot');await page.getByText(/messages? updated/).waitFor();await click('Close conversation');await click('Hot');await click('Hello');await click('Move to trash');await page.getByRole('region',{name:'Conversation'}).waitFor({state:'hidden'});await click('Trash');await click('Hello');await click('Restore');
 await click('Mail operations');await page.locator('td').filter({hasText:/uncertain/}).first().waitFor();
 await click('Overview');await page.locator('.olab-chart').waitFor();await page.locator('.olab-chart small').last().waitFor();await click('Analytics');await page.locator('meter').first().waitFor();
 await page.getByRole('table',{name:'Daily results'}).waitFor();
 await click('Month by month');await page.locator('progress').first().waitFor();
 const pending=page.waitForEvent('download');await click('Download Excel');const activity=await pending;
 assert.equal(activity.suggestedFilename(),'Orbit-Activity.xlsx');
 const workbook=new Excel.Workbook();await workbook.xlsx.readFile(await activity.path());
 assert.deepEqual(workbook.worksheets.map(w=>w.name),['Months','Days','Sequence','Current queue and overall','Scope']);
 assert.equal(workbook.getWorksheet('Months').lastRow.getCell(1).value,'Total');
 await page.getByRole('table',{name:'Monthly results'}).getByRole('button').first().click();
 await page.getByRole('table',{name:'Daily results'}).waitFor();
 await click('Mailboxes');await page.getByText('Connect Hostinger accounts').click();await page.getByText('Verify account',{exact:true}).waitFor();
 const accounts=new Excel.Workbook();
 accounts.addWorksheet('Mailboxes').addRows([['Email','Password'],['demo@example.org','dummy test value']]);
 await page.getByLabel('Bulk connection').setInputFiles({name:'mailboxes.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await accounts.xlsx.writeBuffer())});
 const mapped=page.getByRole('button',{name:'Verify mapped accounts'});
 await mapped.waitFor();
 assert.equal(await mapped.isEnabled(),true);
 assert.equal(await page.getByText('dummy test value').count(),0);
 await click('Follow-up gaps');await page.getByText('Sequence calendar').waitFor();
 await page.getByLabel('Paste dates',{exact:false}).fill('2030-01-01, 2030-01-02, 2030-01-01');
 await page.getByLabel('Exclude a holiday').fill('2030-01-03');
 await page.getByLabel('Follow-up 1 · working days').fill('0');
 await click('Save gaps & holidays');await page.getByText(/Gaps and holidays saved/).waitFor();
 await page.reload();await page.getByText(/Service connected/).waitFor();await click('Follow-up gaps');
 assert.equal(await page.getByLabel('Follow-up 1 · working days').inputValue(),'0');
 await page.getByLabel('Remove 2030-01-02').waitFor();
 await page.getByLabel('Remove 2030-01-03').waitFor();
 await click('Custom queue');
 await page.getByRole('heading',{name:'Custom engine'}).waitFor();
 await page.getByText(/eligible in this group/).waitFor();
 await click('Select group');
 await page.getByRole('button',{name:/Queue now · [1-9]/}).waitFor();
 await page.locator('.batch-editor').getByRole('button',{name:'Schedule',exact:true}).click();
 await page.getByLabel(/Start from · IST · next 60 days/).waitFor();
 await page.getByRole('button',{name:'Prioritise selected',exact:true}).waitFor();
 await click('Sent');await page.setViewportSize({width:1920,height:1032});
 assert.ok(await page.locator('.date-shortcuts button').evaluateAll(buttons=>buttons.length===3&&buttons.every(b=>b.scrollHeight<50)));
 await page.getByRole('button',{name:'manual@example.com'}).waitFor();
 await page.locator('.mail-sent tr').filter({hasText:'manual@example.com'}).getByText('accepted').click();
 await page.getByText('Use as new email').waitFor();
 await click('Close conversation');
 await click('Notifications');

 assert.equal(await page.getByText(/Incoming mail ·/).count(),0);
 await click('New email');
 await page.getByRole('textbox',{name:'Message',exact:true}).fill('Hello from Orbit');
 await click('Preview');await page.frameLocator('iframe[title="Email preview"]').getByText('Hello from Orbit').waitFor();await click('Edit message');
 await page.locator('input[type=file]').setInputFiles({name:'test.txt',mimeType:'text/plain',buffer:Buffer.from('test')});await click('test.txt ×');assert.equal(await page.getByRole('button',{name:'Send now'}).isDisabled(),true);
 page.once('dialog',dialog=>dialog.accept());
 await click('Discard message');
 await click('Pause campaign');
 await page.getByText('Campaign paused',{exact:true}).first().waitFor();
 await click('Test queue');
 await page.getByRole('button',{name:'Resume campaign'}).waitFor();
 await page.reload();
 await page.getByText('Campaign paused',{exact:true}).first().waitFor();
 await click('Contacts');
 await page.locator('input[type=file]').setInputFiles({name:'errors.csv',mimeType:'text/csv',buffer:Buffer.from('Email ID,State\n'+'bad,WA\n'.repeat(35))});
 await click('Check rows');await click('Review all skipped rows →');
 await click('Next');await page.getByText('Row 36 · Invalid email').waitFor();
 const download=page.waitForEvent('download');await click('Download all issues (CSV)');
 const csv=await (await download).createReadStream();
 let content='';for await(const chunk of csv)content+=chunk;
 assert.equal(content.trim().split('\n').length,36);
 for(const width of [1440,390]){
   await page.setViewportSize({width,height:900});
   for(const name of ['Overview','Inbox','Sent','New email','Notifications','Drafts','Mail operations','Custom queue','Test queue','Analytics','Contacts','Sheet','Import issues','Mailboxes','Schedule','Follow-up gaps']){
     if(width===390)await page.getByLabel('Open navigation').click();
     await page.locator('aside').getByRole('button',{name,exact:true}).click();
     await page.getByRole('heading',{name,exact:true,level:1}).waitFor();
     await page.getByText('Loading…',{exact:true}).first().waitFor({state:'hidden'});
     assert.equal(await page.locator('main').evaluate(m=>m.scrollWidth>m.clientWidth+2),false,name+' overflow at '+width)
   }
 }
 assert.deepEqual(errors,[]);
 console.log('Outreach browser integration passed')
}finally{await browser?.close();await site?.close();service.kill()}
