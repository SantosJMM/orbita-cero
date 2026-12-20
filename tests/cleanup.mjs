import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scanMatchSaves,deleteMatchSaves,matchLock} from '../dist/match-save.js';
const id='36c4699a-7966-4f94-9d94-028d6f6929ec',other='7d010f6d-950d-45fe-a48b-58cfa6acbd79';
const prefix='orbita-cero:phaser:match:v1:';
function setup(){
 const values=new Map([
  [prefix+id,'{"fixture":true}'],[prefix+other,'not valid JSON'],
  ['orbita-cero:lobby:v1:owned:'+id,'yes'],['orbita-cero:phaser:recent:v1','[]'],['audio','off'],
 ]);
 const storage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,
  getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)};
 const held=new Set();
 const locks={async request(k,o,fn){
  if(held.has(k))return fn(null);
  held.add(k);
  try{return await fn({name:k});}finally{held.delete(k);}
 }};
 return {storage,locks,values,held};
}
test('removes only the reviewed local saved matches and reports a size estimate',async()=>{
 const {storage,values,locks}=setup();
 const plan=scanMatchSaves(storage),r=await deleteMatchSaves(storage,plan,locks);
 assert.equal(plan.length,2);assert.equal(r.status,'ok');assert.deepEqual(r.removed,[id,other]);
 assert.equal(r.bytes,plan.reduce((n,e)=>n+e.bytes,0));assert.deepEqual(scanMatchSaves(storage),[]);
 assert.equal(values.size,3);assert.equal(values.get('audio'),'off');assert.equal(values.get('orbita-cero:lobby:v1:owned:'+id),'yes');
});
test('a save in an active tab blocks the operation before removing any records',async()=>{
 const {storage,locks,held}=setup();
 held.add(matchLock(other));
 const r=await deleteMatchSaves(storage,scanMatchSaves(storage),locks);
 assert.equal(r.status,'busy');assert.equal(r.removed.length,0);
 assert.equal(scanMatchSaves(storage).length,2);
});
test('a changed save aborts, and a newly created save was never authorized',async()=>{
 const {storage,locks,values}=setup(),plan=scanMatchSaves(storage);
 const newId='096c202f-3a2c-434b-b53d-73ae718c5aec';
 values.set(prefix+newId,'new');
 values.set(prefix+other,'updated');
 assert.equal((await deleteMatchSaves(storage,plan,locks)).status,'changed');
 assert.equal(scanMatchSaves(storage).length,3);
 values.set(prefix+other,'not valid JSON');
 assert.equal((await deleteMatchSaves(storage,plan,locks)).status,'ok');
 assert.deepEqual(scanMatchSaves(storage).map(x=>x.id),[newId]);
});
