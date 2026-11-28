import { IMPORT_FIELDS, CLASSIFICATIONS, CARE_LEVELS, RECORD_TYPES, MAX_IMPORT_ROWS } from '../public/static/import-data.js';
import { septemberRoster } from '../private/september-roster.js';
import { currentRoster } from '../private/current-roster.js';
const normalized=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const fail=(status,message)=>Object.assign(new Error(message),{status});
function object(value,allowed){
 if(!value||Array.isArray(value)||typeof value!=='object')throw fail(422,'Expected an import object.');
 if(Object.keys(value).some(k=>!allowed.includes(k)))throw fail(422,'Unsupported import field. Only roster identity and current housing fields are accepted.');
}
export function importAnimal(input,animalPayload){
 object(input,IMPORT_FIELDS);
 const p={...input};
 if(p.quantity===undefined)p.quantity=p.record_type&&p.record_type!=='Individual'?'':1;
 if(typeof p.quantity==='string'&&/^\d+$/.test(p.quantity.trim()))p.quantity=Number(p.quantity.trim());
 if(!Number.isInteger(p.quantity)||p.quantity<1||p.quantity>10000)throw fail(422,'Enter a whole-number current count from 1 to 10000.');
 p.care_level=p.care_level||'Unassigned';
 if(!CARE_LEVELS.includes(p.care_level))throw fail(422,'Choose Green, Yellow, Red, or Unassigned care level.');
 p.classification=p.classification||'Rehabilitation';
 p.record_type=p.record_type||(p.quantity>1?'Group':'Individual');
 if(!CLASSIFICATIONS.includes(p.classification))throw fail(422,'Choose Rehabilitation or Permanent Ambassador.');
 if(!RECORD_TYPES.includes(p.record_type))throw fail(422,'Choose Individual, Hatchling group, or Group.');
 if(p.record_type==='Individual'&&p.quantity!==1)throw fail(422,'An individual must have a count of 1. Choose a group type for multiple animals.');
 const validated=animalPayload(p);
 // Keep only roster fields. Neither care notes nor verified flags can enter here.
 return Object.fromEntries(IMPORT_FIELDS.map(k=>[k,validated[k]]));
}
// Conservative aliases from the two reviewed rosters also catch a group that
// would re-import an animal already entered individually (and overlapping ranges).
const identityAliases={maryshelly:'maryshelley',syrinia:'sylina',milo:'mamamilo',vale:'veil',maeve1:'fable',maeve1fable:'fable',frida:'freeda',charlie:'charlee'};
function identityKeys(animal){
 const name=normalized(animal.name),range=String(animal.name||'').match(/^(.+?)\s+(\d+)\s*[-–]\s*(\d+)$/);
 const keys=new Set(name?[range?'range:'+normalized(range[1])+':'+Number(range[2])+':'+Number(range[3]):identityAliases[name]||name]:[]);
 const grouped={sonnetopus:['sonnet','opus'],asterin12:['sonnet','opus'],nyxandgwen:['nyx','gwyn']};
 if(grouped[name])grouped[name].forEach(k=>keys.add(k));
 if(range){const start=Number(range[2]),end=Number(range[3]);if(end>=start&&end-start<200)for(let n=start;n<=end;n++)keys.add(normalized(range[1])+n);}
 return keys;
}
export function duplicateReasons(animal,other){
 const reasons=[],a=identityKeys(animal),b=identityKeys(other);
 if([...a].some(k=>b.has(k)))reasons.push('matching name or overlapping group identity');
 if(normalized(animal.wrmd_case)&&normalized(animal.wrmd_case)===normalized(other.wrmd_case))reasons.push('matching WRMD case');
 return reasons;
}
export async function handleImport(request,db,path,{body,all,one,json,animalPayload,id,now}){
 if(path==='/api/imports/current'&&request.method==='GET')return json(currentRoster());
 if(path==='/api/imports/september'&&request.method==='GET')return json(septemberRoster());
 if(path==='/api/imports/preview'&&request.method==='POST'){
  const data=await body(request);object(data,['rows']);
  if(!Array.isArray(data.rows)||!data.rows.length||data.rows.length>MAX_IMPORT_ROWS)throw fail(422,'Select 1 to 200 current animals or groups.');
  const revision=await one(db,'SELECT version FROM import_roster_revision WHERE id=1');
  const existing=await all(db,'SELECT id,name,wrmd_case FROM animals');
  const rows=data.rows.map((row,i)=>{
   object(row,['animal','source_row']);
   if(!Number.isInteger(row.source_row)||row.source_row<1)throw fail(422,'Invalid source row.');
   let animal=null;const errors=[];
   try{animal=importAnimal(row.animal,animalPayload);}catch(e){if(!e.status)throw e;errors.push(e.message);}
   return {row_id:String(i+1),source_row:row.source_row,animal,errors,duplicates:[]};
  });
  for(const row of rows){
   if(!row.animal)continue;
   for(const other of existing){const reasons=duplicateReasons(row.animal,other);if(reasons.length)row.duplicates.push({existing_id:other.id,reason:reasons.join(' and ')});}
   for(const other of rows){if(other===row||!other.animal)continue;const reasons=duplicateReasons(row.animal,other.animal);if(reasons.length)row.duplicates.push({source_row:other.source_row,reason:reasons.join(' and ')});}
  }
  if((await one(db,'SELECT version FROM import_roster_revision WHERE id=1')).version!==revision.version)throw fail(409,'The roster changed during preview. Preview again.');
  const eligible=rows.filter(r=>!r.errors.length&&!r.duplicates.length).map(({row_id,animal})=>({row_id,animal}));
  const token=crypto.randomUUID()+crypto.randomUUID(),expires_at=new Date(Date.now()+15*60*1000).toISOString();
  await db.prepare('DELETE FROM import_previews WHERE expires_at<=?').bind(now()).run();
  if(eligible.length)await db.prepare('INSERT INTO import_previews(token,rows_json,roster_version,expires_at) VALUES (?,?,?,?)').bind(token,JSON.stringify(eligible),revision.version,expires_at).run();
  return json({token:eligible.length?token:null,expires_at,rows,eligible_count:eligible.length,notice:'Only approved current animals will be added. No care notes, treatments, or schedules are imported. Approval expires in 15 minutes and after any roster change.'});
 }
 if(path==='/api/imports/apply'&&request.method==='POST'){
  const data=await body(request);object(data,['token','row_ids','confirm_current','approve']);
  if(data.confirm_current!==true||data.approve!==true)throw fail(409,'Confirm the selected animals are currently in care and approve the preview.');
  if(typeof data.token!=='string'||data.token.length>100)throw fail(422,'Invalid import preview.');
  if(!Array.isArray(data.row_ids)||!data.row_ids.length||data.row_ids.length>MAX_IMPORT_ROWS||data.row_ids.some(x=>typeof x!=='string')||new Set(data.row_ids).size!==data.row_ids.length)throw fail(422,'Choose distinct eligible preview rows.');
  const session=await one(db,'SELECT * FROM import_previews WHERE token=?',data.token);
  if(!session||session.claim||session.expires_at<=now())throw fail(409,'This preview expired or was already imported. Preview again.');
  const saved=JSON.parse(session.rows_json),rows=data.row_ids.map(row_id=>saved.find(r=>r.row_id===row_id));
  if(rows.some(r=>!r))throw fail(422,'Only eligible rows from the saved preview may be imported.');
  // Claim and inserts execute in ONE D1 transaction. Only this claim may insert;
  // a retry or concurrent request cannot reuse it. Revision is checked at claim
  // time inside the transaction, covering edits between the read and the batch.
  const claim=crypto.randomUUID(),ts=now();
  const statements=[db.prepare("UPDATE import_previews SET claim=? WHERE token=? AND claim='' AND expires_at>? AND roster_version=(SELECT version FROM import_roster_revision WHERE id=1)").bind(claim,data.token,ts)];
  for(const row of rows){
   const p=importAnimal(row.animal,animalPayload);
   statements.push(db.prepare(`INSERT INTO animals (id,name,species,quantity,classification,record_type,care_level,wrmd_case,intake_date,housing,contact_name,contact_phone,notes,verified,legacy_care_notes,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,? WHERE EXISTS (SELECT 1 FROM import_previews WHERE token=? AND claim=?)`).bind(id('SERC'),p.name,p.species,p.quantity,p.classification,p.record_type,p.care_level,p.wrmd_case,p.intake_date,p.housing,'','','','',ts,ts,data.token,claim));
  }
  statements.push(db.prepare('DELETE FROM import_previews WHERE token=? AND claim=?').bind(data.token,claim));
  const result=await db.batch(statements);
  if(result[0].meta.changes!==1)throw fail(409,'The roster changed or this preview was already used. Preview again before importing.');
  return json({imported:rows.length,notice:'Current animals added. No care schedules were created.'},201);
 }
 throw fail(404,'Unknown import endpoint.');
}
