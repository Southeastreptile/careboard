/* Where a care transcript comes from: in-app recording, Granola, ChatGPT or pasted text.
   Transcripts only fill the review box; nothing is saved until proposals are approved. */
export const CHATGPT_PROMPT='Give me a word-for-word transcript of everything I said in this conversation about the animals. Plain text, one statement per line. Keep every animal name, food, amount, medication, dose, and date exactly as I said them. Do not summarize, combine, or leave anything out. Do not include any places where animals were found or released.';
export function createSources({api,html,toast,recorderView,onText,redraw}){
 const remembered=key=>{try{return localStorage.getItem(key)||'';}catch{return '';}};
 const remember=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};
 let source=remembered('serc_careboard_source')||'record',integrations=null,loading=false,engine=remembered('serc_careboard_engine'),notes=null,notesDays=14,busy=false,error='';
 async function load(){if(integrations||loading)return;loading=true;try{integrations=await api('/integrations');}catch(e){error=e.message;}loading=false;redraw();}
 function engines(){return integrations?.recording?.engines||[];}
 function current(){const list=engines();return list.find(e=>e.id===engine)||list.find(e=>e.id===integrations?.recording?.default)||null;}
 function limits(){const e=current();return e?{max_bytes:e.max_bytes,max_seconds:e.max_seconds,label:e.label}:{max_bytes:6*1024*1024,max_seconds:600,label:''};}
 function transcribePath(){const e=current();return '/recordings/transcribe'+(e?'?engine='+encodeURIComponent(e.id):'');}
 const tabs=[['record','● Record here'],['photo','Photo of notes'],['granola','Granola'],['chatgpt','ChatGPT'],['paste','Paste or file']];
 let photoStatus='',photoBusy=false;
 function recordView(){
  const list=engines();
  const picker=list.length>1?`<label class="form-label" for="engine-select">TRANSCRIPTION SERVICE</label><select class="field" id="engine-select" style="max-width:320px;margin-bottom:12px">${list.map(e=>`<option value="${html(e.id)}" ${current()?.id===e.id?'selected':''}>${html(e.label)}${e.id==='elevenlabs'?' (recommended)':''}</option>`).join('')}</select>`:'';
  return picker+`<div id="recording-panel">${recorderView()}</div>`;
 }
 function granolaView(){
  if(!integrations)return `<p class="small-note">${loading?'Checking connections…':html(error||'')}</p>`;
  if(!integrations.granola)return `<div class="helper"><strong>Granola isn't connected yet.</strong> An administrator adds a Granola API key to Careboard once (see the README: “Connect Granola”). Granola API keys need a Granola Business or Enterprise plan. Until then, use <b>Paste or file</b> with text copied from Granola.</div>`;
  const list=notes===null?'':notes.length?notes.map(n=>`<div class="proposal"><span style="flex:1"><b>${html(n.title)}</b><p>${html(n.created_at?new Date(n.created_at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'')}</p></span><button class="btn small" data-action="granola-use" data-id="${html(n.id)}" ${busy?'disabled':''}>Use transcript</button></div>`).join(''):`<p class="small-note">No finished Granola notes in the last ${notesDays} days. Granola shares a note only after its AI summary is ready.</p>`;
  return `<p class="small-note" style="margin-bottom:10px">Careboard reads your recent Granola notes directly. Pick the walkthrough to bring its transcript into the review box.</p><div class="stack"><button class="btn primary" data-action="granola-load" ${busy?'disabled':''}>${notes===null?'Show recent Granola notes':'Refresh list'}</button>${notes!==null&&notesDays<60?`<button class="btn" data-action="granola-older" ${busy?'disabled':''}>Show older (60 days)</button>`:''}</div><div style="margin-top:10px">${busy?'<p class="small-note" role="status">Loading from Granola…</p>':''}${list}</div>`;
 }
 function chatgptView(){
  return `<ol class="small-note" style="padding-left:18px;margin:0 0 12px"><li>Record your walkthrough in ChatGPT (voice or dictation).</li><li>When you finish, send ChatGPT the prompt below.</li><li>Copy ChatGPT's answer and paste it into the transcript box below.</li></ol><div class="helper" style="margin:0 0 10px" id="chatgpt-prompt">${html(CHATGPT_PROMPT)}</div><button class="btn" data-action="copy-chatgpt-prompt">Copy prompt</button><p class="field-help">ChatGPT can't send transcripts to Careboard on its own, so this step is a copy and paste.</p>`;
 }
 function photoView(){
  if(integrations&&!integrations.photos)return '<div class="helper">Reading photos is unavailable right now. Type or paste the notes instead.</div>';
  return `<p class="small-note" style="margin-bottom:10px">Photograph handwritten notes, a treatment sheet or a vet visit summary. Careboard reads the text into the review box below; the photo itself is not saved. For notes about one patient, pick the animal under <b>Who these notes are about</b>.</p><label class="btn primary ${photoBusy?'disabled':''}" for="photo-input" tabindex="0">📷 Take or choose photos</label><input type="file" id="photo-input" accept="image/*" multiple style="display:none" ${photoBusy?'disabled':''}><p class="recording-status" role="status" style="margin-top:10px">${html(photoStatus)}</p><p class="field-help">Check names, doses and dates against the paper before approving. Don't photograph pages that show where an animal was found or released.</p>`;
 }
 // Shrinking in the browser keeps uploads small and drops photo metadata such as GPS location.
 async function shrink(file){
  let bitmap;try{bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{throw Error(`${file.name||'That photo'} can't be opened in this browser. Try a JPEG or PNG.`);}
  const scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('The photo could not be prepared.')),'image/jpeg',0.85));
 }
 async function readPhotos(files){
  if(!files.length||photoBusy)return;photoBusy=true;let read=0,excluded=0,failed=0,lastError='';
  try{for(const [i,file] of files.entries()){
   photoStatus=`Reading photo ${i+1} of ${files.length}…`;redraw();
   try{const r=await api('/photos/read',{method:'POST',body:await shrink(file),headers:{'Content-Type':'image/jpeg'}});
    if(r.text?.trim()){onText(r.text,{source:'Photo'});read++;}excluded+=r.excluded_statements||0;
   }catch(e){failed++;lastError=e.message;toast(e.message,true);}
  }}finally{photoBusy=false;}
  const total=`${files.length} photo${files.length===1?'':'s'}`;
  photoStatus=read?`Read ${read} of ${total} into the transcript box. Check it against the paper, then review.`:failed===files.length?lastError:'No readable text was found. Try a sharper, closer photo, or type the notes.';
  if(read&&failed)photoStatus+=` ${failed} could not be read: ${lastError}`;
  if(excluded)photoStatus+=' A location statement was left out.';
  redraw();
 }
 function view(){
  load();
  const body=source==='photo'?photoView():source==='granola'?granolaView():source==='chatgpt'?chatgptView():source==='paste'?'<p class="small-note">Paste text into the transcript box below, or use <b>Import .txt</b>. Works with text from PLAUD, Granola, ChatGPT, or notes.</p>':recordView();
  return `<div class="source-tabs" role="tablist" aria-label="Transcript source">${tabs.map(([id,label])=>`<button class="source-tab ${source===id?'selected':''}" role="tab" aria-selected="${source===id}" data-action="source-${id}">${label}</button>`).join('')}</div><div class="source-body">${body}</div>`;
 }
 async function loadNotes(days){busy=true;notesDays=days;redraw();try{notes=(await api('/granola/notes?days='+days)).notes;}catch(e){toast(e.message,true);}busy=false;redraw();}
 async function action(name,element){
  if(name.startsWith('source-')){const id=name.slice(7);if(!tabs.some(t=>t[0]===id))return false;source=id;remember('serc_careboard_source',id);redraw();return true;}
  if(name==='granola-load'){await loadNotes(14);return true;}
  if(name==='granola-older'){await loadNotes(60);return true;}
  if(name==='granola-use'){
   busy=true;redraw();
   try{const r=await api('/granola/notes/'+encodeURIComponent(element.dataset.id)+'/transcript');
    if(!r.text?.trim())toast('That Granola note has no transcript text.',true);
    else{onText(r.text,{care_day:r.care_day,source:'Granola'});toast(`Loaded “${r.title}” from Granola. Check the care date, then review.`);}
    if(r.excluded_statements)toast('A collection or release-location statement was left out.');
    if(r.truncated)toast('The Granola transcript was very long; only the first part was loaded.',true);
   }catch(e){toast(e.message,true);}
   busy=false;redraw();return true;
  }
  if(name==='copy-chatgpt-prompt'){try{await navigator.clipboard.writeText(CHATGPT_PROMPT);toast('Prompt copied. Paste it into ChatGPT.');}catch{toast('Copy failed. Select the prompt text and copy it yourself.',true);}return true;}
  return false;
 }
 function change(element){if(element.id==='photo-input'){const files=[...element.files];element.value='';readPhotos(files);return true;}if(element.id!=='engine-select')return false;engine=element.value;remember('serc_careboard_engine',engine);redraw();return true;}
 return {view,action,change,limits,transcribePath,busy:()=>photoBusy};
}
