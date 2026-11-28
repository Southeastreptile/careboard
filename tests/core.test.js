import {test} from 'node:test';
import assert from 'node:assert/strict';
import { _internal } from '../src/index.js';
import { closingPdf } from '../src/pdf.js';

test('animal payload accepts current enclosure and contact, not origin keys',()=>{
 const a=_internal.animalPayload({name:'Clover',species:'Russian tortoise',housing:'Third floor ICU',contact_name:'A Contact',contact_phone:'555-0100',verified:true});
 assert.equal(a.housing,'Third floor ICU'); assert.equal(a.verified,1);
 assert.throws(()=>_internal.animalPayload({name:'Clover',species:'Tortoise',found_at:'Home'}),/prohibited/);
 assert.throws(()=>_internal.animalPayload({name:'Clover',species:'Tortoise',notes:'Found on Oak Street near the road'}),/location/);
});
test('schedule and closure approval validation',()=>{
 assert.throws(()=>_internal.taskPayload({animal_id:'A',title:'Soak',category:'Soak',next_due:'2026-10-25',interval_days:366}),/Invalid interval_days/);
 assert.throws(()=>_internal.finishPayload({disposition:'Released',disposition_date:'2026-10-25',pdf_saved:true,wrmd_date_recorded:false,confirm:'REMOVE'},true),/WRMD/);
 assert.equal(_internal.finishPayload({disposition:'Released',disposition_date:'2026-10-25',pdf_saved:true,wrmd_date_recorded:true,confirm:'REMOVE'},true).disposition,'Released');
});
test('transcript is not stored; proposals only match verified animals',()=>{
 const roster=[{id:'1',name:'Clover',verified:1},{id:'2',name:'Flynn',verified:0}];
 const p=_internal.previewTranscript('I soaked Clover. I fed Flynn.',roster);
 assert.equal(p.actions.length,1); assert.equal(p.actions[0].animal_id,'1'); assert.equal(p.actions[0].kind,'log');
 assert.equal('text' in p,false);
});
test('PDF outputs valid header and xref and chronologically supplied events',()=>{
 const pdf=closingPdf({name:'Clover',species:'Russian tortoise',quantity:1,wrmd_case:'123',intake_date:'2026-10-10'},{disposition:'Released',disposition_date:'2026-10-25',closing_notes:'Looks good'},[{occurred_at:'2026-10-11T11:00:00Z',category:'Feeding',recorded_by:'Care team',source:'manual',detail:'Romaine eaten'}]);
 const s=new TextDecoder().decode(pdf);assert.ok(s.startsWith('%PDF-1.4'));assert.ok(s.includes('xref'));assert.ok(s.includes('Romaine eaten'));assert.ok(s.includes('%%EOF'));
});
