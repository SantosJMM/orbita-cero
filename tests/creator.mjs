import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';
import {connectLab} from '../dist/lab-room.js';
import {viewOf} from '../dist/world.js';
const {default:site}=await import('../dist/server/index.js');
const fake='1'.repeat(64),verifier=createHash('sha256').update(fake).digest('hex');
const room='96c202f0-3a2c-434b-b53d-73ae718c5aec',lease='74ed991a-c74a-4ec9-a2f9-df91bc776abe';
const a='a59d2c3d-8746-4ab9-a54e-7c9db4412895';
const host={room,key:'a'.repeat(64),lease},guest={room,key:'b'.repeat(64),attempt:a};
const normalize=v=>v?.split(';')[0]??'';
function sandbox(){
 const {db,adapter}=localDatabase();const env={DB:adapter,OC_CREATOR_ACCESS_HASH:verifier};
 async function call(path,body,{cookie='',account='owner',origin='https://orbita.test',method='POST'}={}){
  const headers={origin,'content-type':'application/json',cookie};
  if(account)headers['oai-authenticated-user-id']=account;
  const r=await site.fetch(new Request('https://orbita.test/api/'+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body)}),env);
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};
 }
 return {db,env,call};
}
test('creator requires its own key with same-origin, authenticated, host-only cookie sessions',async()=>{
 const {db,env,call}=sandbox();
 assert.deepEqual((await call('creator',{op:'session'})).body,{authorized:false,configured:true});
 assert.equal((await call('creator',{op:'overview'})).status,403);
 assert.equal((await call('creator',{op:'login',key:fake},{account:null})).status,401);
 assert.equal((await call('creator',{op:'login',key:fake},{origin:'https://elsewhere.test'})).status,403);
 assert.equal((await call('creator',{op:'login',key:'2'.repeat(64)})).status,403);
 const r=await call('creator',{op:'login',key:fake});
 assert.match(r.cookie,/^__Host-oc-creator=[0-9a-f]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800$/);
 assert.equal(r.body.authorized,true);
 const cookie=normalize(r.cookie);
 assert.notEqual(db.prepare('SELECT digest FROM creator_sessions').get().digest,cookie.split('=')[1]);
 assert.equal((await call('creator',{op:'overview'},{cookie,account:'other'})).status,403);
 assert.equal((await call('creator',{op:'overview'},{cookie:cookie+'; '+cookie})).status,403);
 assert.equal((await call('creator',{op:'overview'},{cookie})).status,200);
 db.exec('UPDATE creator_sessions SET expires=1');
 assert.equal((await call('creator',{op:'overview'},{cookie})).status,403);
 env.OC_CREATOR_ACCESS_HASH=undefined;
 assert.deepEqual((await call('creator',{op:'session'},{cookie})).body,{authorized:false,configured:false});
});
test('moderation scopes rooms to creator account, pauses new joins and preserves host heartbeat',async()=>{
 const {db,call}=sandbox();
 assert.equal((await call('lobby',{...host,op:'open'})).status,200);
 assert.equal((await call('creator',{op:'moderate',room,action:'pause'})).status,403);
 let cookie=normalize((await call('creator',{op:'login',key:fake},{account:'other'})).cookie);
 assert.equal((await call('creator',{op:'moderate',room,action:'pause'},{cookie,account:'other'})).status,404);
 cookie=normalize((await call('creator',{op:'login',key:fake})).cookie);
 assert.deepEqual((await call('creator',{op:'moderate',room,action:'pause'},{cookie})).body,{ok:true,paused:true});
 assert.equal((await call('lobby',{...guest,op:'request'})).body.error,'room-paused');
 assert.equal((await call('lobby',{...host,op:'heartbeat'})).status,200);
 const overview=(await call('creator',{op:'overview'},{cookie})).body;
 assert.equal(overview.rooms[0].paused,1);
 for(const forbidden of ['lease','owner_key','offer','answer','approved_guest','guest_key','digest','credential'])assert.ok(!JSON.stringify(overview).includes('"'+forbidden+'"'));
 assert.equal((await call('creator',{op:'moderate',room,action:'resume'},{cookie})).status,200);
 assert.equal((await call('lobby',{...guest,op:'request'})).status,200);
 assert.deepEqual(db.prepare('SELECT action FROM creator_audit WHERE account = ? AND room_id IS NOT NULL ORDER BY rowid').all('owner').map(r=>r.action),['pause','resume']);
});
test('closing all creator sessions does not close the existing game or allow session reuse',async()=>{
 const {call}=sandbox();
 await call('lobby',{...host,op:'open'});
 const one=normalize((await call('creator',{op:'login',key:fake})).cookie);
 const two=normalize((await call('creator',{op:'login',key:fake})).cookie);
 assert.equal((await call('creator',{op:'logout-all'},{cookie:one})).status,200);
 assert.equal((await call('creator',{op:'overview'},{cookie:two})).status,403);
 assert.equal((await call('lobby',{...host,op:'heartbeat'})).status,200);
});
test('lab drives real flight rules with synthetic rewards plus reset, without a room or any storage dependency',()=>{
 let t=1000000,state,tick,stopped=false,currency;
 const lab=connectLab({id:room,clock:()=>t,timers:{every(fn){tick=fn;return 1;},clear(){stopped=true;}},
  onState:s=>state=s,onCredits:n=>currency=n});
 assert.equal(lab.reset('rescue'),true);
 assert.equal(viewOf(state,room).pilots[room].hp,18);
 assert.ok(lab.addCredits());
 assert.equal(currency,500);
 lab.reset('extract');
 assert.equal(currency,0);
 assert.equal(viewOf(state,room).cores[0].carrier,room);
 assert.ok(lab.input({kind:'dock'}));
 for(let i=0;i<100;i++){t+=50;tick();}
 assert.equal(viewOf(state,room).deliveries,1);
 assert.equal(currency,50);
 lab.close();assert.ok(stopped);assert.equal(lab.addCredits(),false);
});

