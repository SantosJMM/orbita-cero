// Joins local ES modules into the single file the host deploys. Each module
// keeps its own scope, so equal private names in two files never collide.
// Only the syntax this project uses is supported; anything else fails the build.
import {readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';

const IMPORT=/^import\s*\{([^}]*)\}\s*from\s*'(\.{1,2}\/[^']+)';?[ \t]*$/gm;
const EXPORT=/^export (?=(?:const|(?:async )?function) ([A-Za-z_$][\w$]*))/gm;

export async function bundle(entry){
 const ids=new Map(),exportsOf=new Map(),open=new Set(),output=[];
 async function add(file){
  if(open.has(file))throw Error('Circular import: '+file);
  if(ids.has(file))return ids.get(file);
  open.add(file);
  const source=await readFile(file,'utf8'),links=[];
  for(const [,names,path] of source.matchAll(IMPORT)){
   // Browser modules carry a ?v= cache key that is not part of the file name.
   const target=resolve(dirname(file),path.split('?')[0]),id=await add(target);
   const list=names.split(',').map(x=>x.trim()).filter(Boolean);
   for(const name of list){
    if(!/^[\w$]+$/.test(name))throw Error('Unsupported import "'+name+'" in '+file);
    if(!exportsOf.get(target).includes(name))throw Error(target+' does not export '+name);
   }
   links.push('const {'+list.join(',')+'}='+id+';');
  }
  const own=[...source.matchAll(EXPORT)].map(m=>m[1]);
  const body=source.replace(IMPORT,'').replace(EXPORT,'');
  if(/^\s*(?:import|export)\b/m.test(body))throw Error('Unsupported import or export in '+file);
  const id='module'+ids.size;
  ids.set(file,id);exportsOf.set(file,own);open.delete(file);
  output.push('const '+id+'=(()=>{\n'+[...links,body.trim()].join('\n')+'\nreturn {'+own.join(',')+'};\n})();');
  return id;
 }
 const id=await add(resolve(entry));
 return output.join('\n')+'\nconst {'+exportsOf.get(resolve(entry)).join(',')+'}='+id+';';
}
