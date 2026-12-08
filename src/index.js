import { transcribeRecording, recordingEngines } from './recordings.js';
import { matchingSoakSchedule, advanceSoakStatement, careDay } from './soak-schedules.js';
import { handleGranola } from './granola.js';
import { readPhoto } from './photos.js';
import { MEDICATION, WOUND, PAST_TREATMENT, reportedPart, treatmentNotGiven, treatmentSchedule, treatmentTitle, matchingTreatmentSchedule, advanceTreatmentStatement } from './treatments.js';
/* SERC Careboard v0.2 — active animal care on Cloudflare Workers + D1.
   Cloudflare Access must protect the custom domain. No origin/release site data. */
import { closingPdf } from './pdf.js';
import { caseSummary, summaryPdf, SUMMARY_DAYS } from './summary.js';
import { handleImport } from './bulk-import.js';
import { handleInsights } from './care-insights.js';
import { CARE_LEVELS } from '../public/static/import-data.js';

const CATEGORIES=['Feeding','Soak','Water / habitat','Cleaning','Weight','Health observation','Medication','Wound care','Other'];
const EVENTS=[...CATEGORIES,'Medication administered','General observation'];
const DISPOSITIONS=['Released','Transferred','Deceased','Euthanized','Other'];
const SOURCE=['manual','transcript','assistant'];
const ANIMAL_FIELDS=['name','species','quantity','wrmd_case','intake_date','housing','contact_name','contact_phone','notes','verified','classification','record_type','care_level'];
const TASK_FIELDS=['animal_id','title','category','interval_days','next_due','instructions','active','ends_on'];
const EVENT_FIELDS=['animal_id','category','detail','recorded_by','source','occurred_at'];
const BLOCKED_KEYS=/^(?:origin|original_location|release_location|capture_location|found_at|found_location|collection_?site|collection_?location|release_?site|gps|coordinates?|latitude|longitude|address|street|county|city)$/i;
const SENSITIVE=/\b(?:found|collected|picked\s*up|rescued|located|originat(?:e|ed)|came\s+from|released|discovered|capture\s+site)\s+(?:\w+\s+){0,4}?(?:at|on|near|from|in|along|by|off|beside)\b|\b(?:gps|coordinates?|latitude|longitude|lat\s*[:=]|lon\s*[:=]|long\s*[:=])\b|\b\d{1,5}\s+(?:[A-Za-z]+\s+){1,5}(?:st(?:reet)?|rd|road|ave(?:nue)?|blvd|drive|dr|lane|ln|court|ct|highway|hwy|trail|trl)\b/i;
const LATLON=/\b-?\d{1,2}\.\d{3,}\s*[,/]\s*-?\d{1,3}\.\d{3,}\b/;
const MAXBODY=85000;
const TZ='America/New_York';
function now(){return new Date().toISOString();}
function today(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(a=>[a.type,a.value]));return `${p.year}-${p.month}-${p.day}`;}
function plusDays(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function id(prefix){return prefix+'-'+crypto.randomUUID().replaceAll('-','').slice(0,prefix==='EVT'?12:10).toUpperCase();}
function error(status, detail){return Object.assign(new Error(detail),{status});}
function json(value,status=200,headers={}){return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});}
function requireObject(value){if(!value||Array.isArray(value)||typeof value!=='object')throw error(422,'Expected an object');return value;}
function exactKeys(obj,allowed){for(const key of Object.keys(obj)){if(BLOCKED_KEYS.test(key))throw error(422,'Collection and release locations are prohibited in Careboard.');if(!allowed.includes(key))throw error(422,'Unsupported field: '+key);}}
function str(value,field,{required=false,max=3000,def=''}={}){
 if(value==null)value=def;
 if(typeof value!=='string')throw error(422,field+' must be text');
 value=value.trim();
 if(value.length>max||required&&!value)throw error(422,field+' is missing or too long');
 if(SENSITIVE.test(value)||LATLON.test(value))throw error(422,field+' seems to include a collection or release location. Enter that only in WRMD.');
 return value;
}
function integer(value,field,{min=0,max=10000,def=0}={}){if(value===undefined)value=def;if(!Number.isInteger(value)||value<min||value>max)throw error(422,'Invalid '+field);return value;}
function bool(value,field,def=false){if(value===undefined)value=def;if(typeof value!=='boolean')throw error(422,'Invalid '+field);return Number(value);}
function date(value,field,{required=false}={}){
 const v=str(value,field,{max:10,required});if(!v)return v;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw error(422,'Invalid '+field);
 return v;
}
function oneOf(value,field,choices,def){if(value===undefined)value=def;if(!choices.includes(value))throw error(422,'Invalid '+field);return value;}
function animalPayload(o,patch=false){requireObject(o);exactKeys(o,ANIMAL_FIELDS);if(patch&&!Object.keys(o).length)throw error(400,'No changes provided');
 const out={};for(const key of Object.keys(o)){const v=o[key];switch(key){
 case 'name':case 'species':out[key]=str(v,key,{required:true,max:120});break;
 case 'quantity':out[key]=integer(v,key);break;
 case 'wrmd_case':out[key]=str(v,key,{max:80});break;
 case 'intake_date':out[key]=date(v,key);break;
 case 'housing':out[key]=str(v,key,{max:160});break;
 case 'contact_name':out[key]=str(v,key,{max:140});break;
 case 'contact_phone':out[key]=str(v,key,{max:50});break;
 case 'notes':out[key]=str(v,key,{max:3000});break;
 case 'verified':out[key]=bool(v,key);break;
 case 'care_level':out[key]=oneOf(v,key,CARE_LEVELS);break;
 case 'classification':out[key]=oneOf(v,key,['Rehabilitation','Permanent Ambassador']);break;
 case 'record_type':out[key]=oneOf(v,key,['Individual','Hatchling group','Group']);break;
 }}
 if(!patch){for(const key of ANIMAL_FIELDS){if(!(key in out)){if(['name','species'].includes(key))throw error(422,'Missing '+key);out[key]=key==='quantity'?1:key==='verified'?0:key==='care_level'?'Unassigned':key==='classification'?'Rehabilitation':key==='record_type'?(out.quantity>1?'Group':'Individual'):'';}}}
 return out;
}
function taskPayload(o,patch=false){requireObject(o);exactKeys(o,patch?TASK_FIELDS.filter(x=>x!=='animal_id'):TASK_FIELDS);if(patch&&!Object.keys(o).length)throw error(400,'No changes provided');
 const out={};for(const key of Object.keys(o)){const v=o[key];switch(key){
 case 'animal_id':out[key]=str(v,key,{required:true,max:80});break;
 case 'title':out[key]=str(v,key,{required:true,max:160});break;
 case 'category':out[key]=oneOf(v,key,CATEGORIES,'Other');break;
 case 'interval_days':out[key]=integer(v,key,{max:365});break;
 case 'next_due':out[key]=date(v,key,{required:true});break;
 case 'instructions':out[key]=str(v,key,{max:2500});break;
 case 'active':out[key]=bool(v,key,true);break;
 case 'ends_on':out[key]=date(v,key);break;
 }}
 if(!patch){for(const key of TASK_FIELDS){if(!(key in out)){if(['animal_id','title','next_due'].includes(key))throw error(422,'Missing '+key);out[key]=key==='category'?'Other':key==='active'?1:key==='interval_days'?0:'';}}}
 if(!patch)checkCourse(out);
 return out;
}
function checkCourse(t){if(t.ends_on&&t.next_due&&t.ends_on<t.next_due)throw error(422,'The last treatment day is before the next due date');}
function eventPayload(o){requireObject(o);exactKeys(o,EVENT_FIELDS);return {
 animal_id:str(o.animal_id,'animal_id',{required:true,max:80}),
 category:oneOf(o.category,'category',EVENTS,'General observation'),
 detail:str(o.detail,'detail',{required:true,max:3000}),
 recorded_by:str(o.recorded_by,'recorded_by',{max:120,def:'Care team'}),
 source:oneOf(o.source,'source',SOURCE,'manual'),
 occurred_at:o.occurred_at?str(o.occurred_at,'occurred_at',{max:32}):now()
 };}
