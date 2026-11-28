// Direct, read-only Granola connection. Transcripts are fetched on request,
// screened, and returned to the browser for review; nothing is stored in D1.
export const GRANOLA_URL='https://public-api.granola.ai/v1';
const NOTE_ID=/^not_[A-Za-z0-9]{14}$/;
const MAX_TEXT=80000,MAX_PAGES=60;
const fail=(status,message)=>Object.assign(new Error(message),{status});

async function granola(env,path,fetcher){
 let response;
 try{response=await fetcher(GRANOLA_URL+path,{headers:{authorization:'Bearer '+env.GRANOLA_API_KEY,accept:'application/json'},signal:AbortSignal.timeout(30000)});}
 catch{throw fail(502,'Granola could not be reached. Try again shortly.');}
 if(response.status===401)throw fail(502,'Granola rejected the Careboard API key. Check the GRANOLA_API_KEY secret.');
 if(response.status===403)throw fail(502,'Granola denied access. API keys need a Granola Business or Enterprise plan, and a workspace admin may have turned off transcript access.');
 if(response.status===404)throw fail(404,'That Granola note was not found. Granola only shares notes after it finishes the AI summary; try again in a few minutes.');
 if(response.status===429)throw fail(503,'Granola is busy. Try again in a minute.');
 if(!response.ok)throw fail(502,'Granola request failed. Try again shortly.');
 try{return await response.json();}catch{throw fail(502,'The Granola response could not be read.');}
}
// Granola sends short fragments; rejoin them into lines per speaker turn.
export function joinTranscript(items){
 const lines=[];let last=null;
 for(const item of items){
  const text=typeof item?.text==='string'?item.text.trim():'';if(!text)continue;
  const who=[item.speaker?.source,item.speaker?.diarization_label,item.speaker?.name].join('|');
  if(lines.length&&who===last)lines[lines.length-1]+=' '+text;else lines.push(text);
  last=who;
 }
 return lines.join('\n');
}
export async function handleGranola(request,env,path,url,{json,filterText,careDay,plusDays,today,fetcher=fetch}){
 if(request.method!=='GET')throw fail(405,'Method not allowed');
 if(!env.GRANOLA_API_KEY)throw fail(503,'Granola is not connected yet. Add the GRANOLA_API_KEY secret to Careboard (see the README).');
 if(path==='/api/granola/notes'){
  const days=Math.min(60,Math.max(1,Number(url.searchParams.get('days'))||14));
  const query=new URLSearchParams({page_size:'30',created_after:plusDays(today(),-days)});
  const data=await granola(env,'/notes?'+query,fetcher);
  const notes=(Array.isArray(data?.notes)?data.notes:[]).filter(n=>NOTE_ID.test(n?.id||'')&&!n.deleted_at).map(n=>({id:n.id,title:String(n.title||'Untitled note').slice(0,200),created_at:n.created_at,care_day:careDay(n.created_at||'')}));
  return json({notes,days});
 }
 const match=path.match(/^\/api\/granola\/notes\/([^/]+)\/transcript$/);
 if(match){
  if(!NOTE_ID.test(match[1]))throw fail(422,'Invalid Granola note');
  const note=await granola(env,'/notes/'+match[1],fetcher);
  const items=[];let cursor=null,pages=0,truncated=false;
  do{
   const query=new URLSearchParams({page_size:'100'});if(cursor)query.set('cursor',cursor);
   const page=await granola(env,`/notes/${match[1]}/transcript?${query}`,fetcher);
   items.push(...(Array.isArray(page?.transcript)?page.transcript:[]));
   cursor=page?.hasMore&&typeof page.cursor==='string'?page.cursor:null;pages++;
   if(cursor&&pages>=MAX_PAGES){truncated=true;break;}
  }while(cursor);
  let text=joinTranscript(items);
  if(text.length>MAX_TEXT){text=text.slice(0,MAX_TEXT).replace(/\S*$/,'');truncated=true;}
  const filtered=filterText(text);
  return json({...filtered,title:String(note?.title||'Untitled note').slice(0,200),created_at:note?.created_at||null,care_day:careDay(note?.created_at||''),truncated,notice:'Loaded from Granola for review. The transcript is not saved to Careboard.'});
 }
 throw fail(404,'Unknown endpoint');
}
