import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleLobby} from '../worker/lobby.mjs';
import {localDatabase} from './lobby-db.mjs';
const room='96c202f0-3a2c-434b-b53d-73ae718c5aec',lease='74ed991a-c74a-4ec9-a2f9-df91bc776abe';
const a='a59d2c3d-8746-4ab9-a54e-7c9db4412895',b='b67cb198-a82b-4eb8-8233-c0142f6818aa';
const host={key:'a'.repeat(64),lease},guest={key:'b'.repeat(64),attempt:a};
const offer='OC2.dGVzdC1vZmZlcg',answer='OC2.dGVzdC1hbnN3ZXI';
function environment(){
 const {db,adapter}=localDatabase();let time=1e6;
 async function call(op,data={},account='owner',origin='https://orbita.test'){
  const headers={origin,'content-type':'application/json'};
  if(account)headers['oai-authenticated-user-id']=account;
  const req=new Request('https://orbita.test/api/lobby',{method:'POST',headers,body:JSON.stringify({op,room,...data})});
  const res=await handleLobby(req,adapter,time);
  const result=await res.json();return {code:res.status,result};
 }
 return {call,db,time:n=>{time+=n;}};
}
test('host creates once, authorizes the guest, and relays a fresh response without exposing another account',async()=>{
 const {call,db}=environment();
 assert.equal((await call('request',guest)).code,409);
 assert.equal((await call('open',host)).code,200);
 assert.equal((await call('request',guest,'other-user')).code,409);
 assert.equal((await call('open',{...host,key:'c'.repeat(64)})).code,409);
 assert.equal((await call('request',guest)).code,200);
 assert.equal((await call('offer',{...host,attempt:a,code:offer})).code,409);
 assert.equal((await call('heartbeat',host)).result.request.status,'pending');
 assert.equal((await call('decide',{...host,attempt:a,accept:true})).code,200);
 assert.equal((await call('offer',{...host,attempt:a,code:offer})).code,200);
 assert.equal((await call('guest-status',guest)).result.offer,offer);
 assert.equal((await call('answer',{...guest,code:answer})).code,200);
 assert.equal((await call('heartbeat',host)).result.request.answer,answer);
 assert.equal((await call('complete',{...host,attempt:a})).code,200);
 const data=db.prepare('SELECT offer,answer,status FROM lobby_requests').get();
 assert.equal(data.offer,null);assert.equal(data.answer,null);assert.equal(data.status,'connected');
 assert.notEqual(db.prepare('SELECT owner_key FROM lobby_rooms').get().owner_key,host.key);
 assert.equal((await call('request',{...guest,attempt:b})).code,200);
 assert.equal((await call('heartbeat',host)).result.request.status,'approved');
 assert.equal((await call('answer',{...guest,code:answer})).code,409);
 assert.equal((await call('request',{key:'d'.repeat(64),attempt:a})).code,409);
});
test('expiry and explicit close leave the room offline without changing who created it',async()=>{
 const {call,time}=environment();
 await call('open',host);time(25000);
 assert.equal((await call('presence')).result.active,false);
 assert.equal((await call('heartbeat',host)).code,409);
 const fresh={...host,lease:a};
 assert.equal((await call('open',{...fresh,key:'c'.repeat(64)})).code,409);
 assert.equal((await call('open',fresh)).code,200);
 assert.equal((await call('close',fresh)).code,200);
 assert.equal((await call('presence')).result.active,false);
});
test('validates request origin and signed-in identity; rejection grants no trust',async()=>{
 const {call}=environment();
 assert.equal((await call('presence',{},null)).code,401);
 assert.equal((await call('presence',{},'owner','https://different.test')).code,403);
 await call('open',host);await call('request',guest);
 assert.equal((await call('decide',{...host,attempt:a,accept:false})).code,200);
 assert.equal((await call('request',{...guest,attempt:b})).code,200);
 assert.equal((await call('heartbeat',host)).result.request.status,'pending');
});
test('confirmed guest can take the same lobby lease; old host cannot revive its copy',async()=>{
 const {call,db,time}=environment();
 const nextHost={key:guest.key,lease:b};
 await call('open',host);
 await call('request',guest);
 await call('decide',{...host,attempt:a,accept:true});
 assert.equal((await call('transfer',{...host,nextLease:b})).code,409);
 await call('offer',{...host,attempt:a,code:offer});await call('answer',{...guest,code:answer});
 await call('complete',{...host,attempt:a});
 assert.equal((await call('transfer-status',nextHost)).result.accepted,false);
 assert.equal((await call('transfer',{...host,nextLease:b},'other-user')).code,409);
 assert.equal((await call('transfer',{...host,nextLease:b})).result.accepted,true);
 assert.equal((await call('transfer',{...host,nextLease:b})).result.accepted,true);
 assert.equal(db.prepare('SELECT count(*) AS n FROM lobby_requests').get().n,0);
 assert.equal((await call('transfer-status',nextHost)).result.accepted,true);
 assert.equal((await call('transfer-status',{...nextHost,key:host.key})).result.accepted,false);
 assert.equal((await call('heartbeat',host)).code,409);
 assert.equal((await call('close',host)).code,409);
 assert.equal((await call('heartbeat',nextHost)).code,200);
 time(25000);
 assert.equal((await call('open',host)).code,409);
 assert.equal((await call('transfer-status',nextHost)).result.accepted,true);
 assert.equal((await call('open',nextHost)).code,200);
 const returning={key:host.key,attempt:a};
 assert.equal((await call('request',returning)).code,200);
 assert.equal((await call('heartbeat',nextHost)).result.request.status,'approved');
});

