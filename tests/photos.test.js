import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';
import worker from '../src/index.js';
import {PHOTO_MODEL,MAX_PHOTO_BYTES,cleanReading} from '../src/photos.js';
const ORIGIN='https://careboard.example.org';
const photo=(bytes,type='image/jpeg')=>new Request(ORIGIN+'/api/photos/read',{method:'POST',headers:{origin:ORIGIN,'content-type':type},body:bytes});

test('a photo is read once, screened for locations, and nothing is stored',async()=>{
 const c=setup();let input;
 c.env.AI={run:async(model,body)=>{input={model,body};return {response:'Vet visit - Wilma\nBaytril 0.1 ml SQ SID x 10d\nFound on Oak Road near the creek.'};}};
 const r=await worker.fetch(photo(new Uint8Array(500).fill(7)),c.env);assert.equal(r.status,200);
 const out=await r.json();assert.match(out.text,/Baytril 0\.1 ml SQ SID x 10d/);assert(!out.text.includes('Oak'));assert.equal(out.excluded_statements,1);
 assert.equal(input.model,PHOTO_MODEL);
 const parts=input.body.messages[0].content;assert.equal(parts[0].type,'text');assert.equal(parts[1].type,'image_url');assert.match(parts[1].image_url.url,/^data:image\/jpeg;base64,/);
 for(const table of ['animals','tasks','events'])assert.equal(c.sqlite.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,0);
 assert.equal((await (await c.request('/api/integrations')).json()).photos,true);
});
test('photo errors are clear and never echo provider details',async()=>{
 const c=setup();
 assert.equal((await worker.fetch(photo(new Uint8Array(500)),c.env)).status,503);
 c.env.AI={run:async()=>{throw Error('secret provider detail');}};
 let r=await worker.fetch(photo(new Uint8Array(500)),c.env);assert.equal(r.status,502);assert(!(await r.text()).includes('secret'));
 assert.equal((await worker.fetch(photo(new Uint8Array(500),'application/pdf'),c.env)).status,415);
 assert.equal((await worker.fetch(photo(new Uint8Array(10)),c.env)).status,422);
 assert.equal((await worker.fetch(photo(new Uint8Array(MAX_PHOTO_BYTES+1)),c.env)).status,413);
 c.env.AI={run:async()=>({response:'NO TEXT'})};r=await worker.fetch(photo(new Uint8Array(500)),c.env);assert.equal((await r.json()).text,'');
 assert.equal(cleanReading('```\nWilma ate\n```'),'Wilma ate');
});
async function animal(c,name){const r=await c.request('/api/animals','POST',{name,species:'Eastern box turtle',verified:true});assert.equal(r.status,201);return r.json();}
test('vet notes about one chosen animal become reviewable entries and course reminders',async()=>{
 const c=setup(),wilma=await animal(c,'Wilma');await animal(c,'Vale');
 const text='Vet visit 11/26\nWt 412 g\nBaytril 0.1 ml SQ SID x 10d\nMeloxicam 0.05 ml PO q48h\nVale ate two worms.';
 const r=await c.request('/api/transcripts/preview','POST',{text,occurred_on:'2026-11-26',animal_id:wilma.id});assert.equal(r.status,200);const p=await r.json();
 const weight=p.actions.find(a=>a.category==='Weight');assert.equal(weight.animal_name,'Wilma');assert.equal(weight.requires_confirmation,true);
 const baytril=p.actions.find(a=>a.kind==='create_task'&&/Baytril/.test(a.title));assert.equal(baytril.animal_name,'Wilma');assert.equal(baytril.interval_days,1);assert.equal(baytril.next_due,'2026-11-27');assert.equal(baytril.ends_on,'2026-12-05');
 const melox=p.actions.find(a=>a.kind==='create_task'&&/Meloxicam/.test(a.title));assert.equal(melox.interval_days,2);
 // A vet order is not a dose already given.
 assert(!p.actions.some(a=>a.kind==='log'&&/Baytril/.test(a.detail)));
 // A line that names another animal still goes to that animal.
 assert.equal(p.actions.find(a=>a.category==='Feeding').animal_name,'Vale');
 assert.deepEqual(p.unmatched,['Vet visit 11/26']);
 const bad=await c.request('/api/transcripts/preview','POST',{text,animal_id:'SERC-NOPE'});assert.equal(bad.status,422);
});