test('single cleanup previews without changing a room, then invalidates the old link and clears requests',async()=>{
 const {call,db}=sandbox();
 await call('lobby',{...host,op:'open'});
 await call('lobby',{...guest,op:'request'});
 const guestCookie=normalize((await call('creator',{op:'login',key:fake},{account:'other'})).cookie);
 assert.equal((await call('creator',{op:'cleanup-plan',scope:'one',room},{cookie:guestCookie,account:'other'})).status,404);
 assert.equal((await call('creator',{op:'cleanup-plan',scope:'one',room})).status,403);
 const cookie=normalize((await call('creator',{op:'login',key:fake})).cookie);
 const {body:plan}=await call('creator',{op:'cleanup-plan',scope:'one',room},{cookie});
 assert.deepEqual([plan.count,plan.active,plan.room],[1,1,room]);
 assert.equal((await call('lobby',{room,op:'presence'})).body.active,true);
 assert.equal((await call('creator',{op:'cleanup-commit',plan:plan.plan,phrase:'LIMPIAR'},{cookie})).status,400);
 assert.equal((await call('lobby',{...host,op:'heartbeat'})).status,200);
 const receipt=await call('creator',{op:'cleanup-commit',plan:plan.plan,phrase:'ELIMINAR'},{cookie});
 assert.deepEqual(receipt.body,{ok:true,count:1,rooms:[room]});
 assert.deepEqual((await call('lobby',{room,op:'presence'})).body,{active:false,deleted:true});
 for(const op of ['open','heartbeat','claim','transfer-status'])
  assert.equal((await call('lobby',{...host,op})).status,410);
 assert.equal((await call('lobby',{...guest,op:'request'})).status,410);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM lobby_requests').get().n,0);
 assert.deepEqual((await call('creator',{op:'overview'},{cookie})).body.rooms,[]);
 assert.equal((await call('creator',{op:'cleanup-commit',plan:plan.plan,phrase:'ELIMINAR'},{cookie})).status,409);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM creator_audit WHERE action='delete-room'").get().n,1);
});

test('bulk cleanup rejects another session, a new room or a now-active room, and leaves other accounts alone',async()=>{
 const {call,db}=sandbox();
 const generate=()=>({...host,room:crypto.randomUUID(),lease:crypto.randomUUID()});
 const first=generate(),later=generate(),separate=generate();
 await call('lobby',{...first,op:'open'});
 await call('lobby',{...first,op:'close'});
 await call('lobby',{...separate,op:'open'},{account:'another'});
 const cookie=normalize((await call('creator',{op:'login',key:fake})).cookie);
 const second=normalize((await call('creator',{op:'login',key:fake})).cookie);
 const getPlan=async()=> (await call('creator',{op:'cleanup-plan',scope:'all'},{cookie})).body;
 const confirm=async(p,cookieValue=cookie)=>
  await call('creator',{op:'cleanup-commit',plan:p.plan,phrase:'LIMPIAR'},{cookie:cookieValue});
 let p=await getPlan();
 assert.deepEqual([p.count,p.active],[1,0]);
 assert.equal((await confirm(p,second)).status,409);
 await call('lobby',{...first,op:'open'});
 assert.equal((await confirm(p)).status,409);
 p=await getPlan();assert.deepEqual([p.count,p.active],[1,1]);
 await call('lobby',{...later,op:'open'});
 assert.equal((await confirm(p)).status,409);
 p=await getPlan();assert.deepEqual([p.count,p.active],[2,2]);
 const done=await confirm(p);
 assert.equal(done.body.count,2);
 assert.deepEqual(done.body.rooms.sort(),[first.room,later.room].sort());
 assert.equal((await call('lobby',{...separate,op:'heartbeat'},{account:'another'})).status,200);
 assert.equal(db.prepare("SELECT affected FROM creator_audit WHERE action='delete-all'").get().affected,2);
});

