export function createInsights({api,html,redraw,openAnimal,openEvent,openTasks,toast}){
 const state={data:null,loading:false,generating:false,error:'',loaded_at:0};
 const date=v=>v?new Date(v).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'No recent saved update';
 const badge=level=>`<span class="pill care-level care-${['Red','Yellow','Green'].includes(level)?level.toLowerCase():'unassigned'}">${html(level||'Unassigned')}</span>`;
 function cards(data){return data.ai.cards.map(card=>`<article class="insight-card"><div class="stack">${badge(card.care_level)}<button class="table-link" data-action="insight-animal" data-id="${html(card.animal_id)}">${html(card.animal_name)}</button><span class="pill gray">AI interpretation</span></div><h3>${html(card.title)}</h3><p>${html(card.summary)}</p><div class="insight-question"><b>For your next update</b><p>${html(card.question)}</p></div><details><summary>Read ${card.evidence.length} supporting report${card.evidence.length===1?'':'s'}</summary>${card.evidence.map(e=>`<blockquote><small>${html(date(e.occurred_at))} · ${html(e.category)}</small><p>${html(e.detail)}</p></blockquote>`).join('')}</details></article>`).join('');}
 function view(){
  const d=state.data,disabled=state.loading||state.generating;
  return `<div class="page-head"><div><div class="kicker">CARE TEAM SUPPORT</div><h1 class="page-title">Care insights</h1><p class="subtitle">A short briefing from your saved reports, current monitoring levels, and approved schedules.</p></div><div class="head-actions"><button class="btn" data-action="insights-refresh" ${disabled?'disabled':''}>Refresh saved-record briefing</button><button class="btn primary" data-action="insights-generate" ${disabled||!d||!d.coverage.reports_considered?'disabled':''}>${state.generating?'Reviewing reports…':'Generate AI review'}</button></div></div>
  ${state.error?`<div class="warning" role="alert"><p>${html(state.error)}</p></div>`:''}
  ${state.loading&&!d?'<div class="helper" role="status">Reading saved care records…</div>':''}
  ${state.generating?'<div class="helper" role="status">Reviewing approved reports. This may take up to 45 seconds. Care records remain unchanged.</div>':''}
  ${!d?'':`<div class="small-note">Saved-record briefing as of ${html(date(d.as_of))} · Reports from the last ${d.coverage.days} days</div>
  <div class="stats insight-stats"><div class="stat"><span class="st-label">CLOSE MONITORING</span><div class="st-num">${d.summary.red}</div><div class="st-note">Current Red care level</div></div><div class="stat"><span class="st-label">EXTRA CHECKS</span><div class="st-num">${d.summary.yellow}</div><div class="st-note">Current Yellow care level</div></div><div class="stat"><span class="st-label">SAVED UPDATES</span><div class="st-num">${d.summary.reports_in_window}</div><div class="st-note">During the reporting window</div></div><div class="stat"><span class="st-label">APPROVED TASKS OVERDUE</span><div class="st-num">${d.summary.overdue_tasks}</div><div class="st-note">${d.summary.due_today} also due today</div></div></div>
  <div class="columns"><section class="input-pane"><h2>Updates to bring into view</h2><p>${d.summary.reporting_gaps} Red/Yellow animals have no saved update in the past 24 hours. This is a reporting gap, not a conclusion that care was missed.</p>
  ${d.reporting_gaps.slice(0,8).map(a=>`<div class="care-row"><div class="care-main"><button class="table-link" data-action="insight-animal" data-id="${html(a.animal_id)}">${html(a.name)}</button> ${badge(a.care_level)}<small>${html(a.last_report_at?'Last saved update: '+date(a.last_report_at):'No saved update in this 7-day window')}</small></div><button class="btn small" data-action="insight-record" data-id="${html(a.animal_id)}">Record update</button></div>`).join('')||'<p class="small-note">All Red/Yellow animals have a saved update in the past 24 hours.</p>'}
  ${d.reporting_gaps.length>8?`<p class="field-help">Showing 8 of ${d.reporting_gaps.length}; review the Red and Yellow filters under Animals.</p>`:''}
  ${d.summary.unassigned?`<p class="helper">${d.summary.unassigned} animals need their monitoring level reviewed under Animals.</p>`:''}</section>
  <section class="input-pane"><h2>Existing approved tasks</h2><p>Only schedules your team has already activated appear here.</p>${d.approved_tasks.slice(0,8).map(t=>`<div class="care-row"><div class="care-main"><strong>${html(t.title)}</strong><small>${html(t.animal_name)} · Due ${html(t.next_due)}</small></div></div>`).join('')||'<p class="small-note">No active approved tasks are due.</p>'}<button class="btn insight-link" data-action="insight-tasks">Review care schedules</button></section></div>
  <section class="input-pane insight-ai"><h2>Patterns in your reports</h2><p>AI can connect reported changes and suggest what to clarify on your next walkthrough. It does not diagnose, prescribe, or change care plans.</p>
  ${d.ai.status==='ready'?`<p class="small-note">AI review generated ${html(date(d.ai.generated_at))}${d.ai.cached?' · Reusing the current review':''}</p><div class="insight-grid">${cards(d)||'<p>No additional patterns were identified in the reports considered. This is not an all-clear; use the saved-record briefing above.</p>'}</div>`:
    d.ai.status==='insufficient_reports'?'<div class="helper">Your roster and care levels are available, but there are no eligible saved reports yet. Record care or approve a walkthrough first. Importing the roster alone does not supply observations for AI analysis.</div>':
    d.ai.status==='not_configured'?'<div class="helper">The saved-record briefing is ready. AI report review will be available when the AI connection is enabled.</div>':'<div class="helper">Choose Generate AI review to compare approved reports. Animal records use anonymous IDs. Contact fields, housing, WRMD numbers, and historical care notes are excluded; report text is screened.</div>'}
  <p class="field-help">AI considers ${d.coverage.reports_considered} reports, up to 3 per animal, within the last ${d.coverage.days} days.${d.coverage.omitted_reports?' '+d.coverage.omitted_reports+' reports were outside the bounded AI review.':''}${d.coverage.excluded_for_privacy?' '+d.coverage.excluded_for_privacy+' reports were excluded by privacy screening.':''} Reviews are reused for 10 minutes if records are unchanged; new requests are limited to one every 5 minutes.</p>
  <p class="helper">${html(d.notice)}</p></section>`}`;
 }
 async function load(){if(state.loading||state.generating)return;state.loading=true;state.error='';redraw();try{state.data=await api('/insights');state.loaded_at=Date.now();}catch(e){state.error=e.message;}finally{state.loading=false;redraw();}}
 function invalidate(){state.data=null;state.loaded_at=0;}
 function enter(){if(!state.data||Date.now()-state.loaded_at>60000)void load();}
 async function action(name,element){
  if(name==='insights-refresh'){await load();return true;}
  if(name==='insights-generate'){
   if(state.generating||state.loading)return true;
   state.generating=true;state.error='';redraw();
   try{state.data=await api('/insights/generate',{method:'POST',body:'{}'});state.loaded_at=Date.now();toast('AI review ready. Check the supporting reports.');}catch(e){state.error=e.message;}finally{state.generating=false;redraw();}return true;
  }
  if(name==='insight-animal'){openAnimal(element.dataset.id);return true;}
  if(name==='insight-record'){openEvent(element.dataset.id);return true;}
  if(name==='insight-tasks'){openTasks();return true;}
  return false;
 }
 return {view,load,enter,action,invalidate};
}
