import { parseImportCSV, CLASSIFICATIONS, CARE_LEVELS, CARE_LEVEL_LABELS, RECORD_TYPES, MAX_CSV_LENGTH } from './import-data.js';

export function createImporter({api,html,redraw,onImported,toast}) {
 const state={source:'',notice:'',rows:[],preview:null,busy:false,approved:false,ignored:0};
 const options=(values,current)=>values.map(v=>`<option value="${html(v)}" ${v===current?'selected':''}>${html(CARE_LEVEL_LABELS[v]?v+' · '+CARE_LEVEL_LABELS[v]:v)}</option>`).join('');
 const disabled=()=>state.busy?'disabled':'';
 function draftRow(row,i){
  const a=row.animal,lock=state.busy?'disabled':'';
  const field=(key,label,type='text')=>`<input class="field import-field" type="${type}" data-import-index="${i}" data-import-field="${key}" value="${html(a[key]??'')}" aria-label="${html(label+' for source row '+row.source_row)}" ${key==='quantity'?'min="1" max="10000" step="1"':''} ${lock}>`;
  const select=(key,label,values)=>`<select class="field import-field" data-import-index="${i}" data-import-field="${key}" aria-label="${html(label+' for source row '+row.source_row)}" ${lock}>${options(values,a[key])}</select>`;
  return `<tr><td><input type="checkbox" data-import-index="${i}" data-import-field="selected" aria-label="Currently in care: source row ${row.source_row}" ${row.selected?'checked':''} ${lock}></td><td>${row.source_row}</td><td>${field('name','Name')}${row.review_note?`<small class="import-review">${html(row.review_note)}</small>`:''}</td><td>${field('species','Species')}</td><td>${field('quantity','Current count','number')}</td><td>${select('classification','Classification',CLASSIFICATIONS)}</td><td>${select('care_level','Care level',CARE_LEVELS)}</td><td>${select('record_type','Record type',RECORD_TYPES)}</td><td>${field('housing','Current enclosure')}</td><td>${field('wrmd_case','WRMD case')}</td><td>${field('intake_date','Intake date','date')}</td></tr>`;
 }
 function previewRow(row){
  const a=row.animal,eligible=!row.errors.length&&!row.duplicates.length;
  const issues=[...row.errors,...row.duplicates.map(d=>`Duplicate: ${d.reason} ${d.existing_id?'with current record '+d.existing_id:'with source row '+d.source_row}.`)];
  return `<tr><td><input type="checkbox" data-import-approve-row="${html(row.row_id)}" aria-label="Approve source row ${row.source_row}" ${eligible&&row.selected?'checked':''} ${!eligible||state.busy?'disabled':''}></td><td>${row.source_row}</td><td><b>${html(a?.name||'Row needs correction')}</b><span class="animal-sub">${html(a?.species||'')}</span>${issues.map(x=>`<p class="import-review">${html(x)}</p>`).join('')}</td><td>${html(a?.quantity??'—')}<span class="animal-sub">${html(a?.record_type||'')}</span></td><td>${html(a?.classification||'—')}<span class="animal-sub">${html(a?.care_level||'Unassigned')} · ${html(CARE_LEVEL_LABELS[a?.care_level||'Unassigned'])}</span></td><td>${html(a?.housing||'Unassigned')}</td><td>${html(a?.wrmd_case||'—')}<span class="animal-sub">${html(a?.intake_date||'No intake date')}</span></td></tr>`;
 }
 function view(){
  const selected=state.rows.filter(r=>r.selected).length,p=state.preview;
  return `<div class="page-head"><div><div class="kicker">ROSTER SETUP</div><h1 class="page-title">Bulk import animals</h1><p class="subtitle">Select animals currently in care, review their details, then approve the preview.</p></div></div>
  <div class="helper"><strong>Current care only.</strong> Historical treatment instructions and schedules are excluded. No care tasks will be created. Collection and release locations must stay in WRMD. CSV columns outside the roster template are discarded in your browser before preview.</div>
  <section class="input-pane"><h2>1 · Choose a starting list</h2><p>The September roster is a historical checklist. Use your current walkthrough to confirm who is still in care.</p>
  <div class="stack"><button class="btn primary" data-action="import-current" ${disabled()}>Load October 26 walkthrough</button><button class="btn" data-action="import-september" ${disabled()}>Load September roster</button><label class="form-label" for="animal-csv">Or choose CSV</label><input id="animal-csv" type="file" accept=".csv,text/csv" ${disabled()}><a class="btn" href="/static/animal-import-template.csv" download>Download CSV template</a></div>
  <p class="field-help">CSV: name and species required. Optional: quantity, classification, record_type, wrmd_case, intake_date (YYYY-MM-DD), housing (current enclosure only), care_level (Green, Yellow, Red, or Unassigned). Up to 200 rows / 80,000 characters. UTF-8, comma-separated, with quoted fields supported.</p></section>
  ${state.busy?'<p class="helper" role="status">Working…</p>':''}
  ${state.rows.length?`<div class="divider"></div><h2>2 · Confirm current animals and details</h2><p class="small-note">${html(state.source)} · ${state.rows.length} source rows · ${selected} confirmed current.${state.ignored?' '+state.ignored+' unsupported columns discarded.':''} Review classifications and group counts; defaults need confirmation.</p>${state.notice?`<p class="helper">${html(state.notice)}</p>`:''}
  ${p?'<p class="helper">Details are locked to the preview below. Use Edit selection to make changes and run duplicate checks again.</p>':`<div class="stack import-controls"><button class="btn" data-action="import-select-all" ${disabled()}>Mark all listed as current</button><button class="btn" data-action="import-clear-selection" ${disabled()}>Clear current selection</button><button class="btn primary" data-action="import-preview" ${!selected||state.busy?'disabled':''}>Preview ${selected} current records →</button></div>`}
  ${!p?`<div class="table-wrap panel import-drafts"><table class="table"><thead><tr><th>IN CARE NOW</th><th>ROW</th><th>NAME</th><th>SPECIES</th><th>COUNT</th><th>CLASSIFICATION</th><th>CARE LEVEL</th><th>RECORD TYPE</th><th>CURRENT ENCLOSURE</th><th>WRMD CASE</th><th>INTAKE DATE</th></tr></thead><tbody>${state.rows.map(draftRow).join('')}</tbody></table></div>`:''}`:''}
  ${p?`<div class="divider"></div><h2>3 · Review and approve</h2><p class="helper">${html(p.notice)} ${p.eligible_count} of ${p.rows.length} records can be imported. Duplicate and invalid rows are blocked. Approval expires at ${html(new Date(p.expires_at).toLocaleTimeString())}.</p>
  <div class="table-wrap panel"><table class="table"><thead><tr><th>IMPORT</th><th>ROW</th><th>ANIMAL / CHECKS</th><th>COUNT / TYPE</th><th>CLASSIFICATION</th><th>CURRENT ENCLOSURE</th><th>WRMD / INTAKE</th></tr></thead><tbody>${p.rows.map(previewRow).join('')}</tbody></table></div>
  <label class="checkbox-line"><input id="import-current-approval" type="checkbox" ${state.approved?'checked':''} ${disabled()}> I confirm the selected animals are currently in care and approve their names, species, counts, classifications, care levels, and current enclosure details.</label>
  <div class="stack"><button class="btn" data-action="import-edit" ${disabled()}>Edit selection</button><button class="btn primary" data-action="import-apply" ${!state.approved||!p.rows.some(r=>r.selected)||state.busy?'disabled':''}>Approve and import ${p.rows.filter(r=>r.selected).length} records</button></div>`:''}`;
 }
 async function busy(work){if(state.busy)return;state.busy=true;redraw();try{await work();}finally{state.busy=false;redraw();}}
 function load(rows,source,ignored=0,notice=''){state.rows=rows.map(row=>({...row,selected:false,animal:{quantity:row.animal.record_type&&row.animal.record_type!=='Individual'?'':1,classification:'Rehabilitation',care_level:'Unassigned',record_type:Number(row.animal.quantity)>1?'Group':'Individual',...row.animal}}));state.source=source;state.notice=notice;state.ignored=ignored;state.preview=null;state.approved=false;}
 async function action(name){
  if(!name.startsWith('import-'))return false;
  if(state.busy)return true;
  if(name==='import-edit'){state.preview=null;state.approved=false;redraw();return true;}
  if(name==='import-select-all'){state.rows.forEach(r=>r.selected=true);redraw();return true;}
  if(name==='import-clear-selection'){state.rows.forEach(r=>r.selected=false);redraw();return true;}
  await busy(async()=>{
   if(name==='import-current'){const result=await api('/imports/current');load(result.rows,result.source,0,result.notice);toast('Walkthrough loaded. Review flagged identities and current care.');}
   if(name==='import-september'){const result=await api('/imports/september');load(result.rows,result.source,0,result.notice);toast('September checklist loaded. Confirm only animals currently in care.');}
   if(name==='import-preview'){
    state.preview=null;state.approved=false;
    const rows=state.rows.filter(r=>r.selected).map(({animal,source_row})=>({animal,source_row}));
    const p=await api('/imports/preview',{method:'POST',body:JSON.stringify({rows})});
    p.rows.forEach(r=>r.selected=!r.errors.length&&!r.duplicates.length);state.preview=p;
   }
   if(name==='import-apply'){
    const p=state.preview;
    if(!p||!state.approved)throw Error('Review the preview and confirm current care first.');
    const row_ids=p.rows.filter(r=>r.selected).map(r=>r.row_id);
    try{
     const result=await api('/imports/apply',{method:'POST',body:JSON.stringify({token:p.token,row_ids,confirm_current:true,approve:true})});
     state.rows=[];state.preview=null;state.approved=false;toast(`${result.imported} current records imported. No schedules created.`);await onImported();
    }catch(e){state.preview=null;state.approved=false;throw e;}
   }
  });
  return true;
 }
 async function change(target){
  if(target.id==='animal-csv'){
   const file=target.files[0];if(!file)return true;
   await busy(async()=>{
    // Invalidate any old preview before parsing a replacement file.
    state.preview=null;state.approved=false;
    if(file.size>MAX_CSV_LENGTH*4)throw Error('CSV file is too large. Maximum 80,000 characters.');
    const parsed=parseImportCSV(await file.text());load(parsed.rows,'CSV checklist',parsed.ignored_columns);
    toast('CSV loaded locally. Confirm current animals before preview.');
   });return true;
  }
  if(state.busy)return false;
  if(target.dataset.importField){
   const row=state.rows[Number(target.dataset.importIndex)],field=target.dataset.importField;
   if(!row)return true;
   if(field==='selected')row.selected=target.checked;else row.animal[field]=target.value;
   state.preview=null;state.approved=false;
   // Retain focus while typing; checkbox changes update selection totals.
   if(field==='selected')redraw();return true;
  }
  if(target.dataset.importApproveRow){
   const row=state.preview?.rows.find(r=>r.row_id===target.dataset.importApproveRow);
   if(row&&!row.errors.length&&!row.duplicates.length)row.selected=target.checked;
   state.approved=false;redraw();return true;
  }
  if(target.id==='import-current-approval'){state.approved=target.checked;redraw();return true;}
  return false;
 }
 return {view,action,change};
}
