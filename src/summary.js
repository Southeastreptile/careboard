// Red and Yellow case summary, for teaching (an apprentice, a new volunteer).
// Built on request from approved records; nothing is stored. Leaves out finder
// contact details and caregiver names, and never contains locations (those are
// screened before anything reaches the database).
import { textPdf, wrap } from './pdf.js';
import { careDay } from './soak-schedules.js';
export const SUMMARY_DAYS=[7,14,30];
const LEVELS=[['Red','Close monitoring'],['Yellow','Extra checks']];
const MAX_EVENTS=25;
const nice=day=>day?new Date(day.slice(0,10)+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'';
const repeat=n=>!n?'one time':n===1?'daily':n===2?'every other day':`every ${n} days`;
const VET={needed:'Needs vet contact',contacted:'Vet contacted, waiting to hear back'};

export function caseSummary({animals,tasks,events,today,days,plusDays}){
 const since=plusDays(today,-(days-1));
 const cases=LEVELS.map(([level,label])=>({level,label,animals:animals.filter(a=>a.care_level===level).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})).map(a=>{
  const recent=events.map(e=>({...e,day:careDay(e.occurred_at)||e.occurred_at.slice(0,10)})).filter(e=>e.animal_id===a.id&&e.day>=since).sort((x,y)=>y.occurred_at.localeCompare(x.occurred_at));
  return {id:a.id,name:a.name,species:a.species,quantity:a.quantity,intake_date:a.intake_date,housing:a.housing,notes:a.notes,
   vet:a.vet_status?{status:a.vet_status,reason:a.vet_reason,flagged_on:a.vet_flagged_on,contacted_on:a.vet_contacted_on}:null,
   schedules:tasks.filter(t=>t.animal_id===a.id&&t.active===1).sort((x,y)=>x.next_due.localeCompare(y.next_due)).map(t=>({title:t.title,category:t.category,interval_days:t.interval_days,next_due:t.next_due,ends_on:t.ends_on||'',instructions:t.instructions})),
   events:recent.slice(0,MAX_EVENTS).map(e=>({day:e.day,category:e.category,detail:e.detail})),more_events:Math.max(0,recent.length-MAX_EVENTS)};
 })}));
 const count=cases.reduce((n,c)=>n+c.animals.length,0);
 return {today,days,since,count,cases,text:summaryLines({today,days,since,cases,count}).join('\n')};
}

export function summaryLines({today,days,since,cases,count}){
 const out=['SERC Careboard: Red and Yellow cases',`Prepared ${nice(today)}. Care recorded ${nice(since)} to ${nice(today)} (${days} days).`,'For learning. WRMD is the permanent medical record.',''];
 if(!count)out.push('No animals are on Red or Yellow right now.');
 for(const c of cases){
  if(!c.animals.length)continue;
  out.push(`== ${c.level.toUpperCase()}: ${c.label.toUpperCase()} (${c.animals.length}) ==`,'');
  for(const a of c.animals){
   out.push(`${a.name} - ${a.species}${a.quantity>1?` (${a.quantity} animals)`:''}`);
   const facts=[a.intake_date&&`In care since ${nice(a.intake_date)}`,a.housing&&`Enclosure: ${a.housing}`].filter(Boolean);
   if(facts.length)out.push(facts.join('. ')+'.');
   if(a.vet)out.push(`Vet: ${VET[a.vet.status]}${a.vet.reason?` - ${a.vet.reason}`:''}${a.vet.status==='contacted'&&a.vet.contacted_on?` (contacted ${nice(a.vet.contacted_on)})`:''}.`);
   if(a.notes)out.push(`Notes: ${a.notes}`);
   out.push('Current care:');
   if(!a.schedules.length)out.push('  - No active care schedules.');
   for(const t of a.schedules)out.push(`  - ${t.title} (${t.category}), ${repeat(t.interval_days)}, next ${nice(t.next_due)}${t.ends_on?`, last day ${nice(t.ends_on)}`:''}`+(t.instructions?`. ${t.instructions}`:''));
   out.push('What happened, newest first:');
   if(!a.events.length)out.push('  - Nothing recorded in this period.');
   for(const e of a.events)out.push(`  - ${nice(e.day)} - ${e.category}: ${e.detail}`);
   if(a.more_events)out.push(`  - ...and ${a.more_events} earlier entries.`);
   out.push('');
  }
 }
 out.push('Questions to bring to your mentor:','  - Why is each animal on Red or Yellow, and what would move it down a level?','  - Which observations above changed from one day to the next?','');
 out.push('Not for sharing outside SERC. No collection or release locations are included.');
 return out;
}

export function summaryPdf(summary){
 const lines=[];for(const line of summary.text.split('\n'))lines.push(...(line?wrap(line):['']));
 return textPdf(lines,'SERC Careboard - Red and Yellow cases');
}