test('hangar creation and presence do not start the world or request admission; an explicit approval enrolls the guest',async()=>{
 const {call,db}=sandbox(),owner={room,key:host.key},incoming={room,key:guest.key};
 assert.equal((await call('hangar',{...owner,op:'create'})).body.active,false);
 assert.equal((await call('hangar',{...owner,op:'create'})).body.created,true);
 assert.equal((await call('hangar',{...incoming,op:'create'})).status,403);
 assert.deepEqual((await call('lobby',{room,op:'presence'})).body,{active:false});
 assert.equal((await call('hangar',{...incoming,op:'inspect',area:'hangar'},{account:'unrelated'})).body.state,'missing');
 let seen=(await call('hangar',{...owner,op:'inspect',area:'hangar'})).body;
 assert.equal(seen.member,true);assert.equal(seen.peerOnline,false);assert.equal(seen.incoming,null);
 seen=(await call('hangar',{...incoming,op:'inspect',area:'hangar'})).body;
 assert.equal(seen.member,false);assert.equal(seen.active,false);assert.equal(seen.peerOnline,true);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM hangar_admissions').get().n,0);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM hangar_presence').get().n,1);
 assert.equal((await call('hangar',{...incoming,op:'request',name:'Piloto Hijo'})).body.requested,true);
 const lead=(await call('hangar',{...owner,op:'inspect',area:'hangar'})).body;
 assert.equal(lead.incoming.name,'Piloto Hijo');
 assert.equal((await call('hangar',{...incoming,op:'decide',request:lead.incoming.id,accept:true})).status,403);
 assert.equal((await call('hangar',{...owner,op:'decide',request:lead.incoming.id,accept:true})).body.admitted,true);
 const joined=(await call('hangar',{...incoming,op:'inspect',area:'hangar'})).body;
 assert.equal(joined.member,true);assert.equal(joined.active,false);
 assert.equal((await call('hangar',{...owner,op:'inspect',area:'hangar'})).body.peerOnline,true);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM lobby_requests').get().n,0);
 assert.equal((await call('lobby',{...host,op:'open'})).status,200);
 assert.equal((await call('lobby',{...guest,op:'request'})).status,200);
 assert.equal((await call('lobby',{...host,op:'heartbeat'})).body.request.status,'approved');
});

test('rejections and creator pause do not grant admission; deleting the room clears directory entries',async()=>{
 const {call,db}=sandbox(),o={room,key:host.key},g={room,key:guest.key},third={room,key:'c'.repeat(64)};
 await call('hangar',{...o,op:'create'});
 await call('hangar',{...o,op:'inspect',area:'flight'});
 await call('hangar',{...g,op:'request',name:'Piloto uno'});
 const previous=(await call('hangar',{...o,op:'inspect',area:'hangar'})).body.incoming;
 const blocked=(await call('hangar',{...third,op:'request',name:'Piloto dos'}));
 assert.equal(blocked.status,409);
 const cookie=normalize((await call('creator',{op:'login',key:fake})).cookie);
 await call('creator',{op:'moderate',room,action:'pause'},{cookie});
 assert.equal((await call('hangar',{...o,op:'decide',accept:true,request:previous.id})).status,409);
 assert.equal((await call('hangar',{...o,op:'decide',accept:false,request:previous.id})).body.admitted,false);
 const state=(await call('hangar',{...g,op:'inspect',area:'hangar'})).body;
 assert.equal(state.requested,'rejected');assert.equal(state.member,false);
 await call('creator',{op:'moderate',room,action:'resume'},{cookie});
 assert.equal((await call('hangar',{...third,op:'request',name:'Piloto dos'})).status,200);
 const p=(await call('creator',{op:'cleanup-plan',scope:'one',room},{cookie})).body.plan;
 assert.equal((await call('creator',{op:'cleanup-commit',plan:p,phrase:'ELIMINAR'},{cookie})).status,200);
 assert.equal((await call('hangar',{...o,op:'inspect',area:'hangar'})).body.state,'deleted');
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM hangar_presence').get().n,0);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM hangar_admissions').get().n,0);
});

