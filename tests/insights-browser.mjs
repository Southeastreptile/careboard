// Local-only browser integration. Optional real Workers AI with fictional data.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.CAREBOARD_TEST_URL||'http://127.0.0.1:8801');
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Insights browser tests require localhost.');
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const api=async(path,method='GET',data)=>{const r=await page.request.fetch(base.origin+'/api'+path,{method,...(data?{data}:{})});assert.ok(r.ok(),`${path}: ${r.status()} ${await r.text()}`);return r.json();};
const now=Date.now(),names=[`Insights trial ${now}`,`Insights routine ${now}`],ids=[];
try{
 for(const [i,name] of names.entries()){const a=await api('/animals','POST',{name,species:'Fictional trial turtle',care_level:i?'Green':'Red',verified:true});ids.push(a.id);}
 for(const [hours,detail] of [[48,'Offered food but did not eat.'],[24,'Again no food eaten; activity was lower than in the previous report.'],[1,'Still no food eaten and activity remained lower today.']])await api('/events','POST',{animal_id:ids[0],category:'Health observation',detail,occurred_at:new Date(Date.now()-hours*3600000).toISOString()});
 await api('/events','POST',{animal_id:ids[1],category:'General observation',detail:'Ate the food offered and was active.',occurred_at:new Date().toISOString()});
 await page.goto(base.origin);await page.getByRole('heading',{name:'Good care starts with a clear plan.'}).waitFor();
 await page.locator('#nav [data-page="insights"]').click();await page.getByRole('heading',{name:'Care insights',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Patterns in your reports'}).waitFor();
 assert.ok((await page.locator('#main').innerText()).includes('not a conclusion that care was missed'));
 if(process.env.INSIGHTS_LIVE_AI==='1'){
  const response=page.waitForResponse(r=>r.url().endsWith('/api/insights/generate'),{timeout:60000});
  await page.locator('[data-action="insights-generate"]').click();
  const result=await response;assert.equal(result.status(),200,await result.text());
  const review=await result.json();assert.equal(review.ai.status,'ready');
  console.log('Real Workers AI review:',review.ai.cards.length,'evidence-linked cards; no care records changed.');
  if(review.ai.cards.length){await page.locator('.insight-card details summary').first().click();assert.ok(await page.locator('.insight-card blockquote').count()>0);}
  assert.equal((await api('/events?animal_id='+ids[0])).length,3);assert.equal((await api('/animals')).find(a=>a.id===ids[0]).care_level,'Red');
 }
 await page.screenshot({path:'/private/tmp/serc-insights-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.screenshot({path:'/private/tmp/serc-insights-mobile.png',fullPage:true});
 // An approved new event should invalidate any AI interpretation immediately.
 await api('/events','POST',{animal_id:ids[0],category:'General observation',detail:'A later factual trial observation.'});
 const refreshed=await api('/insights');assert.notEqual(refreshed.ai.status,'ready');
 await page.locator('[data-action="insights-refresh"]').click();await page.waitForFunction(()=>!document.querySelector('[data-action="insights-refresh"]').disabled);
 assert.deepEqual(errors,[]);console.log('PASS: Insights briefing, evidence UI, current report changes, and mobile layout.');
}finally{
 try{for(const id of ids)await api('/animals/'+id+'/close','POST',{disposition:'Other',disposition_date:'2026-10-27',pdf_saved:true,wrmd_date_recorded:true,confirm:'REMOVE'});}finally{await browser.close();}
}
