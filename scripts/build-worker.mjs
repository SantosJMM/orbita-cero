import {readFile,readdir,mkdir,writeFile,cp} from 'node:fs/promises';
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
const site=await readFile('worker/site.mjs','utf8');
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',lobby+'\n'+creator+'\n'+hangar+'\n'+cellsRelay+'\n'+site+'\nexport default router('+JSON.stringify(assets)+');\n');
await cp('.openai/hosting.json','dist/.openai/hosting.json');
await cp('drizzle','dist/drizzle',{recursive:true});
