// Creates private/ from the fictional examples when it is missing, so a fresh
// clone builds and tests. Never overwrites real private files.
import {copyFileSync,existsSync,mkdirSync,readdirSync} from 'node:fs';
const root=new URL('../',import.meta.url);
mkdirSync(new URL('private/',root),{recursive:true});
for(const file of readdirSync(new URL('example/',root))){
 const target=new URL('private/'+file,root);
 if(!existsSync(target)){copyFileSync(new URL('example/'+file,root),target);console.log('Created private/'+file+' from the fictional example.');}
}
