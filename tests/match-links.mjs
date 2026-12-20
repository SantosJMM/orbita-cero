import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchLink,parseMatchLink,listenReply,forwardReply,recentMatches} from '../dist/match-links.js';
import {encodeCode,decodeCode} from '../dist/rtc-peer.js';
const match='36c4699a-7966-4f94-9d94-028d6f6929ec',room='7d010f6d-950d-45fe-a48b-58cfa6acbd79';
const replyId='49e3f09c-96d6-4c4e-b5e6-2e54956549d5';
const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:1 1 udp 2122260223 example.local 51647 typ host generation 0\r\n';
const code=encodeCode('answer',room,sdp,match);
test('one permanent sala ID is reused, while new response links carry different temporary sessions',()=>{
 const permanent=matchLink('https://example.test/?sala=fa2f7cbb-76a#old',match);
 assert.equal(new URL(permanent).search,'?sala='+match);
 assert.equal(new URL(permanent).hash,'');
 const transient=matchLink(permanent,match,'respuesta',code);
 assert.equal(new URL(transient).search,new URL(permanent).search);
 assert.deepEqual(parseMatchLink(transient),{id:match,offer:null,answer:code});
 assert.equal(decodeCode(code,'answer',room).match,match);
 assert.equal(parseMatchLink('https://example.test/?sala=old-short').id,null);
});
test('response is seen only in the correct browser room; routing does not accept or create a WebRTC connection',async()=>{
 let pending=null,wrong=0;
 const stopWrong=listenReply(match,()=>{wrong++;return 'received';});
 const stop=listenReply(room,(reply,requestId)=>{pending={reply,requestId};return 'received';});
 try{
  assert.equal(await forwardReply(code,{id:replyId,timeout:1000}),'received');
  assert.equal(pending.reply.match,match);
  assert.equal(pending.requestId,replyId);
  assert.equal(wrong,0);
 }finally{stop();stopWrong();}
 assert.equal(await forwardReply(code,{id:replyId,timeout:20}),'not-found');
});
test('an unrelated answer is rejected and a busy host does not become an acceptance',async()=>{
 const stop=listenReply(room,()=> 'busy');
 try{assert.equal(await forwardReply(code,{id:replyId,timeout:200}),'busy');}
 finally{stop();}
 const signal=AbortSignal.abort();
 assert.equal(await forwardReply(code,{id:replyId,signal}),'cancelled');
});
test('recent history stores only permanent identifiers, never codes or presence',()=>{
 let value;
 const repo=recentMatches({getItem:()=>value,setItem:(key,v)=>{value=v;}});
 repo.remember(match,350);repo.remember(room,450);repo.remember(match,550);
 assert.deepEqual(repo.list(),[{id:match,at:550},{id:room,at:450}]);
 assert.ok(!value.includes('OC2.'));
});

test('replacing an invite for the same saved game cannot consume the new attempt with the old response',async()=>{
 const attemptB='89c48d41-9e6d-47dc-9d53-e828abce26b4';
 const stopA=listenReply(room,()=> 'received');
 stopA();
 let received=0;
 const stopB=listenReply(attemptB,()=>{received++;return 'received';});
 try{
  assert.equal(await forwardReply(code,{id:replyId,timeout:20}),'not-found');
  assert.equal(received,0);
  assert.equal(await forwardReply(encodeCode('answer',attemptB,sdp,match),{id:replyId,timeout:300}),'received');
  assert.equal(received,1);
 }finally{stopB();}
});

test('clearing recent links leaves saved games and approved devices untouched',()=>{
 const data=new Map([['orbita-cero:phaser:match:v1:'+match,'saved'],['orbita-cero:lobby:v1:joined:'+match,'yes']]);
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const repo=recentMatches(storage);
 repo.remember(match,100);repo.remember(room,200);
 const snapshot=repo.list();repo.remember(room,300);
 assert.deepEqual(repo.clearReviewed(snapshot),{ok:true,cleared:1});
 assert.deepEqual(repo.list(),[{id:room,at:300}]);
 assert.deepEqual(repo.clearReviewed(repo.list()),{ok:true,cleared:1});
 assert.deepEqual(repo.list(),[]);
 assert.deepEqual([...data.values()],['saved','yes']);
});
