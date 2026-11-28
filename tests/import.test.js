import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {setup} from './helpers.js';
import {parseImportCSV,MAX_CSV_LENGTH} from '../public/static/import-data.js';
import {importAnimal,duplicateReasons} from '../src/bulk-import.js';
import {_internal} from '../src/index.js';
import {currentRoster} from '../private/current-roster.js';
import {septemberRoster} from '../private/september-roster.js';
const turtle=(overrides={})=>({name:'Trial Turtle',species:'Box turtle',quantity:1,classification:'Rehabilitation',record_type:'Individual',...overrides});
const rows=(...animals)=>animals.map((animal,i)=>({source_row:i+2,animal}));
const preview=async(request,...animals)=>{const res=await request('/api/imports/preview','POST',{rows:rows(...animals)});assert.equal(res.status,200,await res.clone().text());return res.json();};
const approval=p=>({token:p.token,row_ids:p.rows.filter(r=>!r.errors.length&&!r.duplicates.length).map(r=>r.row_id),confirm_current:true,approve:true});

test('CSV parses BOM, CRLF, quoted commas, escaped quotes and multiline cells',()=>{
 const parsed=parseImportCSV('\uFEFFAnimal Name,Species,Current Housing\r\n"Turtle, ""A""",Box turtle,"ICU\nRack 2"\r\n');
 assert.deepEqual(parsed.rows,[{source_row:2,animal:{name:'Turtle, "A"',species:'Box turtle',housing:'ICU\nRack 2'}}]);
 assert.equal(parsed.ignored_columns,0);
});
test('CSV discards locations, notes, contacts, verified and treatment schedules before upload',()=>{
 const result=parseImportCSV('name,species,collection_location,release_location,care,notes,verified,contact_phone,next_due,active\nTrial,Box,SECRET_SITE,SECRET_RELEASE,OLD_TREATMENT,OLD_NOTE,true,PRIVATE_PHONE,2026-09-26,true');
 assert.equal(result.ignored_columns,8);assert.deepEqual(result.rows[0].animal,{name:'Trial',species:'Box'});
 assert.doesNotMatch(JSON.stringify(result),/SECRET|OLD_|PRIVATE/);
});
test('CSV rejects ambiguous headers, malformed syntax, bad row widths and resource limits',()=>{
 for(const text of ['', 'name,species', 'name,species\n"a,b', 'name,name,species\na,b,c', 'name,animal,species\na,b,c', 'name,\na,b', 'name,species\na,b,c','name,species\n"a"x,b','name,species\na"x,b', 'type,count\nBox,1', 'x'.repeat(MAX_CSV_LENGTH+1), 'name,species\n'+Array.from({length:201},(_,i)=>`T${i},Box`).join('\n')])assert.throws(()=>parseImportCSV(text));
});
test('import validation enforces positive counts, types, classifications and dates',()=>{
 assert.equal(importAnimal({name:'A',species:'Box'},_internal.animalPayload).quantity,1);
 assert.equal(importAnimal(turtle({quantity:'4',record_type:'Hatchling group'}),_internal.animalPayload).quantity,4);
 for(const overrides of [{quantity:0},{quantity:-1},{quantity:1.5},{quantity:'2x'},{quantity:10001},{quantity:2},{quantity:'',record_type:'Group'},{classification:'Ambassador'},{record_type:'Other'},{intake_date:'2026-02-30'}])assert.throws(()=>importAnimal(turtle(overrides),_internal.animalPayload));
});
test('duplicate detection normalizes spacing, punctuation, case and diacritics conservatively',()=>{
 assert.deepEqual(duplicateReasons({name:'Móna-Lisa',wrmd_case:'2026-001'},{name:'mona lisa',wrmd_case:'2026 001'}),['matching name or overlapping group identity','matching WRMD case']);
 assert.deepEqual(duplicateReasons({name:'Trial',wrmd_case:''},{name:'Other',wrmd_case:''}),[]);
});
test('preview creates no animals or tasks; approval imports chosen rows and no historical care',async()=>{
 const {request,sqlite}=setup();
 const p=await preview(request,turtle(),turtle({name:'Hatchlings',record_type:'Hatchling group',quantity:4,classification:'Permanent Ambassador'}));
 assert.equal(p.eligible_count,2);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM animals').get().n,0);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM tasks').get().n,0);
 const res=await request('/api/imports/apply','POST',{...approval(p),row_ids:[p.rows[1].row_id]});assert.equal(res.status,201,await res.clone().text());
 const animal=sqlite.prepare('SELECT * FROM animals').get();assert.equal(animal.name,'Hatchlings');assert.equal(animal.quantity,4);assert.equal(animal.classification,'Permanent Ambassador');assert.equal(animal.record_type,'Hatchling group');assert.equal(animal.verified,1);assert.equal(animal.legacy_care_notes,'');assert.equal(animal.notes,'');
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM tasks').get().n,0);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM events').get().n,0);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM import_previews').get().n,0);
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,409);
});
test('existing and within-file duplicates are blocked; legitimate rows remain selectable',async()=>{
 const {request,sqlite}=setup();await request('/api/animals','POST',turtle({name:'Mona Lisa',wrmd_case:'2026-001'}));
 const p=await preview(request,turtle({name:'mona-lisa'}),turtle({name:'New',wrmd_case:'2026 001'}),turtle({name:'Twin'}),turtle({name:'TWIN'}),turtle({name:'Clean'}));
 assert.equal(p.eligible_count,1);for(const row of p.rows.slice(0,4))assert.ok(row.duplicates.length);
 assert.equal((await request('/api/imports/apply','POST',{...approval(p),row_ids:[p.rows[0].row_id]})).status,422);
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,201);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM animals').get().n,2);
});
test('all-duplicate preview has no approval token and can never insert',async()=>{
 const {request}=setup();const p=await preview(request,turtle(),turtle());assert.equal(p.token,null);assert.equal(p.eligible_count,0);
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,422);
});
test('direct API bypass cannot add locations or historical treatments through preview',async()=>{
 const {request,sqlite}=setup();
 for(const extra of [{collection_location:'SECRET'},{release_location:'SECRET'},{notes:'old treatment'},{legacy_care_notes:'old treatment'},{tasks:[{active:true}]},{verified:true},{housing:'Found on Oak Street'},{name:'35.1234, -76.3456'}]){
  const p=await preview(request,turtle(extra));assert.equal(p.eligible_count,0);assert.ok(p.rows[0].errors.length);assert.equal(p.rows[0].animal,null);
 }
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM import_previews').get().n,0);
});
test('apply requires explicit approval, current-care confirmation, and authentic eligible row IDs',async()=>{
 const {request,sqlite}=setup();const p=await preview(request,turtle());
 for(const extra of [{approve:false},{confirm_current:false},{row_ids:[]},{row_ids:['999']},{row_ids:['1','1']},{animals:[turtle({name:'tampered'})]},{token:'invented-token'}]){
  const res=await request('/api/imports/apply','POST',{...approval(p),...extra});assert.ok([409,422].includes(res.status));
 }
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM animals').get().n,0);
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,201);
});
test('expired preview is rejected; stale previews reject after create, edit and delete',async()=>{
 const {request,sqlite}=setup();const p=await preview(request,turtle());sqlite.prepare('UPDATE import_previews SET expires_at=?').run('2000-01-01T00:00:00.000Z');
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,409);
 const q=await preview(request,turtle());const a=await (await request('/api/animals','POST',turtle({name:'Other'}))).json();
 assert.equal((await request('/api/imports/apply','POST',approval(q))).status,409);
 const r=await preview(request,turtle());await request('/api/animals/'+a.id,'PATCH',{housing:'ICU'});
 assert.equal((await request('/api/imports/apply','POST',approval(r))).status,409);
 const s=await preview(request,turtle());sqlite.prepare('DELETE FROM animals WHERE id=?').run(a.id);
 assert.equal((await request('/api/imports/apply','POST',approval(s))).status,409);
});
test('transaction-time revision check catches a roster edit after apply reads the preview',async()=>{
 const {request,sqlite,env}=setup();const p=await preview(request,turtle());
 const original=env.DB.batch;env.DB.batch=async(stmts)=>{sqlite.prepare('UPDATE import_roster_revision SET version=version+1').run();return original(stmts);};
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,409);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM animals').get().n,0);
});
test('failed insert rolls back all animals and the preview claim, allowing a safe retry',async()=>{
 const {request,sqlite}=setup();const p=await preview(request,turtle(),turtle({name:'Second'}));
 sqlite.exec("CREATE TRIGGER test_import_failure BEFORE INSERT ON animals WHEN NEW.name='Second' BEGIN SELECT RAISE(ABORT,'test failure'); END;");
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,500);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM animals').get().n,0);assert.equal(sqlite.prepare('SELECT claim FROM import_previews').get().claim,'');
 sqlite.exec('DROP TRIGGER test_import_failure');assert.equal((await request('/api/imports/apply','POST',approval(p))).status,201);
});
test('new migration preserves existing animals and schedules and classifies existing groups',()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO animals(id,name,species,quantity,created_at,updated_at) VALUES ('A','Existing','Box',3,'t','t'); INSERT INTO tasks(id,animal_id,title,category,next_due,created_at,updated_at) VALUES ('T','A','Soak','Soak','2026-10-26','t','t');");
 db.exec(readFileSync(new URL('../migrations/0002_bulk_import.sql',import.meta.url),'utf8'));
 assert.equal(db.prepare('SELECT record_type FROM animals').get().record_type,'Group');assert.equal(db.prepare('SELECT classification FROM animals').get().classification,'Rehabilitation');
 assert.equal(db.prepare('SELECT active FROM tasks').get().active,1);db.close();
});
test('manual add and edit preserve classifications and record types',async()=>{
 const {request}=setup();const a=await (await request('/api/animals','POST',turtle({quantity:3,record_type:'Hatchling group',classification:'Permanent Ambassador'}))).json();
 assert.equal(a.record_type,'Hatchling group');assert.equal(a.classification,'Permanent Ambassador');
 const res=await request('/api/animals/'+a.id,'PATCH',{classification:'Rehabilitation',record_type:'Group'});const changed=await res.json();assert.equal(changed.classification,'Rehabilitation');assert.equal(changed.record_type,'Group');
});

