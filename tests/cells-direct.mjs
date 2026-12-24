import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openCellDirect} from '../dist/cells/cells-direct.mjs';
import {forgetRetiredFlights,isRetiredLink} from '../dist/cells/multi/identity.mjs';
const {default:site}=await import('../dist/server/index.js');

// Set ORBITA_TEST_WRTC to a Node WebRTC package to run this one.
test('native WebRTC carries messages both ways',{skip:!process.env.ORBITA_TEST_WRTC},async()=>{
 const loaded=await import(process.env.ORBITA_TEST_WRTC),{RTCPeerConnection}=loaded.default??loaded;
 const peers={},got={},ready=[];
 const open=role=>new Promise(resolve=>{
  peers[role]=openCellDirect({role,publish:d=>void peers[role==='A'?'B':'A'].remote(d),onMail:m=>{got[role]=m;},
   onChannel:resolve,onLoss:()=>{},newPeer:()=>new RTCPeerConnection({iceServers:[]})});
 });
 try{
  ready.push(open('B'),open('A'));
  const [b,a]=await Promise.all(ready);
  assert.ok(a({from:'A'}));assert.ok(b({from:'B'}));
  for(let i=0;i<100&&!(got.A&&got.B);i++)await new Promise(r=>setTimeout(r,20));
  assert.deepEqual(got,{A:{from:'B'},B:{from:'A'}});
 }finally{peers.A.close();peers.B.close();}
});

test('two-seat links are recognised, their saved seats deleted and their endpoint closed',async()=>{
 const id=crypto.randomUUID(),base='https://orbita.test/arena.html?modo=celdas#';
 assert.ok(isRetiredLink(base+'vuelo='+id+'&acceso='+'a'.repeat(64)));
 assert.ok(isRetiredLink(base+'reanudar='+id+'&plaza=A'));
 for(const hash of ['vuelo2='+id+'&acceso='+'a'.repeat(64),''])assert.equal(isRetiredLink(base+hash),false);
 const entries=new Map([['orbita-cero:cells:recovery:v1:'+id+':A','{}'],['orbita-cero:cells:v2:x','{}'],['orbita-cero:pilot:v1','{}'],['orbita-cero:cells:recovery:v1:'+id+':B','{}']]);
 forgetRetiredFlights({get length(){return entries.size;},key:i=>[...entries.keys()][i],removeItem:k=>entries.delete(k)});
 assert.deepEqual([...entries.keys()],['orbita-cero:cells:v2:x','orbita-cero:pilot:v1']);
 forgetRetiredFlights(undefined);
 const reply=await site.fetch(new Request('https://orbita.test/api/cells',{method:'POST',body:'{}'}),{});
 assert.equal(reply.status,410);
});
