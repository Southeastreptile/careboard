import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/index.js';

export function setup(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0002_bulk_import.sql',import.meta.url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0003_care_levels.sql',import.meta.url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0004_care_insights.sql',import.meta.url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0005_treatment_courses.sql',import.meta.url),'utf8'));
 sqlite.exec(readFileSync(new URL('../migrations/0006_vet_follow_up.sql',import.meta.url),'utf8'));
 const wrap=(stmt,args=[])=>({
   bind(...params){return wrap(stmt,params)},
   async all(){return {results:stmt.all(...args)}},
   async first(){return stmt.get(...args)||null},
   async run(){return {success:true,meta:stmt.run(...args)}}
 });
 const DB={prepare:(sql)=>wrap(sqlite.prepare(sql)),async batch(stmts){sqlite.exec('BEGIN');try{const result=[];for (const st of stmts)result.push(await st.run());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const env={ALLOWED_HOST:'careboard.example.org',DB,ASSETS:{fetch:async()=>new Response('<h1>Careboard</h1>',{headers:{'content-type':'text/html'}})}};
 async function request(path,method='GET',payload){const response=await worker.fetch(new Request('https://careboard.example.org'+path,{method,headers:payload?{'content-type':'application/json','origin':'https://careboard.example.org'}:{},body:payload?JSON.stringify(payload):undefined}),env);return response;}
 return {request,sqlite,env};
}
