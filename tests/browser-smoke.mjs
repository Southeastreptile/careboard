// Optional browser integration test. Start Wrangler against a LOCAL disposable
// D1 database first. Requires Playwright (or PLAYWRIGHT_MODULE absolute path).
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.CAREBOARD_TEST_URL||'http://127.0.0.1:8797');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Browser smoke tests may only run on localhost.');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],uploads=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(r.url().endsWith('/api/imports/preview'))uploads.push(r.postData());});
const stamp=Date.now(),name=`Import UI trial ${stamp}`,group=`Import UI group, <b>${stamp}</b>`,concurrent=`Import UI concurrent ${stamp}`;
const api=async(path,method='GET',data)=>{
 const r=await page.request.fetch(base.origin+'/api'+path,{method,...(data?{data}:{})});
 assert.ok(r.ok(),`${path}: ${r.status()} ${await r.text()}`);return r.json();
};
async function waitForEnabled(action){await page.waitForFunction(a=>{const b=document.querySelector(`[data-action="${a}"]`);return b&&!b.disabled;},action);}
try{
 await page.goto(base.origin);await page.getByRole('heading',{name:'Good care starts with a clear plan.'}).waitFor();
 await page.locator('#nav [data-page="imports"]').click();
 await page.locator('[data-action="import-current"]').click();await page.locator('input[data-import-field="name"][value="Natalie"]').waitFor();
 assert.equal(await page.locator('input[data-import-field="selected"]').count(),83);
 assert.equal(await page.locator('input[data-import-field="selected"]:checked').count(),0);
 const squirt=page.locator('tr').filter({has:page.locator('input[value="Squirt"]')});
 assert.equal(await squirt.locator('[data-import-field="classification"]').inputValue(),'Permanent Ambassador');
 await page.locator('input[data-import-field="selected"]').first().check();
 await page.locator('[data-action="import-preview"]').click();await page.locator('#import-current-approval').waitFor();
 assert.equal(await page.locator('[data-action="import-apply"]').isDisabled(),true);
 await page.locator('[data-action="import-edit"]').click();assert.equal(await page.locator('input[data-import-field="selected"]:checked').count(),1);
 // CSV upload discards unsupported columns in the browser, even when they hold
 // a location or treatment. Only fictional records are actually imported.
 await api('/animals','POST',{name,species:'Trial turtle',verified:true});
 const csv='name,species,quantity,classification,record_type,housing,collection_location,release_location,care\n'+
 `${name},Trial turtle,1,Rehabilitation,Individual,Trial tub,SECRET_SITE,SECRET_RELEASE,OLD_TREATMENT\n`+
 `"${group}",Trial turtle,4,Permanent Ambassador,Hatchling group,"ICU, Rack 2",SECRET_SITE,SECRET_RELEASE,OLD_TREATMENT\n`+
 `Invalid ${stamp},Trial turtle,0,Rehabilitation,Individual,,SECRET_SITE,SECRET_RELEASE,OLD_TREATMENT`;
 await page.locator('#animal-csv').setInputFiles({name:'trial.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 await page.locator('input[data-import-field="name"]').first().waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('input[data-import-field="name"]').length===3);
 for(let i=0;i<3;i++)await page.locator('input[data-import-field="selected"]').nth(i).check();
 await page.locator('[data-action="import-preview"]').click();await page.locator('#import-current-approval').waitFor();
 assert.equal(await page.locator('input[data-import-approve-row]:disabled').count(),2);
 assert.equal(await page.locator('input[data-import-approve-row]:checked').count(),1);
 assert.ok((await page.locator('#main').innerText()).includes('Duplicate:'));
 assert.ok(uploads.length>=2);for(const body of uploads)assert.doesNotMatch(body,/SECRET_SITE|SECRET_RELEASE|OLD_TREATMENT|collection_location|release_location/);
 assert.equal((await api('/animals')).filter(a=>a.name===group).length,0);
 await page.locator('#import-current-approval').check();await waitForEnabled('import-apply');await page.locator('[data-action="import-apply"]').click();
 await page.getByRole('heading',{name:'Animals in care',exact:true}).waitFor();
 const saved=(await api('/animals')).find(a=>a.name===group);assert.ok(saved);assert.equal(saved.quantity,4);assert.equal(saved.classification,'Permanent Ambassador');assert.equal(saved.record_type,'Hatchling group');assert.equal(saved.legacy_care_notes,'');
 assert.equal((await api('/tasks?all=true')).filter(t=>t.animal_id===saved.id).length,0);
 // Existing editor shows the new fields and saves them through the original API.
 await page.getByRole('button',{name:group,exact:true}).click();assert.equal(await page.locator('.modal h2 b').count(),0);await page.locator('[data-action="edit-animal"]').click();
 await page.locator('#classification').selectOption('Rehabilitation');await page.locator('#care_level').selectOption('Red');await page.getByRole('button',{name:'Save animal',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector('#animal-form'));
 assert.equal((await api('/animals')).find(a=>a.id===saved.id).classification,'Rehabilitation');
 assert.equal((await api('/animals')).find(a=>a.id===saved.id).care_level,'Red');
 await page.locator('#animal-filter').selectOption('Red');
 assert.ok(await page.locator('.care-red').count()>0);
 assert.equal(await page.locator('.animal-name').count(),1);
 // Mobile layout retains access to the importer and its review controls.
 await page.setViewportSize({width:390,height:844});await page.locator('#nav [data-page="imports"]').click();
 await page.locator('[data-action="import-september"]').click();await page.locator('input[data-import-field="name"][value="Clover"]').waitFor();
 assert.equal(await page.locator('input[data-import-field="selected"]').count(),67);
 await page.locator('.toast').last().waitFor({state:'detached'});
 await page.evaluate(()=>window.scrollTo(0,0));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await page.screenshot({path:'/private/tmp/serc-import-mobile.png',fullPage:false});
 await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'/private/tmp/serc-import-desktop.png',fullPage:false});
 const p=await api('/imports/preview','POST',{rows:[{source_row:1,animal:{name:concurrent,species:'Trial turtle'}}]});
 const payload={token:p.token,row_ids:['1'],approve:true,confirm_current:true};
 const attempts=await Promise.all([page.request.post(base.origin+'/api/imports/apply',{data:payload}),page.request.post(base.origin+'/api/imports/apply',{data:payload})]);
 assert.deepEqual(attempts.map(r=>r.status()).sort(),[201,409]);
 assert.equal((await api('/animals')).filter(a=>a.name===concurrent).length,1);
 assert.deepEqual(errors,[]);console.log('PASS: Local Worker + D1 browser flow, privacy filtering, duplicates, approval, group import, manual edit, and mobile layout.');
}finally{
 try{for(const a of await api('/animals'))if(a.name===name||a.name===group||a.name===concurrent)await api('/animals/'+a.id+'/close','POST',{disposition:'Other',disposition_date:'2026-10-26',closing_notes:'Fictional local test cleanup',pdf_saved:true,wrmd_date_recorded:true,confirm:'REMOVE'});}finally{await browser.close();}
}
