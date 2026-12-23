import {readFile,readdir,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
process.chdir(root);
const assets=Object.create(null);
async function collect(dir){
 for(const e of await readdir(dir,{withFileTypes:true})){
  if(e.name.startsWith('.')||['server','drizzle'].includes(e.name))continue;
  const file=dir+'/'+e.name;
  if(e.isDirectory()){await collect(file);continue;}
  if(!/\.(html|mjs|js|css|wav|png|txt|svg)$/.test(e.name)||e.name.startsWith('qa-'))continue;
  const b=await readFile(file),binary=/\.(wav|png)$/.test(e.name);
  assets[file.slice('dist'.length)]={binary,content:b.toString(binary?'base64':'utf8')};
 }
}
await collect('dist');
if(!assets['/index.html']||!assets['/vendor/phaser-4.3.0.min.js'])throw Error('Missing game assets');
const lobby=await readFile('worker/lobby.mjs','utf8');
const creator=await readFile('worker/creator.mjs','utf8');
const hangar=await readFile('worker/hangar.mjs','utf8');
const cellsRelay=await readFile('worker/cells-relay.mjs','utf8');
const cellsMulti=await readFile('worker/cells-multi.mjs','utf8');
const site=await readFile('worker/site.mjs','utf8');
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
// The Worker tests can invoke this entry point in parallel. Publish complete
// files by rename instead of unlink/copy, so another test cannot import a
// truncated module or lose the manifest between operations.
async function atomicWrite(file,data){
 const temporary=file+'.'+randomUUID()+'.tmp';
 try{await writeFile(temporary,data);await rename(temporary,file);}
 finally{await rm(temporary,{force:true});}
}
async function copyTree(source,target){
 await mkdir(target,{recursive:true});
 for(const entry of await readdir(source,{withFileTypes:true})){
  const from=source+'/'+entry.name,to=target+'/'+entry.name;
  if(entry.isDirectory())await copyTree(from,to);
  else if(entry.isFile())await atomicWrite(to,await readFile(from));
  else throw Error('Unsupported migration entry: '+from);
 }
}
await atomicWrite('dist/server/index.js',lobby+'\n'+creator+'\n'+hangar+'\n'+cellsRelay+'\n'+cellsMulti+'\n'+site+'\nexport default router('+JSON.stringify(assets)+');\n');
await atomicWrite('dist/.openai/hosting.json',await readFile('.openai/hosting.json'));
await copyTree('drizzle','dist/drizzle');