test('roster counts authorized nodes, not tabs; area priority, departure and expiry are consistent',async()=>{
 const {call,db}=sandbox(),lead={room,key:host.key},wing={room,key:guest.key};
 await call('hangar',{...lead,op:'create'});
 let r=(await call('hangar',{...lead,op:'inspect',area:'hangar',name:'Marte'})).body;
 assert.deepEqual(r.nodes,[{name:'Marte',self:true,area:'hangar',coordinator:false}]);
 assert.equal(r.nodeCount,1);
 const stranger={room,key:'d'.repeat(64)};
 // A visitor may see room availability, but neither pilot names nor roster counts.
 r=(await call('hangar',{...stranger,op:'inspect',area:'hangar',name:'Colado'})).body;
 assert.equal(r.nodes,undefined);assert.equal(r.nodeCount,undefined);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM hangar_presence').get().n,1);
 await call('hangar',{...wing,op:'request',name:'Ala Dos'});
 const request=(await call('hangar',{...lead,op:'inspect'})).body.incoming.id;
 await call('hangar',{...lead,op:'decide',request,accept:true});
 await call('lobby',{...host,op:'open'});
 await call('hangar',{...wing,op:'inspect',area:'hangar',name:'Ala Dos'});
 await call('hangar',{...wing,op:'inspect',area:'flight',name:'Ala Dos'});
 await call('hangar',{...wing,op:'inspect',area:'hangar',name:'Ala Dos'});
 r=(await call('hangar',{...lead,op:'inspect',area:'hangar',name:'Marte'})).body;
 assert.equal(r.nodeCount,2);
 assert.deepEqual(r.nodes,[{name:'Marte',self:true,area:'flight',coordinator:true},{name:'Ala Dos',self:false,area:'flight',coordinator:false}]);
 const f=(await call('hangar',{...wing,op:'inspect'})).body;
 assert.equal(f.nodes.filter(x=>x.self).length,1);
 assert.equal(Object.keys(f.nodes[0]).sort().join(','),'area,coordinator,name,self');
 assert.equal((await call('hangar',{...stranger,op:'leave-flight'})).status,403);
 await call('hangar',{...wing,op:'leave-flight'});
 assert.equal((await call('hangar',{...lead,op:'inspect'})).body.nodes[1].area,'hangar');
 db.prepare("UPDATE hangar_presence SET hangar_until_ms=0 WHERE callsign=?").run('Ala Dos');
 r=(await call('hangar',{...lead,op:'inspect'})).body;
 assert.equal(r.nodeCount,1);assert.equal(r.peerOnline,false);
 await call('lobby',{...host,op:'close'});
 await call('hangar',{...lead,op:'leave-flight'});
 assert.equal((await call('hangar',{...lead,op:'inspect'})).body.nodes[0].area,'hangar');
});

test('hangar signaling is available only to enrolled peers and survives a role rotation',async()=>{
 const {call,db}=sandbox(),lead={room,key:host.key},wing={room,key:guest.key};
 await call('hangar',{...lead,op:'create'});
 assert.equal((await call('hangar',{...wing,op:'wire-read'})).status,403);
 await call('hangar',{...wing,op:'request',name:'Piloto Tablet'});
 const request=(await call('hangar',{...lead,op:'inspect'})).body.incoming.id;
 await call('hangar',{...lead,op:'decide',request,accept:true});
 const first=(await call('hangar',{...lead,op:'wire-read'})).body;
 const [offerer,answerer]=first.role==='offer'?[lead,wing]:[wing,lead];
 const token=crypto.randomUUID(),other=crypto.randomUUID();
 assert.equal((await call('hangar',{...answerer,op:'wire-offer',attempt:token,code:'OC2.offer'})).status,403);
 assert.equal((await call('hangar',{...offerer,op:'wire-offer',attempt:token,code:'OC2.offer'})).status,200);
 const received=(await call('hangar',{...answerer,op:'wire-read'})).body;
 assert.deepEqual(received,{role:'answer',attempt:token,offer:'OC2.offer',answer:null});
 assert.equal((await call('hangar',{...answerer,op:'wire-answer',attempt:other,code:'OC2.answer'})).status,409);
 assert.equal((await call('hangar',{...answerer,op:'wire-answer',attempt:token,code:'OC2.answer'})).status,200);
 const returned=(await call('hangar',{...offerer,op:'wire-read'})).body;
 assert.deepEqual(returned,{role:'offer',attempt:token,offer:null,answer:'OC2.answer'});
 assert.equal((await call('hangar',{...offerer,op:'wire-receipt',attempt:other})).status,200);
 assert.equal(db.prepare('SELECT count(*) AS n FROM hangar_wire').get().n,1);
 assert.equal((await call('hangar',{...offerer,op:'wire-receipt',attempt:token})).status,200);
 assert.equal(db.prepare('SELECT count(*) AS n FROM hangar_wire').get().n,0);
 assert.equal((await call('lobby',{...host,op:'open'})).status,200);
 assert.equal((await call('lobby',{...host,op:'transfer',nextLease:crypto.randomUUID()})).status,200);
 assert.equal((await call('hangar',{...lead,op:'wire-read'})).body.role,first.role);
});
