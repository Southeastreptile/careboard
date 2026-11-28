// Photos of handwritten or vet notes: read once, returned as text for review,
// then discarded. No image or raw text is written to D1 or any storage.
export const PHOTO_MODEL='@cf/meta/llama-4-scout-17b-16e-instruct';
export const MAX_PHOTO_BYTES=4*1024*1024;
const supported=new Set(['image/jpeg','image/png','image/webp']);
const fail=(status,message)=>Object.assign(new Error(message),{status});
export const PHOTO_PROMPT=`This is a photo of handwritten or printed animal-care notes from a reptile rehabilitation center, such as a vet visit summary, a treatment sheet, or a caregiver's notes.
Copy the text exactly as written, line by line, in reading order. Keep animal names, drug names, doses, units, abbreviations (for example SID, BID, q24h, PO, SQ, IM, x 10d), weights and dates exactly as written. Do not summarize, explain, correct, translate or add anything.
Write [illegible] for any word you cannot read. Leave out any street address, phone number, or place where an animal was found or released.
If the photo has no readable text, reply with exactly: NO TEXT`;

async function readUpload(request){
 const type=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(!supported.has(type))throw fail(415,'Use a JPEG, PNG or WebP photo.');
 if(Number(request.headers.get('content-length')||0)>MAX_PHOTO_BYTES)throw fail(413,'That photo is too large. Try again; Careboard shrinks photos before sending.');
 if(!request.body)throw fail(422,'The photo is empty.');
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_PHOTO_BYTES){await reader.cancel();throw fail(413,'That photo is too large. Try again; Careboard shrinks photos before sending.');}chunks.push(value);}}finally{reader.releaseLock();}
 if(size<100)throw fail(422,'The photo is empty or damaged.');
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}
 return {bytes,type};
}
export function cleanReading(raw){
 let text=String(raw||'').trim().replace(/^```[a-z]*\s*\n?|\n?```$/gi,'').trim();
 if(/^no text\.?$/i.test(text))return '';
 return text;
}
export async function readPhoto(request,env,{json,filterText}){
 if(!env.AI?.run)throw fail(503,'Reading photos is unavailable right now. You can type the notes instead.');
 const {bytes,type}=await readUpload(request);
 let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 let result;
 try{result=await env.AI.run(env.PHOTO_MODEL||PHOTO_MODEL,{messages:[{role:'user',content:[{type:'text',text:PHOTO_PROMPT},{type:'image_url',image_url:{url:`data:${type};base64,${btoa(binary)}`}}]}],max_tokens:2048,temperature:0});}
 catch{throw fail(502,'The photo could not be read. Try again, or type the notes in.');}
 const raw=typeof result?.response==='string'?result.response:typeof result?.response?.text==='string'?result.response.text:null;
 if(raw===null||raw.length>40000)throw fail(502,'The photo could not be read. Try again, or type the notes in.');
 const filtered=filterText(cleanReading(raw));
 return json({...filtered,notice:'Read from your photo. Check names, doses and dates against the photo before reviewing. The photo is not saved.'});
}
