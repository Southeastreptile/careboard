// Treatment reminders: recognise reported treatments, work out when the next one
// is due, and keep an existing reminder moving. Nothing here creates a schedule on
// its own; new reminders are proposals the caregiver confirms (or completes) first.
import { careDay } from './soak-schedules.js';

const NUMBERS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,twenty:20,thirty:30};
const NUM='(\\d{1,3}|'+Object.keys(NUMBERS).join('|')+')';
const toNumber=x=>/^\d+$/.test(x)?Number(x):NUMBERS[x];
const DRUGS=[['Baytril',/\b(?:baytril|enrofloxacin|enro)\b/],['Ceftazidime',/\b(?:ceftazidime|fortaz|tazicef)\b/],['Ciprofloxacin',/\b(?:ciprofloxacin|cipro)\b/],['Meloxicam',/\b(?:meloxicam|metacam)\b/],['Metronidazole',/\b(?:metronidazole|flagyl)\b/],['Fenbendazole',/\b(?:fenbendazole|panacur)\b/],['SSD cream',/\b(?:silver sulfadiazine|silvadene|ssd)\b/],['Eye drops',/\beye ?drops?\b/],['Vitamin A',/\bvitamin a\b/],['Calcium',/\bcalcium\b/],['Fluids',/\b(?:fluids|lrs|sub-?q)\b/]];
export const MEDICATION=/\b(?:medication|meds?|medicine|antibiotics?|anti-?fungal|antiparasitic|dewormer|dewormed|injections?|injected|dosed?|dosing|ointment|nebuliz(?:e|ed|er|ation)|treatment|treated|ciprofloxacin|cipro|baytril|enrofloxacin|enro|ceftazidime|fortaz|tazicef|meloxicam|metacam|metronidazole|flagyl|fenbendazole|panacur|silver sulfadiazine|silvadene|ssd|eye ?drops?|vitamin a|calcium|fluids|lrs|sub-?q)\b|\b\d+(?:\.\d+)?\s?(?:mg|mcg|ml|cc|iu)\b/;
export const WOUND=/\b(?:bandage|dressing|wound (?:care|flush|cleaning)|flushed (?:the )?wound|cleaned (?:the )?wound|debrid(?:e|ed|ement))\b/;
const ENDED=/\b(?:last|final) (?:dose|treatment|day)\b|\b(?:course|treatment|antibiotics?|meds?|medication)\s+(?:is |are |was )?(?:done|finished|complete|completed|over|ended)\b|\b(?:finished|completed|stopped|discontinued) (?:the |her |his |their )?(?:course|antibiotics?|meds?|medication|treatment)\b/;
const NOT_DONE=/\b(?:unsure|uncertain|maybe|might|tomorrow|planned|planning|supposed|will|needs?|should|going to|plan to)\b|\b(?:not|never|no|didn't|wasn't|weren't|couldn't|haven't|hasn't|refused|missed|skip(?:ped)?|forgot)\b(?:\s+[\w']+){0,3}\s+(?:give|given|gave|get|got|take|took|taken|dose|dosed|treat(?:ed)?|medicat(?:e|ed)|change|changed|clean(?:ed)?|done|completed|injection|meds?|medication|antibiotics?)\b/;

export function treatmentTitle(lower,category){
 if(category==='Wound care')return /\bbandage|dressing\b/.test(lower)?'Bandage change':'Wound care';
 const drug=DRUGS.find(([,re])=>re.test(lower));
 return drug?drug[0]:/\bantibiotic/.test(lower)?'Antibiotic':/\binjection|injected\b/.test(lower)?'Injection':'Medication';
}
// Returns what the sentence says about frequency, course length and the next date.
// Any field may be null; a null next_due means the caregiver must be asked.
export function treatmentSchedule(lower,reportDay,plusDays){
 let interval=null,label='';
 const every=lower.match(new RegExp('\\bevery '+NUM+' days?\\b'));
 const hours=lower.match(/\b(?:every|q) ?(\d{1,3}) ?(?:hours?|hrs?|h)\b/);
 if(/\b(?:three times (?:a|per) day|tid|t\.i\.d\.?)\b/.test(lower)){interval=1;label='three times daily';}
 else if(/\b(?:twice (?:a|per) day|twice daily|bid|b\.i\.d\.?|morning and (?:night|evening))\b/.test(lower)){interval=1;label='twice daily';}
 else if(/\b(?:every other day|eod|alternate days)\b/.test(lower))interval=2;
 else if(/\bevery third day\b/.test(lower))interval=3;
 else if(every)interval=toNumber(every[1]);
 else if(hours){const h=Number(hours[1]);if(h>0&&h<24){interval=1;label=h===12?'twice daily':h===8?'three times daily':'every '+h+' hours';}else if(h%24===0)interval=h/24;}
 else if(/\b(?:daily|every day|once a day|once daily|each day|sid|s\.i\.d\.?)\b/.test(lower))interval=1;
 else if(/\b(?:weekly|once a week|every week)\b/.test(lower))interval=7;
 if(interval!==null&&(interval<1||interval>365))interval=null;
 let ends_on='';
 const course=lower.match(new RegExp('\\bfor (?:another |an additional )?'+NUM+' (more )?days?\\b'))||lower.match(new RegExp('\\b'+NUM+'[- ]day (?:course|treatment)\\b'))||lower.match(new RegExp('(?:^|\\s)x ?'+NUM+' ?(?:d|days?)\\b'));
 const left=lower.match(new RegExp('\\b'+NUM+' (?:more )?days? (?:left|remaining|to go)\\b'));
 if(course){const n=toNumber(course[1]);if(n){ends_on=plusDays(reportDay,/more|another|additional/.test(course[0])?n:n-1);}}
 else if(left){const n=toNumber(left[1]);if(n)ends_on=plusDays(reportDay,n);}
 let next_due=null;
 const inDays=lower.match(new RegExp('\\bin '+NUM+' days?\\b'));
 if(/\btomorrow\b/.test(lower))next_due=plusDays(reportDay,1);
 else if(inDays&&toNumber(inDays[1]))next_due=plusDays(reportDay,toNumber(inDays[1]));
 else for(const [i,day] of ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].entries()){if(new RegExp('\\b'+day+'\\b').test(lower)){const curr=new Date(reportDay+'T12:00:00Z').getUTCDay();next_due=plusDays(reportDay,(i-curr+7)%7||7);break;}}
 if(!next_due&&interval)next_due=plusDays(reportDay,interval);
 return {interval_days:interval,frequency:label,ends_on,next_due,ended:ENDED.test(lower)};
}
// "Gave Wilma her Baytril, next dose tomorrow": the plan after "next"/"again"
// describes the following dose, so only the part before it decides completion.
export const PAST_TREATMENT=/\b(?:gave|given|got|had|dosed|administered|treated|injected|applied|changed|cleaned|flushed|medicated|did|done|took|received)\b/;
export function reportedPart(lower){return lower.replaceAll('’',"'").split(/\b(?:next|again|then)\b|\band (?:she|he|they|it) (?:needs?|will|should)\b/)[0];}
export function completedTreatment(event){
 if(!['Medication administered','Medication','Wound care'].includes(event.category))return false;
 return !NOT_DONE.test(reportedPart(event.detail.toLowerCase()));
}
export function treatmentNotGiven(lower){return NOT_DONE.test(reportedPart(lower));}
const taskCategory=category=>category==='Wound care'?'Wound care':'Medication';
export async function matchingTreatmentSchedule(db,event,today){
 if(!completedTreatment(event))return null;
 const day=careDay(event.occurred_at);if(!day||day>today)return null;
 const {results:tasks}=await db.prepare('SELECT * FROM tasks WHERE animal_id=? AND category=? AND active=1 AND interval_days>0').bind(event.animal_id,taskCategory(event.category)).all();
 return tasks.length===1?{task:tasks[0],day}:null;
}
// Same safety as soaks: never move a reminder backwards or add an interval twice.
// A reminder whose next date falls after the course's last day is switched off.
export function advanceTreatmentStatement(db,match,timestamp,plusDays){
 const due=plusDays(match.day,match.task.interval_days);
 return db.prepare("UPDATE tasks SET next_due=CASE WHEN next_due<? THEN ? ELSE next_due END,active=CASE WHEN ends_on<>'' AND ?>ends_on THEN 0 ELSE active END,updated_at=? WHERE id=? AND active=1").bind(due,due,due,timestamp,match.task.id);
}
