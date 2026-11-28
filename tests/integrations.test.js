import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';
import worker from '../src/index.js';
import {ELEVENLABS_URL,MAX_AUDIO_BYTES,cleanKeyterms} from '../src/recordings.js';
import {GRANOLA_URL,joinTranscript} from '../src/granola.js';
const ORIGIN='https://careboard.example.org';
const audio=(payload,path='/api/recordings/transcribe',type='audio/webm')=>new Request(ORIGIN+path,{method:'POST',headers:{origin:ORIGIN,'content-type':type},body:payload});
async function withFetch(handler,fn){const original=globalThis.fetch;globalThis.fetch=handler;try{return await fn();}finally{globalThis.fetch=original;}}
async function animal(c,name){const r=await c.request('/api/animals','POST',{name,species:'Eastern box turtle',verified:true});assert.equal(r.status,201);return r.json();}

test('ElevenLabs is preferred when its key is set and receives roster names as keyterms',async()=>{
 const c=setup();await animal(c,'Wilma');await animal(c,'Mary Shelley');
 c.env.ELEVENLABS_API_KEY='test-key';c.env.AI={run:async()=>{throw Error('Cloudflare should not be used');}};
 const seen=[];
 const r=await withFetch(async(url,init)=>{seen.push({url,init});return Response.json({text:'Gave Wilma her Baytril. Found her on Oak Road.'});},()=>worker.fetch(audio(new Uint8Array(64)),c.env));
 assert.equal(r.status,200);const out=await r.json();
 assert.equal(out.engine,'elevenlabs');assert.equal(out.excluded_statements,1);assert(!out.text.includes('Oak'));
 assert.equal(seen.length,1);assert.equal(seen[0].url,ELEVENLABS_URL);assert.equal(seen[0].init.headers['xi-api-key'],'test-key');
 const form=seen[0].init.body;assert.equal(form.get('model_id'),'scribe_v3');assert.equal(form.get('language_code'),'en');
 const terms=form.getAll('keyterms');assert(terms.includes('Wilma'));assert(terms.includes('Mary Shelley'));assert(terms.includes('Baytril'));assert(terms.length<=100);
 for(const table of ['tasks','events'])assert.equal(c.sqlite.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,0);
});
test('ElevenLabs retries without keyterms when they are rejected, and hides provider errors',async()=>{
 const c=setup();c.env.ELEVENLABS_API_KEY='secret-value';let calls=0;
 let r=await withFetch(async(url,init)=>{calls++;return init.body.getAll('keyterms').length?new Response('{"detail":"bad keyterms"}',{status:422}):Response.json({text:'Vale ate.'});},()=>worker.fetch(audio(new Uint8Array(64)),c.env));
 assert.equal(r.status,200);assert.equal(calls,2);assert.equal((await r.json()).text,'Vale ate.');
 r=await withFetch(async()=>new Response('private diagnostic',{status:401}),()=>worker.fetch(audio(new Uint8Array(64)),c.env));
 assert.equal(r.status,502);const text=await r.text();assert.match(text,/ELEVENLABS_API_KEY/);assert(!text.includes('secret-value')&&!text.includes('private diagnostic'));
});
test('ElevenLabs accepts longer recordings than Cloudflare Whisper; engine can be chosen',async()=>{
 const c=setup();c.env.ELEVENLABS_API_KEY='k';c.env.AI={run:async()=>({text:'from whisper'})};
 const big=new Uint8Array(MAX_AUDIO_BYTES+1024);
 let r=await withFetch(async()=>Response.json({text:'long walkthrough'}),()=>worker.fetch(audio(big),c.env));assert.equal(r.status,200);
 r=await worker.fetch(audio(big,'/api/recordings/transcribe?engine=cloudflare'),c.env);assert.equal(r.status,413);
 r=await worker.fetch(audio(new Uint8Array(64),'/api/recordings/transcribe?engine=cloudflare'),c.env);assert.equal((await r.json()).text,'from whisper');
 const info=await (await c.request('/api/integrations')).json();
 assert.equal(info.recording.default,'elevenlabs');assert.deepEqual(info.recording.engines.map(e=>e.id),['elevenlabs','cloudflare']);assert.equal(info.granola,false);
 assert(!JSON.stringify(info).includes('"k"'));
});
test('keyterms are trimmed to ElevenLabs limits',()=>{
 assert.deepEqual(cleanKeyterms(['Wilma','wilma','[Bad]','a b c d e f','x'.repeat(51),'  Mary   Shelley ']),['Wilma','Bad','Mary Shelley']);
 assert.equal(cleanKeyterms(Array.from({length:150},(_,i)=>'Turtle '+i)).length,100);
});

