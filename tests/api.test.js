import { test } from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';
import worker from '../src/index.js';

test('D1 API smoke flow: create, verify, schedule, complete, PDF, and close',async()=>{
 const {request,sqlite}=setup();
 let res=await request('/api/health');assert.equal(res.status,200);
 const creation=await request('/api/animals','POST',{name:'Trial Turtle',species:'Eastern box turtle',verified:true,housing:'Indoor tub A'});
 assert.equal(creation.status,201);
 // Make a fresh request because the body was already consumed above only in failure branch.
 const row=sqlite.prepare('SELECT * FROM animals').get();assert.equal(row.name,'Trial Turtle');
 res=await request('/api/tasks','POST',{animal_id:row.id,title:'Soak',category:'Soak',next_due:'2026-10-24',interval_days:1,active:true});
 assert.equal(res.status,201);
 const tid=sqlite.prepare('SELECT id FROM tasks').get().id;
 res=await request('/api/tasks/'+tid+'/complete','POST',{detail:'Care given',recorded_by:'Test volunteer'});assert.equal(res.status,200);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM events').get().n,1);
 res=await request('/api/animals/'+row.id+'/closing-pdf','POST',{disposition:'Released',disposition_date:'2026-10-25',closing_notes:'Test completed'});
 assert.equal(res.status,200); assert.match(res.headers.get('content-type'),/pdf/);assert.match(await res.text(),/%PDF-1.4/);
 res=await request('/api/animals/'+row.id+'/close','POST',{disposition:'Released',disposition_date:'2026-10-25',closing_notes:'Test completed',pdf_saved:true,wrmd_date_recorded:true,confirm:'REMOVE'});assert.equal(res.status,200);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM animals').get().n,0);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM events').get().n,0);
});
test('unknown record fields and bypass host blocked',async()=>{
 const {request}=setup();
 let res=await request('/api/animals','POST',{name:'Turtle',species:'Box',collection_location:'Sensitive'});assert.equal(res.status,422);
 const other=await worker.fetch(new Request('https://careboard.example.workers.dev/api/animals'),{DB:{}});assert.equal(other.status,404);
 const unset=await worker.fetch(new Request('https://careboard.example.org/api/animals'),{DB:{}});assert.equal(unset.status,404,'fails closed without ALLOWED_HOST');
});