function finishPayload(o,confirm=false){requireObject(o);exactKeys(o,confirm?['disposition','disposition_date','closing_notes','pdf_saved','wrmd_date_recorded','confirm']:['disposition','disposition_date','closing_notes']);
 const p={disposition:oneOf(o.disposition,'disposition',DISPOSITIONS),disposition_date:date(o.disposition_date,'disposition_date',{required:true}),closing_notes:str(o.closing_notes,'closing_notes',{max:3000})};
 if(confirm){if(o.pdf_saved!==true||o.wrmd_date_recorded!==true||o.confirm!=='REMOVE')throw error(409,'Save the closing PDF, record the final disposition in WRMD, then type REMOVE.');}return p;
}
async function body(request){const b=await request.text();if(b.length>MAXBODY)throw error(413,'Request too large');try{return JSON.parse(b);}catch{throw error(400,'Invalid JSON');}}
async function all(db,sql,...params){const s=db.prepare(sql);return (await (params.length?s.bind(...params):s).all()).results;}
async function one(db,sql,...params){const s=db.prepare(sql);return (params.length?s.bind(...params):s).first();}
async function exists(db,table,key){const result=await one(db,`SELECT * FROM ${table} WHERE id=?`,key);if(!result)throw error(404,table==='animals'?'Animal not found':'Task not found');return result;}
async function careEventStatements(db,p){
 const eventId=id('EVT'),timestamp=now(),soak=await matchingSoakSchedule(db,p,today()),treatment=soak?null:await matchingTreatmentSchedule(db,p,today()),match=soak||treatment;
 const statements=[db.prepare('INSERT INTO events (id,animal_id,task_id,category,detail,recorded_by,source,occurred_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(eventId,p.animal_id,match?.task.id||null,p.category,p.detail,p.recorded_by,p.source,p.occurred_at,timestamp)];
 if(soak)statements.push(advanceSoakStatement(db,soak,timestamp,plusDays));
 if(treatment)statements.push(advanceTreatmentStatement(db,treatment,timestamp,plusDays));
 return {id:eventId,statements};
}
// Feeding count: box turtles that are not hatchlings, counting group sizes.
// Only verified (confirmed current) animals count; unverified ones are reported separately.
function adultBoxTurtles(animals){
 const adult=a=>/\bbox turtles?\b/i.test(a.species)&&!/hatchling/i.test(a.species+' '+a.name)&&a.record_type!=='Hatchling group';
 const list=animals.filter(adult),current=list.filter(a=>a.verified);
 return {count:current.reduce((n,a)=>n+(Number(a.quantity)||0),0),animals:current.map(a=>({id:a.id,name:a.name,quantity:Number(a.quantity)||0})),unverified:list.length-current.length};
}
function filteredTranscript(text){let excluded=0;const kept=text.split(/(?<=[.!?])\s+|\n+/).filter(line=>{if(SENSITIVE.test(line)||LATLON.test(line)){excluded++;return false;}return true;});return {text:kept.join('\n').trim(),excluded_statements:excluded};}

function csv(rows){if(!rows.length)return '';const cols=Object.keys(rows[0]);const protect=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};return [cols.map(protect).join(','),...rows.map(r=>cols.map(c=>protect(r[c])).join(','))].join('\r\n');}
function safeFilename(s){return String(s).replace(/[^a-z0-9_-]+/gi,'_').slice(0,48);}
const FUTURE=/\b(need(?:s)? to|should|tomorrow|next|again on|schedule|plan to|let.s|going to|must)\b/;
const PRONOUN=/\b(?:he|she|they|it|him|her|his|its|their|them)\b/;
const WEEKDAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
function previewTranscript(text,animals,reportDay=today(),tasks=[],about=null){
 const sentences=text.split(/[\n!?;]+|(?<!\d)\.|\.(?!\d)/).map(x=>x.trim()).filter(Boolean), actions=[],warnings=[],unmatched=[];let skipped=0,previous=[];
 const sorted=animals.filter(a=>a.verified===1).sort((a,b)=>b.name.length-a.name.length);
 const addTask=action=>{if(!actions.some(x=>x.kind==='create_task'&&x.animal_id===action.animal_id&&x.category===action.category&&x.title===action.title&&x.next_due===action.next_due))actions.push(action);};
 const reminders=(a,category)=>tasks.filter(t=>t.animal_id===a.id&&t.category===category&&t.active===1&&t.interval_days>0);
 const ask=(a,what)=>`When is ${a.name}'s next ${what.toLowerCase()} due?`;
 for(const sentence of sentences){if(sentence.length>3000){warnings.push('A statement was too long for a care entry; split it into shorter factual reports.');skipped++;continue;}
 if(SENSITIVE.test(sentence)||LATLON.test(sentence)){warnings.push('A collection or release location statement was excluded; keep that only in WRMD.');skipped++;continue;}
 let matched=[];for(const a of sorted){const re=new RegExp('(^|[^\\w])'+a.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|[^\\w])','i');if(re.test(sentence)&&!matched.some(m=>m.name.toLowerCase().includes(a.name.toLowerCase())))matched.push(a);}
 const lower=sentence.toLowerCase();
 // "Wilma ate. She also got her Baytril." The second sentence refers back to the
 // one animal just named; such proposals are always left for review.
 let carried=false;if(!matched.length&&previous.length===1&&PRONOUN.test(lower)){matched=previous;carried=true;}
 // Notes the caregiver said are all about one animal (a vet sheet, say): unnamed lines go to it, for review.
 if(!matched.length&&about){matched=[about];carried=true;}
 if(!matched.length){skipped++;unmatched.push(sentence);previous=[];continue;}
 previous=matched;
 const future=FUTURE.test(lower);
 let due=null;if(future){if(/\btomorrow\b/.test(lower))due=plusDays(reportDay,1);else {for(const [i,day] of WEEKDAYS.entries()){if(new RegExp('\\b'+day+'\\b').test(lower)){const curr=new Date(reportDay+'T12:00:00Z').getUTCDay();due=plusDays(reportDay,(i-curr+7)%7||7);break;}}}}
 const patterns=[['Wound care',WOUND,'Bandage change'],['Soak',/\bsoak(?:ed|ing|s)?\b/,'Soak'],['Feeding',/\b(fed|ate|eaten|feeding|offer fish|offer food)\b/,'Feeding'],['Medication administered',MEDICATION,'Medication'],['Water / habitat',/\b(water change|topped off|refilled|mist(?:ed|ing)?|spray(?:ed|ing)?)\b/,'Water / habitat'],['Cleaning',/\b(cleaned|cleaning|disinfected)\b/,'Cleaning'],['Weight',/\b(weigh(?:ed|ing)?|\d+\s*(g|grams|kg))\b/,'Weight'],['Health observation',/\b(wound|improv(?:ed|ing)|better|worse|lethargic|alert|injur(?:ed|y)|looks)\b/,'Health observation']];
 let found=0;for(const [category,re,title] of patterns){if(!re.test(lower))continue;found++;for(const a of matched){
 if(category==='Medication administered'||category==='Wound care'){treatmentProposal(a,category,sentence,lower,carried);continue;}
 if(future){const action={kind:'create_task',animal_id:a.id,animal_name:a.name,title,category,next_due:due||'',interval_days:0,ends_on:'',instructions:'Review against the original recording before approval.',requires_confirmation:true};if(!due){action.needs_schedule=true;action.question=ask(a,title);}addTask(action);}
 else{const action={kind:'log',animal_id:a.id,animal_name:a.name,category,detail:sentence,requires_confirmation:carried||['Health observation'].includes(category)};if(!actions.some(x=>x.kind==='log'&&x.animal_id===a.id&&x.category===category&&x.detail===sentence))actions.push(action);}
 }}if(!found){skipped++;unmatched.push(sentence);}
 }
 function treatmentProposal(a,category,sentence,lower,carried){
  const taskCategory=category==='Wound care'?'Wound care':'Medication',what=treatmentTitle(lower,taskCategory);
  const reported=reportedPart(lower),schedule=treatmentSchedule(lower,reportDay,plusDays),existing=reminders(a,taskCategory);
  // A frequency or course with no "gave/given" is an order (a vet sheet, a plan), not a dose already given.
  const futureOnly=(FUTURE.test(lower)||/\b(?:needs?|will|due)\b/.test(lower)||Boolean(schedule.interval_days||schedule.ends_on))&&!PAST_TREATMENT.test(reported);
  if(!futureOnly){
   const log={kind:'log',animal_id:a.id,animal_name:a.name,category,detail:sentence,requires_confirmation:true};
   if(!actions.some(x=>x.kind==='log'&&x.animal_id===a.id&&x.category===category&&x.detail===sentence))actions.push(log);
   if(treatmentNotGiven(lower))return;
   if(schedule.ended){if(existing.length)warnings.push(`${a.name}: the course was reported finished. Turn off “${existing[0].title}” in Care schedules if it is still active.`);return;}
   if(existing.length===1){const next=plusDays(reportDay,existing[0].interval_days);log.reminder=existing[0].ends_on&&next>existing[0].ends_on?`Ends “${existing[0].title}” (course finished)`:`Moves “${existing[0].title}” to ${next}`;return;}
   if(existing.length>1){warnings.push(`${a.name} has more than one active ${taskCategory.toLowerCase()} reminder, so none was moved. Update them in Care schedules.`);return;}
  }else if(existing.length){warnings.push(`${a.name} already has an active ${taskCategory.toLowerCase()} reminder (“${existing[0].title}”); no new one was proposed.`);return;}
  const next=schedule.next_due||'';
  if(next&&schedule.ends_on&&next>schedule.ends_on)return;
  const noun=taskCategory==='Wound care'?'treatment':'dose';
  const action={kind:'create_task',animal_id:a.id,animal_name:a.name,title:`${what} — next ${noun}${schedule.frequency?' ('+schedule.frequency+')':''}`,category:taskCategory,next_due:next,interval_days:schedule.interval_days||0,ends_on:schedule.ends_on,instructions:'From a reviewed care report. Confirm the dose and frequency against the treatment plan.',requires_confirmation:true};
  if(!next){action.needs_schedule=true;action.question=ask(a,what+' '+noun);}
  addTask(action);
 }
 if(!actions.length)warnings.push('No actionable statements matched verified roster animals.');
 return {actions,skipped_statements:skipped,unmatched:unmatched.slice(0,40).map(s=>s.slice(0,240)),warnings:[...new Set(warnings)],notice:'Conservative rules-based extraction only. Review every suggested action; source transcript is not stored.'};
}
async function handleApi(request, env, path, url){const db=env.DB;if(!db)throw error(503,'D1 binding DB is missing');const method=request.method;
 if(path==='/api/insights'||path.startsWith('/api/insights/'))return handleInsights(request,env,path,{db,all,one,json,body,today,now,safeText:str});
 if(path.startsWith('/api/imports/'))return handleImport(request,db,path,{body,all,one,json,animalPayload,id,now});
 if(path==='/api/recordings/transcribe'&&method==='POST')return transcribeRecording(request,env,{json,filterText:filteredTranscript,keyterms:async()=>(await all(db,'SELECT name FROM animals WHERE verified=1 ORDER BY name COLLATE NOCASE')).map(a=>a.name)});
 if(path==='/api/photos/read'&&method==='POST')return readPhoto(request,env,{json,filterText:filteredTranscript});
 if(path==='/api/integrations'&&method==='GET')return json({recording:recordingEngines(env),granola:Boolean(env.GRANOLA_API_KEY),photos:Boolean(env.AI?.run)});
 if(path.startsWith('/api/granola/'))return handleGranola(request,env,path,url,{json,filterText:filteredTranscript,careDay,plusDays,today});
 if(path==='/api/health'&&method==='GET')return json({ok:true,version:'0.2.0',today:today(),mode:'cloudflare-d1'});
 if(path==='/api/animals'&&method==='GET')return json(await all(db,'SELECT * FROM animals ORDER BY name COLLATE NOCASE, id'));
 if(path==='/api/animals'&&method==='POST'){
 const p=animalPayload(await body(request));const aid=id('SERC'),ts=now();await db.prepare(`INSERT INTO animals (id,name,species,quantity,wrmd_case,intake_date,housing,contact_name,contact_phone,notes,verified,legacy_care_notes,created_at,updated_at,classification,record_type,care_level) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(aid,p.name,p.species,p.quantity,p.wrmd_case,p.intake_date,p.housing,p.contact_name,p.contact_phone,p.notes,p.verified,'',ts,ts,p.classification,p.record_type,p.care_level).run();return json(await exists(db,'animals',aid),201);
 }
 let match=path.match(/^\/api\/animals\/([^/]+)\/vet$/);
 // Vet follow-up: flag, mark contacted, or clear. Each step is written to care history.
 if(match&&method==='POST'){
 const a=await exists(db,'animals',match[1]),data=requireObject(await body(request));exactKeys(data,['action','reason','recorded_by']);
 const action=oneOf(data.action,'action',['flag','contacted','clear']),recordedBy=str(data.recorded_by,'recorded_by',{max:120,def:'Care team'}),ts=now(),day=today();
 let reason=str(data.reason,'reason',{max:500,def:a.vet_reason||''});
 if(action==='flag'&&!reason)throw error(422,'Say briefly why the vet is needed.');
 if(action==='contacted'&&!a.vet_status)throw error(409,a.name+' is not flagged for the vet.');
 const set=action==='flag'?['needed',reason,a.vet_status?a.vet_flagged_on||day:day,'']:action==='contacted'?['contacted',reason,a.vet_flagged_on||day,day]:['','','',''];
 const detail=action==='flag'?'Flagged for vet: '+reason:action==='contacted'?'Vet contacted'+(reason?' about: '+reason:''):'Vet follow-up closed'+(a.vet_reason?' ('+a.vet_reason+')':'');
 await db.batch([db.prepare('UPDATE animals SET vet_status=?,vet_reason=?,vet_flagged_on=?,vet_contacted_on=?,updated_at=? WHERE id=?').bind(...set,ts,a.id),db.prepare('INSERT INTO events (id,animal_id,task_id,category,detail,recorded_by,source,occurred_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id('EVT'),a.id,null,'Health observation',str(detail,'detail',{max:3000}),recordedBy,'manual',ts,ts)]);
 return json(await exists(db,'animals',a.id));
 }
 match=path.match(/^\/api\/animals\/([^/]+)$/);
 if(match&&method==='PATCH'){
 const aid=match[1];await exists(db,'animals',aid);const p=animalPayload(await body(request),true);p.updated_at=now();const cols=Object.keys(p);await db.prepare('UPDATE animals SET '+cols.map(k=>k+'=?').join(',')+' WHERE id=?').bind(...cols.map(k=>p[k]),aid).run();return json(await exists(db,'animals',aid));
 }
 if(path==='/api/tasks'&&method==='GET'){let q='SELECT t.*, a.name animal_name, a.housing, a.verified FROM tasks t JOIN animals a ON a.id=t.animal_id';if(url.searchParams.get('all')!=='true')q+=' WHERE t.active=1';q+=' ORDER BY t.next_due,t.title';return json(await all(db,q));}
 if(path==='/api/tasks'&&method==='POST'){
 const p=taskPayload(await body(request));const a=await exists(db,'animals',p.animal_id);if(p.active&&!a.verified)throw error(409,'Verify the animal before activating care tasks');const tid=id('TASK'),ts=now();await db.prepare('INSERT INTO tasks (id,animal_id,title,category,interval_days,next_due,instructions,active,created_at,updated_at,ends_on) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(tid,p.animal_id,p.title,p.category,p.interval_days,p.next_due,p.instructions,p.active,ts,ts,p.ends_on).run();return json(await exists(db,'tasks',tid),201);
 }
 match=path.match(/^\/api\/tasks\/([^/]+)$/);
 if(match&&method==='PATCH'){
 const tid=match[1],t=await exists(db,'tasks',tid),p=taskPayload(await body(request),true);checkCourse({...t,...p});if(p.active){const a=await exists(db,'animals',t.animal_id);if(!a.verified)throw error(409,'Animal must be verified');}p.updated_at=now();const keys=Object.keys(p);await db.prepare('UPDATE tasks SET '+keys.map(k=>k+'=?').join(',')+' WHERE id=?').bind(...keys.map(k=>p[k]),tid).run();return json(await exists(db,'tasks',tid));
 }
 if(match&&method==='DELETE'){await exists(db,'tasks',match[1]);await db.prepare('DELETE FROM tasks WHERE id=?').bind(match[1]).run();return json({ok:true});}
 if(path==='/api/events'&&method==='GET'){
 const limit=Math.min(1000,Math.max(1,Number(url.searchParams.get('limit'))||300));const aid=url.searchParams.get('animal_id');return json(aid?await all(db,'SELECT e.*,a.name animal_name FROM events e JOIN animals a ON a.id=e.animal_id WHERE e.animal_id=? ORDER BY e.occurred_at DESC LIMIT ?',aid,limit):await all(db,'SELECT e.*,a.name animal_name FROM events e JOIN animals a ON a.id=e.animal_id ORDER BY e.occurred_at DESC LIMIT ?',limit));
 }
 if(path==='/api/events'&&method==='POST'){
 const p=eventPayload(await body(request));await exists(db,'animals',p.animal_id);if(Number.isNaN(Date.parse(p.occurred_at)))throw error(422,'Invalid occurred_at');const entry=await careEventStatements(db,p);await db.batch(entry.statements);return json({id:entry.id,ok:true},201);
 }
 match=path.match(/^\/api\/tasks\/([^/]+)\/complete$/);
 if(match&&method==='POST'){
 const t=await exists(db,'tasks',match[1]);if(!t.active)throw error(409,'This task is inactive');const data=requireObject(await body(request));exactKeys(data,['detail','recorded_by','source']);const note=str(data.detail,'detail',{required:true,max:3000,def:'Completed'}),recordedBy=str(data.recorded_by,'recorded_by',{max:120,def:'Care team'}),source=oneOf(data.source,'source',SOURCE,'manual');
 let next=t.interval_days?plusDays(today(),t.interval_days):null;const ts=now();if(next&&t.ends_on&&next>t.ends_on)next=null;const eventCategory=EVENTS.includes(t.category)?t.category:'Other';
 await db.batch([db.prepare('INSERT INTO events (id,animal_id,task_id,category,detail,recorded_by,source,occurred_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id('EVT'),t.animal_id,t.id,eventCategory,str(t.title+': '+note,'detail',{max:3000}),recordedBy,source,ts,ts),db.prepare('UPDATE tasks SET next_due=?,active=?,updated_at=? WHERE id=?').bind(next||t.next_due,next?1:0,ts,t.id)]);
 return json({ok:true,next_due:next,course_finished:Boolean(t.interval_days&&!next)});
 }
 if((path==='/api/summaries/red-yellow'||path==='/api/summaries/red-yellow.pdf')&&method==='GET'){
 const days=SUMMARY_DAYS.includes(Number(url.searchParams.get('days')))?Number(url.searchParams.get('days')):14,since=plusDays(today(),-(days-1));
 const animals=await all(db,"SELECT * FROM animals WHERE care_level IN ('Red','Yellow')"),ids=new Set(animals.map(a=>a.id));
 const tasks=(await all(db,'SELECT * FROM tasks WHERE active=1')).filter(t=>ids.has(t.animal_id)),events=(await all(db,'SELECT * FROM events WHERE occurred_at>=? ORDER BY occurred_at DESC',plusDays(since,-1))).filter(e=>ids.has(e.animal_id));
 const summary=caseSummary({animals,tasks,events,today:today(),days,plusDays});
 if(path.endsWith('.pdf'))return new Response(summaryPdf(summary),{headers:{'content-type':'application/pdf','content-disposition':`attachment; filename="SERC_Red_Yellow_Cases_${summary.today}.pdf"`,'cache-control':'no-store'}});
 return json(summary);
 }
 if(path==='/api/dashboard'&&method==='GET'){
 const animals=await all(db,'SELECT id,name,species,quantity,record_type,verified FROM animals ORDER BY name COLLATE NOCASE');const due=await all(db,'SELECT t.*,a.name animal_name,a.housing FROM tasks t JOIN animals a ON a.id=t.animal_id WHERE t.active=1 AND t.next_due<=? ORDER BY t.next_due,t.title',today());const recent=await all(db,'SELECT e.*,a.name animal_name FROM events e JOIN animals a ON a.id=e.animal_id ORDER BY e.occurred_at DESC LIMIT 9');return json({today:today(),box_turtles:adultBoxTurtles(animals),animals_total:animals.length,verified_total:animals.filter(a=>a.verified).length,unverified_total:animals.filter(a=>!a.verified).length,due_tasks:due,overdue_total:due.filter(t=>t.next_due<today()).length,recent_events:recent});
 }
 match=path.match(/^\/api\/animals\/([^/]+)\/closing-pdf$/);
 if(match&&method==='POST'){
 const a=await exists(db,'animals',match[1]),closing=finishPayload(await body(request));const events=await all(db,'SELECT * FROM events WHERE animal_id=? ORDER BY occurred_at',a.id);const pdf=closingPdf(a,closing,events);return new Response(pdf,{headers:{'content-type':'application/pdf','content-disposition':`attachment; filename="SERC_Careboard_Close_${safeFilename(a.name)}_${closing.disposition_date}.pdf"`,'cache-control':'no-store'}});
 }
 match=path.match(/^\/api\/animals\/([^/]+)\/close$/);
 if(match&&method==='POST'){
 const a=await exists(db,'animals',match[1]);finishPayload(await body(request),true);await db.batch([db.prepare('DELETE FROM events WHERE animal_id=?').bind(a.id),db.prepare('DELETE FROM tasks WHERE animal_id=?').bind(a.id),db.prepare('DELETE FROM animals WHERE id=?').bind(a.id)]);return json({ok:true,removed:a.id});
 }
 if(path==='/api/export/backup.json'&&method==='GET'){
 const a=await all(db,'SELECT * FROM animals'),t=await all(db,'SELECT * FROM tasks'),e=await all(db,'SELECT * FROM events');return json({format:'SERC-Careboard-v0.2',exported_at:now(),animals:a,tasks:t,events:e},200,{'content-disposition':'attachment; filename="SERC_Careboard_Backup.json"'});
 }
 match=path.match(/^\/api\/export\/(animals|tasks|events)\.csv$/);
 if(match&&method==='GET'){const kind=match[1],rows=await all(db,`SELECT * FROM ${kind}`);return new Response('\ufeff'+csv(rows),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':`attachment; filename="SERC_Careboard_${kind}.csv"`,'cache-control':'no-store'}});}
 if(path==='/api/transcripts/preview'&&method==='POST'){
 const p=requireObject(await body(request));exactKeys(p,['text','occurred_on','animal_id']);const reportDay=p.occurred_on?date(p.occurred_on,'occurred_on',{required:true}):today();if(reportDay>today())throw error(422,'Care date cannot be in the future');if(typeof p.text!=='string'||p.text.trim().length<2||p.text.length>80000)throw error(422,'Invalid transcript');const animals=await all(db,'SELECT id,name,verified FROM animals'),tasks=await all(db,'SELECT id,animal_id,title,category,interval_days,next_due,ends_on,active FROM tasks WHERE active=1');let about=null;if(p.animal_id){about=animals.find(a=>a.id===str(p.animal_id,'animal_id',{max:80}));if(!about||about.verified!==1)throw error(422,'Choose a verified animal for these notes');}return json(previewTranscript(p.text,animals,reportDay,tasks,about));
 }
 if(path==='/api/proposals/apply'&&method==='POST'){
 const data=requireObject(await body(request));exactKeys(data,['actions','recorded_by','occurred_on']);const reportDay=data.occurred_on?date(data.occurred_on,'occurred_on',{required:true}):null;if(reportDay&&reportDay>today())throw error(422,'Care date cannot be in the future');if(!Array.isArray(data.actions)||!data.actions.length||data.actions.length>80)throw error(422,'Select 1 to 80 proposals');const who=str(data.recorded_by,'recorded_by',{max:120,def:'Care team'}), statements=[];
 for(const item of data.actions){requireObject(item);const kind=item.kind;if(!['log','create_task'].includes(kind))throw error(422,'Unsupported proposal');const allowed=kind==='log'?['kind','animal_id','category','detail','animal_name','requires_confirmation','reminder']:['kind','animal_id','category','title','next_due','interval_days','ends_on','instructions','animal_name','requires_confirmation','needs_schedule','question'];exactKeys(item,allowed);if('animal_name' in item)str(item.animal_name,'animal_name',{max:120});if('requires_confirmation' in item&&typeof item.requires_confirmation!=='boolean')throw error(422,'Invalid proposal');if('needs_schedule' in item&&typeof item.needs_schedule!=='boolean')throw error(422,'Invalid proposal');for(const key of ['question','reminder'])if(key in item)str(item[key],key,{max:300});const a=await exists(db,'animals',str(item.animal_id,'animal_id',{required:true,max:80}));if(!a.verified)throw error(409,'Unverified animal '+a.name);
 if(kind==='log'){
  const p=eventPayload({animal_id:a.id,category:item.category,detail:item.detail,recorded_by:who,source:'transcript',...(reportDay?{occurred_at:reportDay}:{})});const entry=await careEventStatements(db,p);statements.push(...entry.statements);
 }else{
  if(!item.next_due)throw error(422,`Choose when ${a.name}'s “${typeof item.title==='string'?item.title.slice(0,80):'reminder'}” is next due, or untick it.`);
  const p=taskPayload({animal_id:a.id,title:item.title,category:item.category,next_due:item.next_due,interval_days:item.interval_days||0,ends_on:item.ends_on||'',instructions:item.instructions||'',active:true});const ts=now();statements.push(db.prepare('INSERT INTO tasks(id,animal_id,title,category,interval_days,next_due,instructions,active,created_at,updated_at,ends_on) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(id('TASK'),a.id,p.title,p.category,p.interval_days,p.next_due,p.instructions,p.active,ts,ts,p.ends_on));
 }}await db.batch(statements);return json({applied:data.actions.length,notice:'Selected structured proposals saved; no transcript text stored.'});
 }
 throw error(404,'Unknown endpoint');
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);const host=url.hostname;
  // An access policy for this hostname must be configured in Cloudflare Zero Trust.
  // Answer only on ALLOWED_HOST (private config) or localhost; fail closed if unset.
  // Disallows other deployed hostnames, including workers.dev aliases.
  const allowed=String(env.ALLOWED_HOST||'').toLowerCase();
  if(!(allowed&&host===allowed)&&host!=='localhost'&&host!=='127.0.0.1')return json({detail:'Not found'},404);
  if(['POST','PATCH','PUT','DELETE'].includes(request.method)){
   const origin=request.headers.get('Origin');if(origin&&new URL(origin).host!==url.host)return json({detail:'Cross-origin write denied'},403);
   if(request.headers.get('Sec-Fetch-Site')==='cross-site')return json({detail:'Cross-site request denied'},403);
  }
  try {
   let response;
   if(url.pathname.startsWith('/api/')) response=await handleApi(request,env,url.pathname,url);
   else if(env.ASSETS)response=await env.ASSETS.fetch(request);
   else throw error(503,'Static assets binding missing');
   const headers=new Headers(response.headers);headers.set('Cache-Control',url.pathname.startsWith('/api/')?'no-store':'private, max-age=300');headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','no-referrer');headers.set('X-Frame-Options','DENY');headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
   return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }catch(e){const status=e.status||500;const detail=status===500?'Unexpected server error. Check Worker logs.':e.message;console.error('Careboard request failed',status,e.message);return json({detail},status);}
 }
};

// Export parser functions for independent local unit tests (Worker environment does not require them).
export const _internal={animalPayload,taskPayload,finishPayload,previewTranscript,date,plusDays,filteredTranscript};