const note={id:'not_ABCDEFGHIJKLMN',title:'Morning walkthrough',created_at:'2026-11-27T13:05:00Z'};
function granolaFetch(log){return async(url,init)=>{log.push({url:String(url),auth:init.headers.authorization});const u=new URL(url);
 if(u.pathname==='/v1/notes')return Response.json({notes:[note,{id:'bad',title:'x'}],hasMore:false,cursor:null});
 if(u.pathname==='/v1/notes/'+note.id)return Response.json(note);
 if(u.pathname==='/v1/notes/'+note.id+'/transcript'){const page=u.searchParams.get('cursor');return Response.json(page?{transcript:[{speaker:{source:'microphone'},text:'Found him near Oak Road.'},{speaker:{source:'microphone'},text:'Vale ate two worms.'}],hasMore:false,cursor:null}:{transcript:[{speaker:{source:'microphone'},text:'Gave Wilma her'},{speaker:{source:'microphone'},text:'Baytril.'}],hasMore:true,cursor:'page2'});}
 return new Response('{}',{status:404});};}
test('Granola connection lists notes and loads a paged transcript without storing it',async()=>{
 const c=setup();let r=await c.request('/api/granola/notes');assert.equal(r.status,503);
 c.env.GRANOLA_API_KEY='grn_test';const log=[];
 r=await withFetch(granolaFetch(log),()=>c.request('/api/granola/notes?days=7'));assert.equal(r.status,200);
 const list=await r.json();assert.deepEqual(list.notes.map(n=>n.id),[note.id]);assert.equal(list.notes[0].care_day,'2026-11-27');
 assert(log[0].url.startsWith(GRANOLA_URL+'/notes?'));assert.equal(log[0].auth,'Bearer grn_test');
 r=await withFetch(granolaFetch(log),()=>c.request('/api/granola/notes/'+note.id+'/transcript'));assert.equal(r.status,200);
 const t=await r.json();assert.match(t.text,/Gave Wilma her Baytril/);assert.match(t.text,/Vale ate two worms/);assert(!t.text.includes('Oak'));
 assert.equal(t.excluded_statements,1);assert.equal(t.care_day,'2026-11-27');assert.equal(t.title,'Morning walkthrough');
 assert.equal((await c.request('/api/granola/notes/../../etc/transcript')).status,404);
 assert.equal((await c.request('/api/granola/notes/not_bad/transcript')).status,422);
 for(const table of ['tasks','events'])assert.equal(c.sqlite.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,0);
 assert.equal((await c.request('/api/integrations').then(x=>x.json())).granola,true);
});
test('Granola access errors explain the plan requirement and do not echo the key',async()=>{
 const c=setup();c.env.GRANOLA_API_KEY='grn_secret';
 const r=await withFetch(async()=>new Response('{"code":"FORBIDDEN"}',{status:403}),()=>c.request('/api/granola/notes'));
 assert.equal(r.status,502);const text=await r.text();assert.match(text,/Business or Enterprise/);assert(!text.includes('grn_secret'));
});
test('Granola fragments are rejoined per speaker turn',()=>{
 assert.equal(joinTranscript([{speaker:{source:'microphone'},text:'Vale'},{speaker:{source:'microphone'},text:'ate.'},{speaker:{source:'speaker'},text:'Good.'},{text:''}]),'Vale ate.\nGood.');
});

