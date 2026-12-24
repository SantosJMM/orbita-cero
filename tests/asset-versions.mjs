// A browser treats app.js?v=1 and app.js?v=2 as two modules, each with its own
// state. Every reference to a file must therefore use the same version.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';

const root=new URL('../dist/',import.meta.url).pathname;
const sources=readdirSync(root,{recursive:true}).filter(f=>/\.(m?js|html)$/.test(f)&&!/^(vendor|server|drizzle)\//.test(f));
test('each browser file is referenced with a single version',()=>{
 const versions=new Map();
 for(const file of sources)
  for(const [,path,version] of readFileSync(join(root,file),'utf8').matchAll(/['"](\.{0,2}\/?[\w./-]+\.(?:m?js|css))\?v=([\w.-]+)['"]/g)){
   const target=join(dirname(file),path);
   versions.set(target,(versions.get(target)??new Set()).add(version));
  }
 assert.ok(versions.size>50);
 assert.deepEqual([...versions].filter(([,v])=>v.size>1).map(([f,v])=>f+': '+[...v].join(', ')),[]);
});
