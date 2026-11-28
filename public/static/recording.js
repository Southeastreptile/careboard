/* Browser microphone capture; audio stays in memory and is discarded on reload. */
export function createRecorder({transcribe,onText,html,limits=()=>({max_bytes:6*1024*1024,max_seconds:600,label:''})}){
 let LIMIT=6*1024*1024,MAX_SECONDS=600;
 let recorder=null,stream=null,chunks=[],blob=null,url='',timer=null,seconds=0,phase='idle',message='',discarding=false,bytes=0,transcribed=false;
 const busy=()=>['starting','recording','transcribing'].includes(phase);
 const supported=()=>Boolean(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);
 function view(){
  const recording=phase==='recording',processing=phase==='transcribing',pending=phase==='starting';
  return `<div class="recording-card"><h2>Record a walkthrough</h2><p>Speak animal names and what you did or observed. Keep the app open while recording. Stop after each room or group of animals (up to ${Math.round(limits().max_seconds/60)} minutes per recording).${limits().label?` Transcribed with ${html(limits().label)}.`:''}</p><div class="recording-controls">${recording?'<button class="btn danger" data-action="record-stop">■ Stop and transcribe</button>':`<button class="btn primary" data-action="record-start" ${busy()||!supported()?'disabled':''}>● ${blob?'Record next note':'Start recording'}</button>`}${blob&&!busy()?`${!transcribed?'<button class="btn" data-action="record-retry">Retry transcription</button>':''}<button class="btn" data-action="record-discard">Discard audio</button>`:''}${recording?'<button class="btn" data-action="record-discard">Cancel recording</button>':''}${recording?`<span class="recording-time" aria-label="Recording duration">${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}</span>`:''}</div><p class="recording-status" role="status">${html(!supported()?'Microphone recording is unavailable in this browser. You can paste or import a transcript below.':processing?'Transcribing… You can review and correct the text before saving.':pending?'Waiting for microphone permission…':message||'Ready to record.')}</p>${url?`<audio controls src="${html(url)}" aria-label="Listen to your recording"></audio>`:''}<small>When you stop, audio is sent for transcription. Audio is not saved to Careboard. Only care entries you approve are saved. Do not record collection or release locations.</small></div>`;
 }
 function render(){const root=document.getElementById('recording-panel');if(root)root.innerHTML=view();}
 function release(){clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;}
 function clearAudio(){if(url)URL.revokeObjectURL(url);url='';blob=null;chunks=[];bytes=0;transcribed=false;}
 async function upload(){
  if(!blob||busy()||transcribed)return;phase='transcribing';message='';render();
  try{const result=await transcribe(blob);if(result.text?.trim()){onText(result.text);transcribed=true;message='Transcript added below. Check names and dates, then review the proposed care entries.';}else message='No usable speech was detected. Try another note.';
   if(result.excluded_statements)message+=' A collection or release-location statement was excluded.';
   phase='ready';
  }catch(e){phase='ready';message=e.message||'Transcription failed. You can retry or listen to the recording.';}render();
 }
 async function start(){
  if(busy()||!supported())return;({max_bytes:LIMIT,max_seconds:MAX_SECONDS}=limits());clearAudio();phase='starting';message='';render();
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
   const type=['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
   recorder=new MediaRecorder(stream,type?{mimeType:type,audioBitsPerSecond:32000}:{audioBitsPerSecond:32000});
   discarding=false;seconds=0;chunks=[];bytes=0;
   recorder.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);bytes+=e.data.size;if(bytes>=LIMIT&&recorder.state==='recording'){message='Recording limit reached.';recorder.stop();}}};
   recorder.onstop=()=>{
    release();phase='ready';
    if(discarding){clearAudio();phase='idle';message='Recording discarded.';render();return;}
    blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type||'audio/webm'});chunks=[];
    if(!blob.size||blob.size>LIMIT){clearAudio();phase='idle';message='Recording was empty or too large. Try a shorter note.';render();return;}
    url=URL.createObjectURL(blob);upload();
   };
   recorder.onerror=()=>{discarding=true;message='Recording was interrupted. Please try again.';if(recorder.state!=='inactive')recorder.stop();else{release();phase='idle';render();}};
   recorder.start(1000);phase='recording';
   timer=setInterval(()=>{seconds++;if(seconds>=MAX_SECONDS){recorder.stop();return;}const el=document.querySelector('.recording-time');if(el)el.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');},1000);
   for(const track of stream.getTracks())track.onended=()=>{if(recorder?.state==='recording')recorder.stop();};
  }catch(e){release();phase='idle';message=e.name==='NotAllowedError'?'Microphone access was denied. Allow it in your browser settings, then try again.':'Could not start the microphone. You can retry or paste a transcript.';}render();
 }
 async function action(name){
  if(!name.startsWith('record-'))return false;
  if(name==='record-start')await start();
  if(name==='record-stop'&&recorder?.state==='recording')recorder.stop();
  if(name==='record-retry')await upload();
  if(name==='record-discard'){
   if(phase==='recording'){discarding=true;recorder.stop();}
   else if(!busy()){clearAudio();phase='idle';message='Audio discarded. Transcript text is unchanged.';render();}
  }
  return true;
 }
 window.addEventListener('beforeunload',e=>{if(busy()||blob){e.preventDefault();e.returnValue='';}});
 return {view,action,busy};
}
