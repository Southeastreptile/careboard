import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './helpers.js';

test('Today counts verified adult box turtles for feeding, including group sizes, excluding hatchlings',async()=>{
 const c=setup();
 const add=async animal=>assert.equal((await c.request('/api/animals','POST',{verified:true,...animal})).status,201);
 await add({name:'Pip',species:'Eastern box turtle'});
 await add({name:'Kame',species:'Chinese box turtle',classification:'Permanent Ambassador'});
 await add({name:'Trio',species:'Eastern box turtle',quantity:3,record_type:'Group'});
 await add({name:'Seeds 1-4',species:'Eastern box turtle hatchlings',quantity:4,record_type:'Hatchling group'});
 await add({name:'Tiny hatchling',species:'Eastern box turtle'});
 await add({name:'Moss',species:'Red-eared slider'});
 await add({name:'Not yet checked',species:'Eastern box turtle',verified:false});
 const d=await (await c.request('/api/dashboard')).json();
 assert.equal(d.box_turtles.count,5);
 assert.deepEqual(d.box_turtles.animals.map(a=>a.name),['Kame','Pip','Trio']);
 assert.equal(d.box_turtles.unverified,1);
});
