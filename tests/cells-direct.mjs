import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openCellDirect} from '../dist/cells/cells-direct.mjs';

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
