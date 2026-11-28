// A care report is not a completion unless it explicitly describes a completed soak.
export function completedSoak(event){
 if(event.category!=='Soak')return false;
 const text=event.detail.toLowerCase().replaceAll('’',"'");
 if(/\b(?:unsure|uncertain|maybe|might|tomorrow|planned|planning|supposed|will|needs?|should)\b/.test(text))return false;
 // An unrelated negative observation ("soaked, but did not eat") must not undo
 // an explicitly completed soak. Negation of the soak itself always wins.
 if(/\b(?:not|never|no|didn't|wasn't|weren't|isn't|couldn't|haven't|hasn't|refused|missed|skip(?:ped)?)\b(?:\s+\w+){0,3}\s+(?:soak(?:ed|ing)?|completed)\b|\bsoak(?:ing)?\s+(?:(?:was|is)\s+)?(?:not|never|refused|missed|skipped)\b/.test(text))return false;
 if(/(?:^|[.!?]\s*)no\s*[,!?.]|\b(?:was|were|did|is|are)\s+not[.!?\s]*$/.test(text))return false;
 return /\bsoaked\b|\b(?:soak|soaking)\s+(?:completed|complete|done|finished)\b|\bcompleted\s+(?:the\s+)?soak\b/.test(text);
}
export function careDay(value){
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const parsed=new Date(value);if(!Number.isFinite(parsed.getTime()))return null;
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(parsed).map(p=>[p.type,p.value]));
 return `${parts.year}-${parts.month}-${parts.day}`;
}
export async function matchingSoakSchedule(db,event,today){
 if(!completedSoak(event))return null;
 const day=careDay(event.occurred_at);if(!day||day>today)return null;
 const {results:tasks}=await db.prepare("SELECT * FROM tasks WHERE animal_id=? AND category='Soak' AND active=1 AND interval_days>0").bind(event.animal_id).all();
 return tasks.length===1?{task:tasks[0],day}:null;
}
export function advanceSoakStatement(db,match,timestamp,plusDays){
 const due=plusDays(match.day,match.task.interval_days);
 // Backdated reports and duplicate submissions never move a reminder backwards
 // or repeatedly add an interval to a previously advanced due date.
 return db.prepare('UPDATE tasks SET next_due=CASE WHEN next_due<? THEN ? ELSE next_due END,updated_at=? WHERE id=? AND active=1').bind(due,due,timestamp,match.task.id);
}
