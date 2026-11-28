import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';
import worker,{_internal} from '../src/index.js';
import {careDay,completedSoak} from '../src/soak-schedules.js';
import {MAX_AUDIO_BYTES,RECORDING_MODEL} from '../src/recordings.js';
async function patient(ctx,name='Vale'){
 const r=await ctx.request('/api/animals','POST',{name,species:'Eastern box turtle',verified:true});assert.equal(r.status,201);return r.json();
}
async function schedule(ctx,a,extra={}){const r=await ctx.request('/api/tasks','POST',{animal_id:a.id,title:'Temporary soak',category:'Soak',interval_days:2,next_due:'2026-10-29',active:true,...extra});assert.equal(r.status,201);return r.json();}
const report={category:'Soak',detail:'I soaked Vale.',source:'manual',occurred_at:'2026-10-29',recorded_by:'Caregiver'};
test('a reported completed soak links the event and advances its reminder atomically',async()=>{
 const c=setup(),a=await patient(c),t=await schedule(c,a);
 let r=await c.request('/api/events','POST',{...report,animal_id:a.id});assert.equal(r.status,201);
 assert.equal(c.sqlite.prepare('SELECT next_due FROM tasks WHERE id=?').get(t.id).next_due,'2026-10-31');
 assert.equal(c.sqlite.prepare('SELECT task_id FROM events').get().task_id,t.id);
 r=await c.request('/api/events','POST',{...report,animal_id:a.id});assert.equal(r.status,201);
 assert.equal(c.sqlite.prepare('SELECT next_due FROM tasks WHERE id=?').get(t.id).next_due,'2026-10-31');
 // Earlier care never moves the reminder backwards.
 await c.request('/api/events','POST',{...report,occurred_at:'2026-10-27',animal_id:a.id});
 assert.equal(c.sqlite.prepare('SELECT next_due FROM tasks WHERE id=?').get(t.id).next_due,'2026-10-31');
});
test('approved group transcript logs each soak and moves each existing schedule once',async()=>{
 const c=setup(),a=await patient(c),b=await patient(c,'Grim');await schedule(c,a);await schedule(c,b);
 const preview=await c.request('/api/transcripts/preview','POST',{text:'I soaked Vale and Grim.',occurred_on:'2026-10-29'});
 const {actions}=await preview.json();assert.equal(actions.length,2);
 assert.equal(c.sqlite.prepare('SELECT COUNT(*) n FROM events').get().n,0);
 const r=await c.request('/api/proposals/apply','POST',{actions,recorded_by:'Caregiver',occurred_on:'2026-10-29'});
 assert.equal((await r.json()).applied,2);
 assert.deepEqual(c.sqlite.prepare('SELECT DISTINCT next_due FROM tasks').all().map(x=>x.next_due),['2026-10-31']);
 assert(c.sqlite.prepare('SELECT * FROM events').all().every(e=>e.task_id&&e.occurred_at==='2026-10-29'));
});
test('planned, uncertain and negative reports never complete a soak schedule',async()=>{
 const c=setup(),a=await patient(c);await schedule(c,a);
 for(const detail of ['Vale was not soaked.','Vale needs a soak tomorrow.','Vale might have been soaked.','I will soak Vale.','Vale was soaked? No, she was not.','Vale refused the soak.','Vale was never soaked.']){
  assert.equal(completedSoak({category:'Soak',detail}),false,detail);
  assert.equal((await c.request('/api/events','POST',{...report,animal_id:a.id,detail})).status,201);
 }
 assert.equal(c.sqlite.prepare('SELECT next_due FROM tasks').get().next_due,'2026-10-29');
});
test('inactive, one-off, ambiguous or other-category tasks are not completed by a general soak log',async()=>{
 for(const kind of ['inactive','once','ambiguous','other']){
  const c=setup(),a=await patient(c);await schedule(c,a,kind==='inactive'?{active:false}:kind==='once'?{interval_days:0}:kind==='other'?{category:'Feeding'}:{});
  if(kind==='ambiguous')await schedule(c,a);
  await c.request('/api/events','POST',{...report,animal_id:a.id});
  assert(c.sqlite.prepare('SELECT * FROM tasks').all().every(t=>t.next_due==='2026-10-29'));
  assert.equal(c.sqlite.prepare('SELECT task_id FROM events').get().task_id,null);
 }
});
test('a refusal to eat does not negate a separately completed soak',async()=>{
 const c=setup(),a=await patient(c);await schedule(c,a);
 assert.equal(completedSoak({category:'Soak',detail:'I soaked Vale, but she did not eat.'}),true);
 const r=await c.request('/api/events','POST',{...report,animal_id:a.id,detail:'I soaked Vale, but she did not eat.'});assert.equal(r.status,201);
 assert.equal(c.sqlite.prepare('SELECT next_due FROM tasks').get().next_due,'2026-10-31');
});
test('care dates use New York time; date-only reports preserve the selected day',()=>{
 assert.equal(careDay('2026-10-30T03:30:00Z'),'2026-10-29');
 assert.equal(careDay('2026-10-30T05:30:00Z'),'2026-10-30');
 assert.equal(careDay('2026-10-29'),'2026-10-29');
 assert.equal(careDay('invalid'),null);
 const p=_internal.previewTranscript('Vale needs a soak tomorrow.',[{id:'A',name:'Vale',verified:1}],'2026-10-27');assert.equal(p.actions[0].next_due,'2026-10-28');
});
function audioRequest(payload,headers={}){return new Request('https://careboard.example.org/api/recordings/transcribe',{method:'POST',headers:{origin:'https://careboard.example.org','content-type':'audio/webm',...headers},body:payload});}
test('audio transcription uses the existing AI connection, screens location statements and makes no database writes',async()=>{
 const c=setup();let calls=0;c.env.AI={run:async(model,input)=>{calls++;assert.equal(model,RECORDING_MODEL);assert.equal(atob(input.audio).length,64);return {text:'I soaked Vale. I found a turtle on Oak Road. Grim looks better.'};}};
 const r=await worker.fetch(audioRequest(new Uint8Array(64)),c.env);assert.equal(r.status,200);
 const out=await r.json();assert.equal(out.excluded_statements,1);assert(!out.text.includes('Oak'));assert(out.text.includes('soaked Vale'));assert.equal(calls,1);
 for(const table of ['animals','tasks','events'])assert.equal(c.sqlite.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,0);
 assert.match(r.headers.get('Content-Security-Policy'),/media-src 'self' blob:/);
 assert.equal(r.headers.get('Cache-Control'),'no-store');
});
test('audio errors return actionable failures without echoing audio or provider data',async()=>{
 const c=setup();assert.equal((await worker.fetch(audioRequest(new Uint8Array(64)),c.env)).status,503);
 c.env.AI={run:async()=>{throw Error('private provider diagnostic');}};
 let r=await worker.fetch(audioRequest(new Uint8Array(64)),c.env);assert.equal(r.status,502);assert(!(await r.text()).includes('private provider'));
 assert.equal((await worker.fetch(audioRequest(new Uint8Array(64),{'content-type':'text/plain'}),c.env)).status,415);
 assert.equal((await worker.fetch(audioRequest(new Uint8Array(0)),c.env)).status,422);
 assert.equal((await worker.fetch(audioRequest(new Uint8Array(64),{'content-length':String(MAX_AUDIO_BYTES+1)}),c.env)).status,413);
 assert.equal((await worker.fetch(audioRequest(new Uint8Array(MAX_AUDIO_BYTES+1)),c.env)).status,413);
 c.env.AI={run:async()=>({text:' '})};r=await worker.fetch(audioRequest(new Uint8Array(64)),c.env);assert.equal((await r.json()).text,'');
});