async function preview(c,text,occurred_on='2026-11-20'){const r=await c.request('/api/transcripts/preview','POST',{text,occurred_on});assert.equal(r.status,200);return r.json();}
test('a reported treatment with a stated next time proposes the reminder',async()=>{
 const c=setup();await animal(c,'Wilma');
 const p=await preview(c,'I gave Wilma her Baytril, next dose tomorrow.');
 const log=p.actions.find(a=>a.kind==='log'),task=p.actions.find(a=>a.kind==='create_task');
 assert.equal(log.category,'Medication administered');assert.equal(task.category,'Medication');
 assert.equal(task.title,'Baytril — next dose');assert.equal(task.next_due,'2026-11-21');assert(!task.needs_schedule);
});
test('a treatment without a known next time asks for one and cannot be saved without it',async()=>{
 const c=setup();await animal(c,'Wilma');
 const p=await preview(c,'Wilma got her antibiotics.');
 const task=p.actions.find(a=>a.kind==='create_task');
 assert.equal(task.needs_schedule,true);assert.equal(task.next_due,'');assert.match(task.question,/When is Wilma's next antibiotic dose due\?/);
 let r=await c.request('/api/proposals/apply','POST',{actions:[task],occurred_on:'2026-11-20'});assert.equal(r.status,422);assert.match((await r.json()).detail,/next due/);
 r=await c.request('/api/proposals/apply','POST',{actions:p.actions.map(a=>a.kind==='create_task'?{...a,next_due:'2026-11-22',interval_days:2}:a),occurred_on:'2026-11-20'});assert.equal(r.status,200);
 const saved=c.sqlite.prepare('SELECT * FROM tasks').get();assert.equal(saved.next_due,'2026-11-22');assert.equal(saved.interval_days,2);assert.equal(saved.active,1);
});
test('frequency and course length become a repeating reminder that ends on the last day',async()=>{
 const c=setup();await animal(c,'Margot');
 const p=await preview(c,'Margot gets eye drops twice a day for 7 days.');
 const task=p.actions.find(a=>a.kind==='create_task');
 assert.equal(task.interval_days,1);assert.equal(task.next_due,'2026-11-21');assert.equal(task.ends_on,'2026-11-26');assert.match(task.title,/Eye drops — next dose \(twice daily\)/);
 const other=await preview(c,'Margot had her Baytril, every other day for 5 more days.');
 const t2=other.actions.find(a=>a.kind==='create_task');assert.equal(t2.interval_days,2);assert.equal(t2.next_due,'2026-11-22');assert.equal(t2.ends_on,'2026-11-25');
});
test('refused, missed and planned-only treatments never advance or invent a given dose',async()=>{
 const c=setup();await animal(c,'Wilma');
 for(const text of ['Wilma refused her meds.','Wilma did not get her Baytril.','We missed Wilma\'s antibiotic.']){
  const p=await preview(c,text);assert(p.actions.some(a=>a.kind==='log'),text);assert(!p.actions.some(a=>a.kind==='create_task'),text);
 }
 const plan=await preview(c,'Wilma needs her Baytril on Monday.');
 assert(!plan.actions.some(a=>a.kind==='log'));assert.equal(plan.actions.find(a=>a.kind==='create_task').next_due,'2026-11-23');
});
test('a treatment advances the existing reminder instead of proposing another, and stops after the course',async()=>{
 const c=setup(),a=await animal(c,'Wilma');
 let r=await c.request('/api/tasks','POST',{animal_id:a.id,title:'Baytril',category:'Medication',interval_days:2,next_due:'2026-11-20',ends_on:'2026-11-22',active:true});assert.equal(r.status,201);const task=await r.json();
 const p=await preview(c,'Gave Wilma her Baytril.');
 assert(!p.actions.some(x=>x.kind==='create_task'));const log=p.actions.find(x=>x.kind==='log');assert.match(log.reminder,/Moves “Baytril” to 2026-11-22/);
 r=await c.request('/api/proposals/apply','POST',{actions:[log],occurred_on:'2026-11-20'});assert.equal(r.status,200);
 let row=c.sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(task.id);assert.equal(row.next_due,'2026-11-22');assert.equal(row.active,1);
 assert.equal(c.sqlite.prepare('SELECT task_id FROM events').get().task_id,task.id);
 // Repeating the same report does not add a second interval.
 await c.request('/api/proposals/apply','POST',{actions:[log],occurred_on:'2026-11-20'});
 assert.equal(c.sqlite.prepare('SELECT next_due FROM tasks WHERE id=?').get(task.id).next_due,'2026-11-22');
 // The dose on the last day finishes the course.
 r=await c.request('/api/events','POST',{animal_id:a.id,category:'Medication administered',detail:'Baytril given',occurred_at:'2026-11-22'});assert.equal(r.status,201);
 row=c.sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(task.id);assert.equal(row.active,0);
});
test('completing a scheduled treatment past its last day switches it off; invalid courses are refused',async()=>{
 const c=setup(),a=await animal(c,'Wilma');
 let r=await c.request('/api/tasks','POST',{animal_id:a.id,title:'Meloxicam',category:'Medication',interval_days:1,next_due:'2026-11-20',ends_on:'2026-11-10',active:true});assert.equal(r.status,422);
 const today=(await (await c.request('/api/health')).json()).today;
 r=await c.request('/api/tasks','POST',{animal_id:a.id,title:'Meloxicam',category:'Medication',interval_days:1,next_due:today,ends_on:today,active:true});assert.equal(r.status,201);const task=await r.json();
 r=await c.request('/api/tasks/'+task.id+'/complete','POST',{detail:'Given'});const out=await r.json();
 assert.equal(out.course_finished,true);assert.equal(c.sqlite.prepare('SELECT active FROM tasks').get().active,0);
 r=await c.request('/api/tasks/'+task.id,'PATCH',{ends_on:'2000-01-01'});assert.equal(r.status,422);
});
test('pronouns carry the previous animal, and statements that were not converted are listed',async()=>{
 const c=setup();await animal(c,'Wilma');
 const p=await preview(c,'Wilma ate two crickets. She also got her Baytril, next dose tomorrow. Cleaned the tub in room four.');
 assert(p.actions.some(a=>a.kind==='log'&&a.category==='Feeding'));
 const med=p.actions.find(a=>a.kind==='log'&&a.category==='Medication administered');assert.equal(med.animal_name,'Wilma');assert.equal(med.requires_confirmation,true);
 assert.deepEqual(p.unmatched,['Cleaned the tub in room four']);
 const two=await preview(c,'Wilma ate a cricket. Wilma ate a worm.');assert.equal(two.actions.filter(a=>a.category==='Feeding').length,2);
});
