// Audio and draft transcript are processed in memory only; no database/storage writes.
export const RECORDING_MODEL='@cf/openai/whisper-large-v3-turbo';
export const ELEVENLABS_MODEL='scribe_v3';
export const ELEVENLABS_URL='https://api.elevenlabs.io/v1/speech-to-text';
// Cloudflare Whisper receives base64 audio in one call, so it keeps the original small limit.
export const MAX_AUDIO_BYTES=6*1024*1024;
// ElevenLabs accepts long files; 30 minutes of 32 kbps speech is about 7 MiB.
export const MAX_ELEVENLABS_BYTES=30*1024*1024;
export const ENGINE_LIMITS={cloudflare:{max_bytes:MAX_AUDIO_BYTES,max_seconds:600},elevenlabs:{max_bytes:MAX_ELEVENLABS_BYTES,max_seconds:1800}};
// Spoken treatment words that general speech models often mishear.
export const CARE_KEYTERMS=['Baytril','enrofloxacin','ceftazidime','Fortaz','meloxicam','Metacam','metronidazole','fenbendazole','Panacur','silver sulfadiazine','SSD cream','ciprofloxacin','Cipro','eye drops','vitamin A','calcium','LRS fluids','soak','bandage change','wound flush','hatchling','plastron','carapace'];
const supported=new Set(['audio/webm','audio/mp4','audio/ogg','audio/wav','audio/x-wav','audio/mpeg','audio/x-m4a','audio/aac']);
const extensions={'audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav','audio/x-wav':'wav','audio/mpeg':'mp3','audio/x-m4a':'m4a','audio/aac':'aac'};
const fail=(status,message)=>Object.assign(new Error(message),{status});

export function recordingEngines(env){
 const available=[];
 if(env.ELEVENLABS_API_KEY)available.push({id:'elevenlabs',label:'ElevenLabs Scribe',...ENGINE_LIMITS.elevenlabs});
 if(env.AI?.run)available.push({id:'cloudflare',label:'Cloudflare Whisper',...ENGINE_LIMITS.cloudflare});
 return {default:available[0]?.id||null,engines:available};
}
// ElevenLabs keyterms: at most 50 characters and 5 words; no brackets or backslashes.
export function cleanKeyterms(terms,limit=100){
 const out=[],seen=new Set();
 for(const raw of terms){
  const term=String(raw||'').replace(/[<>{}[\]\\]/g,' ').replace(/\s+/g,' ').trim();
  if(!term||term.length>50||term.split(' ').length>5)continue;
  const key=term.toLowerCase();if(seen.has(key))continue;seen.add(key);out.push(term);
  if(out.length>=limit)break;
 }
 return out;
}
async function readAudio(request,limit){
 const type=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(!supported.has(type))throw fail(415,'Use a supported audio recording.');
 const declared=Number(request.headers.get('content-length')||0);
 if(declared>limit)throw fail(413,'Recording is too large. Record a shorter note.');
 if(!request.body)throw fail(422,'Recording is empty.');
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw fail(413,'Recording is too large. Record a shorter note.');}chunks.push(value);}}finally{reader.releaseLock();}
 if(size<32)throw fail(422,'Recording is empty or too short.');
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}
 return {bytes,type};
}
async function cloudflareText(env,bytes){
 let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 let result;try{result=await env.AI.run(RECORDING_MODEL,{audio:btoa(binary),task:'transcribe',language:'en',condition_on_previous_text:false});}catch{throw fail(502,'Transcription failed. Your recording is still available to retry.');}
 return result?.text;
}
async function elevenLabsText(env,bytes,type,keyterms,fetcher){
 const send=async terms=>{
  const form=new FormData();
  form.append('model_id',env.ELEVENLABS_MODEL||ELEVENLABS_MODEL);
  form.append('file',new Blob([bytes],{type}),'walkthrough.'+(extensions[type]||'webm'));
  form.append('language_code','en');
  form.append('tag_audio_events','false');
  for(const term of terms)form.append('keyterms',term);
  try{return await fetcher(ELEVENLABS_URL,{method:'POST',headers:{'xi-api-key':env.ELEVENLABS_API_KEY},body:form,signal:AbortSignal.timeout(180000)});}
  catch{throw fail(502,'ElevenLabs could not be reached. Your recording is still available to retry.');}
 };
 let response=await send(keyterms);
 // If ElevenLabs rejects the name hints, transcribe without them rather than failing.
 if(keyterms.length&&(response.status===400||response.status===422))response=await send([]);
 if(response.status===401||response.status===403)throw fail(502,'ElevenLabs rejected the Careboard API key. Check the ELEVENLABS_API_KEY secret.');
 if(response.status===429)throw fail(503,'ElevenLabs is busy or the plan limit was reached. Try again shortly.');
 if(!response.ok)throw fail(502,'ElevenLabs transcription failed. Your recording is still available to retry.');
 let data;try{data=await response.json();}catch{throw fail(502,'The ElevenLabs transcription could not be read.');}
 return data?.text;
}
export async function transcribeRecording(request,env,{json,filterText,keyterms=async()=>[],fetcher=fetch}){
 const {engines,default:fallback}=recordingEngines(env);
 const wanted=new URL(request.url).searchParams.get('engine')||fallback;
 const engine=engines.find(e=>e.id===wanted);
 if(!engine)throw fail(503,'Recording transcription is unavailable. You can still paste a transcript.');
 const {bytes,type}=await readAudio(request,engine.max_bytes);
 const raw=engine.id==='elevenlabs'?await elevenLabsText(env,bytes,type,cleanKeyterms([...(await keyterms()),...CARE_KEYTERMS]),fetcher):await cloudflareText(env,bytes);
 if(typeof raw!=='string'||raw.length>80000)throw fail(502,'The transcription could not be read. Try a shorter recording.');
 const filtered=filterText(raw);
 return json({...filtered,engine:engine.id,notice:`Transcribed with ${engine.label}. Review names, dates, negations, and care details before approving. Audio and draft transcript are not saved to Careboard.`});
}
