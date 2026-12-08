// Fails if staged changes contain any deployment identifier from private/wrangler.toml.
// Run before committing: npm run check:leaks
import {execSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
const cfg=new URL('../private/wrangler.toml',import.meta.url);
if(!existsSync(cfg)){console.log('No private/wrangler.toml; nothing to check.');process.exit(0);}
const values=[...readFileSync(cfg,'utf8').matchAll(/^\s*(?:name|pattern|ALLOWED_HOST|database_name|database_id|account_id|zone_id)\s*=\s*"([^"]+)"/gm)]
 .map(m=>m[1]).filter(v=>v&&!/example|^careboard(-db)?$|^0{8}-/.test(v));
const diff=execSync('git diff --cached',{encoding:'utf8',maxBuffer:64*1024*1024});
const hits=values.filter(v=>diff.includes(v));
if(hits.length){console.error(`STOP: staged changes contain ${hits.length} private deployment value(s). Remove them before committing.`);process.exit(1);}
console.log('No private deployment values in staged changes.');
