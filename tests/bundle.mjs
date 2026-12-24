import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bundle} from '../scripts/bundle.mjs';

async function build(files){
 const dir=await mkdtemp(join(tmpdir(),'orbita-bundle-'));
 try{
  for(const [name,text] of Object.entries(files))await writeFile(join(dir,name),text);
  return await bundle(join(dir,'main.mjs'));
 }finally{await rm(dir,{recursive:true,force:true});}
}

test('joined modules keep separate private names',async()=>{
 const code=await build({
  'main.mjs':"import {left} from './left.mjs?v=2';\nimport {right} from './right.mjs';\nconst size=1;\nexport const total=()=>size+left()+right();\n",
  'left.mjs':'const size=10;\nexport const left=()=>size;\n',
  'right.mjs':'const size=100;\nexport function right(){return size;}\n',
 });
 assert.equal(new Function(code+'\nreturn total();')(),111);
});
test('a missing export, a cycle or unsupported syntax stops the build',async()=>{
 await assert.rejects(build({'main.mjs':"import {gone} from './a.mjs';\n",'a.mjs':'export const here=1;\n'}),/does not export gone/);
 await assert.rejects(build({'main.mjs':"import {a} from './a.mjs';\nexport const b=1;\n",'a.mjs':"import {b} from './main.mjs';\nexport const a=1;\n"}),/Circular/);
 await assert.rejects(build({'main.mjs':'export default 1;\n'}),/Unsupported/);
});