test('duplicate detection catches aliases and group overlap between source lists',()=>{
 for(const [name,other] of [['Sonnet & Opus','Sonnet'],['Sonnet & Opus','Opus'],['Asterin 1-2','Sonnet'],['Mary Shelly','Mary Shelley'],['Maeve 1 - Fable','Fable'],['Cooter clutch A 5-8','Cooter clutch A 5-13'],['Milo','Mama Milo']])assert.ok(duplicateReasons({name},{name:other}).length,name);
 assert.equal(duplicateReasons({name:'Milo 1-3'},{name:'Mama Milo'}).length,0);
 assert.equal(duplicateReasons({name:'Cooter clutch A 1-4'},{name:'Cooter clutch A 14'}).length,0);
});
test('CSV inherited object properties are discarded like other unsupported columns',()=>{
 const r=parseImportCSV('name,species,constructor,__proto__,toString\nA,Box,SECRET1,SECRET2,SECRET3');
 assert.equal(r.ignored_columns,3);assert.deepEqual(r.rows[0].animal,{name:'A',species:'Box'});
});

test('care level is independent of ambassador classification and defaults to review',async()=>{
 const {request}=setup();const created=await request('/api/animals','POST',turtle({classification:'Permanent Ambassador',care_level:'Red'}));
 assert.equal(created.status,201);const a=await created.json();assert.equal(a.care_level,'Red');assert.equal(a.classification,'Permanent Ambassador');
 const edited=await (await request('/api/animals/'+a.id,'PATCH',{care_level:'Yellow'})).json();assert.equal(edited.care_level,'Yellow');assert.equal(edited.classification,'Permanent Ambassador');
 const unknown=await (await request('/api/animals','POST',turtle({name:'Unknown'}))).json();assert.equal(unknown.care_level,'Unassigned');
 assert.equal((await request('/api/animals/'+a.id,'PATCH',{care_level:'Critical'})).status,422);
});
test('CSV care levels survive parsing, preview and approval without creating care tasks',async()=>{
 const {request,sqlite}=setup();const parsed=parseImportCSV('name,species,care_level\nTrial,Box turtle,Red');
 const p=await preview(request,parsed.rows[0].animal);assert.equal(p.rows[0].animal.care_level,'Red');
 assert.equal((await request('/api/imports/apply','POST',approval(p))).status,201);
 assert.equal(sqlite.prepare('SELECT care_level FROM animals').get().care_level,'Red');assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM tasks').get().n,0);
 const bad=await preview(request,turtle({care_level:'Critical'}));assert.equal(bad.eligible_count,0);
});
test('care-level migration preserves prior data and marks unknown existing levels for review',()=>{
 const db=new DatabaseSync(':memory:');for(const file of ['0001_initial.sql','0002_bulk_import.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 db.exec("INSERT INTO animals(id,name,species,quantity,classification,created_at,updated_at) VALUES ('A','Existing','Box',2,'Permanent Ambassador','t','t');");
 db.exec(readFileSync(new URL('../migrations/0003_care_levels.sql',import.meta.url),'utf8'));
 const a=db.prepare('SELECT * FROM animals').get();assert.equal(a.care_level,'Unassigned');assert.equal(a.classification,'Permanent Ambassador');assert.equal(a.quantity,2);assert.equal(a.updated_at,'t');
 assert.throws(()=>db.exec("UPDATE animals SET care_level='Critical'"));db.close();
});

// Works with either the real private rosters or the fictional examples.
test('prepared checklists validate, carry no care instructions or locations, and never duplicate each other',async()=>{
 const {request}=setup();
 for(const kind of ['current','september']){
  const source=await (await request('/api/imports/'+kind)).json();assert.ok(source.rows.length>0);
  assert.doesNotMatch(JSON.stringify(source.rows),/\b(?:found|released|collected)\s+(?:at|on|near|in)\b|antibiotic|ciproflox|eye drops|\d{3}-\d{3}-\d{4}/i);
  for(const row of source.rows){assert.ok(row.animal.name&&row.animal.species);assert.ok(['Rehabilitation','Permanent Ambassador'].includes(row.animal.classification));}
 }
 const current=await (await request('/api/imports/current')).json();
 const p=await preview(request,...current.rows.map(r=>r.animal));assert.equal(p.eligible_count,current.rows.length);
 assert.ok(current.rows.every(r=>['Green','Yellow','Red'].includes(r.animal.care_level)));
});