test('either enrolled node can be first after departure, but never while a different lease is live',async()=>{
 const {call,time,db}=environment(),next={key:guest.key,lease:b};
 await call('open',host);await call('request',guest);
 await call('decide',{...host,attempt:a,accept:true});
 await call('offer',{...host,attempt:a,code:offer});await call('answer',{...guest,code:answer});
 assert.equal((await call('claim',next)).code,409);
 await call('complete',{...host,attempt:a});
 assert.equal((await call('claim',next)).code,409);
 assert.equal((await call('request',{key:'d'.repeat(64),attempt:b})).code,409);
 time(24001);
 assert.equal((await call('claim',next,'other-account')).code,409);
 const [started,other]=await Promise.all([
  call('claim',next),call('claim',{...next,lease:a})
 ]);
 assert.deepEqual([started.code,other.code].sort(),[200,409]);
 const winner=started.code===200?next:{...next,lease:a};
 assert.equal((await call('claim',winner)).code,200);
 assert.equal(db.prepare('SELECT count(*) AS n FROM lobby_requests').get().n,0);
 assert.equal((await call('heartbeat',host)).code,409);
 assert.equal((await call('request',{key:host.key,attempt:a})).code,200);
 assert.equal((await call('heartbeat',winner)).result.request.status,'approved');
 await call('close',winner);
 assert.equal((await call('claim',{...host,lease:crypto.randomUUID()})).code,200);
});

test('one managed entry returns a role without conflicts or lease changes for a returning guest',async()=>{
 const {call,db,time}=environment();
 assert.deepEqual(await call('enter',{...host,hasCopy:true}),{code:200,result:{mode:'wait'}});
 await call('open',host);
 await call('request',guest);await call('decide',{...host,attempt:a,accept:true});
 await call('offer',{...host,attempt:a,code:offer});await call('answer',{...guest,code:answer});
 await call('complete',{...host,attempt:a});
 const contender={key:guest.key,lease:b,hasCopy:true};
 const r=await call('enter',contender);
 assert.deepEqual(r,{code:200,result:{mode:'join'}});
 assert.equal(db.prepare('SELECT lease FROM lobby_rooms').get().lease,lease);
 assert.equal((await call('enter',{...host,lease:a,hasCopy:true})).result.mode,'busy');
 assert.equal((await call('enter',{...contender,key:'d'.repeat(64)})).code,403);
 db.prepare('INSERT INTO creator_room_controls(room_id,account,paused,changed) VALUES(?,?,1,1)').run(room,'owner');
 assert.equal((await call('enter',contender)).result.mode,'paused');
 db.prepare('UPDATE creator_room_controls SET paused=0 WHERE room_id=?').run(room);
 time(24001);
 assert.equal((await call('enter',{...contender,hasCopy:false})).result.mode,'wait');
 const results=await Promise.all([
  call('enter',{...host,lease:a,hasCopy:true}),call('enter',contender)
 ]);
 assert.ok(results.every(x=>x.code===200));
 assert.deepEqual(results.map(x=>x.result.mode).sort(),['host','join']);
 assert.ok([a,b].includes(db.prepare('SELECT lease FROM lobby_rooms').get().lease));
});

test('enter leaves a deleted room retired and a role cannot be claimed from another account',async()=>{
 const {call,db}=environment();
 await call('open',host);
 assert.equal((await call('enter',{...host,hasCopy:true},'other')).result.mode,'wait');
 db.prepare('UPDATE lobby_rooms SET deleted_ms=1,until_ms=0 WHERE id=?').run(room);
 assert.equal((await call('enter',{...host,hasCopy:true})).code,410);
});
