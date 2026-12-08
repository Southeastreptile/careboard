import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';

async function animal(c,fields){const r=await c.request('/api/animals','POST',{species:'Eastern box turtle',verified:true,...fields});assert.equal(r.status,201);return r.json();}

test('vet follow-up: flag, contacted and closed, each written to care history',async()=>{
 const c=setup(),a=await animal(c,{name:'Wilma',care_level:'Red'});
 const vet=(body)=>c.request(`/api/animals/${a.id}/vet`,'POST',body);
 assert.equal((await vet({action:'flag'})).status,422);
 assert.equal((await vet({action:'contacted'})).status,409);
 assert.equal((await vet({action:'flag',reason:'Found near the creek on Oak Road'})).status,422);
 assert.equal((await vet({action:'flag',reason:'Eye',address:'x'})).status,422);
 let r=await vet({action:'flag',reason:'Swollen left eye',recorded_by:'Linda'});assert.equal(r.status,200);let row=await r.json();
 assert.equal(row.vet_status,'needed');assert.equal(row.vet_reason,'Swollen left eye');assert.match(row.vet_flagged_on,/^\d{4}-\d{2}-\d{2}$/);
 row=await (await vet({action:'contacted'})).json();assert.equal(row.vet_status,'contacted');assert.equal(row.vet_reason,'Swollen left eye');assert.equal(row.vet_contacted_on,row.vet_flagged_on);
 row=await (await vet({action:'clear'})).json();assert.equal(row.vet_status,'');assert.equal(row.vet_reason,'');
 const history=c.sqlite.prepare('SELECT detail FROM events WHERE animal_id=? ORDER BY occurred_at,rowid').all(a.id).map(e=>e.detail);
 assert.deepEqual(history,['Flagged for vet: Swollen left eye','Vet contacted about: Swollen left eye','Vet follow-up closed (Swollen left eye)']);
});

test('Red and Yellow summary lists only those cases with schedules and recent care, and no contact details',async()=>{
 const c=setup();
 const wilma=await animal(c,{name:'Wilma',care_level:'Red',housing:'ICU tub 2',contact_name:'Pat Finder',contact_phone:'555-0100',notes:'Shell fracture, healing'});
 const vale=await animal(c,{name:'Vale',care_level:'Yellow'});
 await animal(c,{name:'Moss',care_level:'Green'});
 await c.request(`/api/animals/${wilma.id}/vet`,'POST',{action:'flag',reason:'Recheck shell',recorded_by:'Linda'});
 assert.equal((await c.request('/api/tasks','POST',{animal_id:wilma.id,title:'Baytril 0.1 ml SQ',category:'Medication',next_due:'2026-12-01',interval_days:1,ends_on:'2026-12-05'})).status,201);
 assert.equal((await c.request('/api/events','POST',{animal_id:vale.id,category:'Feeding',detail:'Ate two worms',recorded_by:'Sam Volunteer'})).status,201);
 const s=await (await c.request('/api/summaries/red-yellow?days=7')).json();
 assert.equal(s.days,7);assert.equal(s.count,2);
 assert.deepEqual(s.cases.map(x=>x.animals.map(a=>a.name)),[['Wilma'],['Vale']]);
 assert.match(s.text,/== RED: CLOSE MONITORING \(1\) ==/);
 assert.match(s.text,/Baytril 0\.1 ml SQ \(Medication\), daily, next Dec 1, 2026, last day Dec 5, 2026/);
 assert.match(s.text,/Vet: Needs vet contact - Recheck shell/);
 assert.match(s.text,/Feeding: Ate two worms/);
 for(const hidden of ['Moss','Pat Finder','555-0100','Sam Volunteer','Linda'])assert(!s.text.includes(hidden),hidden);
 assert.equal((await (await c.request('/api/summaries/red-yellow?days=999')).json()).days,14);
 const pdf=await c.request('/api/summaries/red-yellow.pdf');assert.equal(pdf.headers.get('content-type'),'application/pdf');assert.match(pdf.headers.get('content-disposition'),/SERC_Red_Yellow_Cases_/);
 const bytes=new TextDecoder().decode(await pdf.arrayBuffer());assert(bytes.startsWith('%PDF-1.4'));assert(bytes.includes('(Wilma - Eastern box turtle) Tj'));
});

test('closing a case removes its vet flag with the animal',async()=>{
 const c=setup(),a=await animal(c,{name:'Wilma',care_level:'Yellow'});
 await c.request(`/api/animals/${a.id}/vet`,'POST',{action:'flag',reason:'Recheck'});
 const r=await c.request(`/api/animals/${a.id}/close`,'POST',{disposition:'Released',disposition_date:'2026-11-28',closing_notes:'',pdf_saved:true,wrmd_date_recorded:true,confirm:'REMOVE'});
 assert.equal(r.status,200);
 assert.equal(c.sqlite.prepare("SELECT COUNT(*) n FROM animals WHERE vet_status<>''").get().n,0);
});

test('summary dates care by the New York day, not UTC',async()=>{
 const {caseSummary}=await import('../src/summary.js');const {_internal}=await import('../src/index.js');
 const s=caseSummary({animals:[{id:'A',name:'Wilma',species:'Box turtle',quantity:1,care_level:'Red',intake_date:'',housing:'',notes:''}],tasks:[],
  events:[{animal_id:'A',occurred_at:'2026-11-29T02:30:00.000Z',category:'Feeding',detail:'Ate late'},{animal_id:'A',occurred_at:'2026-11-21T03:00:00.000Z',category:'Soak',detail:'Too old'}],
  today:'2026-11-28',days:7,plusDays:_internal.plusDays});
 assert.deepEqual(s.cases[0].animals[0].events.map(e=>[e.day,e.detail]),[['2026-11-28','Ate late']]);
});
