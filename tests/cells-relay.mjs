import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';
import {cellRelay,cellInvite} from '../dist/cells/cells-relay.mjs';
import {createCellNode,P01,P03} from '../dist/cells/cells-node.mjs';
const {default:site}=await import('../dist/server/index.js');
const origin='https://orbita.test',key=()=>randomBytes(32).toString('hex');
function fixture(){
 const {db,adapter}=localDatabase();
 const api=(data,{account='owner',source=origin}={})=>site.fetch(new Request(origin+'/api/cells',{
  method:'POST',headers:{origin:source,'content-type':'application/json',...(account?{'oai-authenticated-user-id':account}:{})},body:JSON.stringify(data),
 }),{DB:adapter});
 return {api,db};
}
test('Internet invitation admits only two browsers in the authorized Site audience',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),a=key(),b=key(),invite=key();
 assert.equal((await api({op:'create',id,key:a,invite},{account:null})).status,401);
 assert.equal((await api({op:'create',id,key:a,invite},{source:'https://elsewhere.test'})).status,403);
 assert.equal((await api({op:'create',id,key:a,invite})).status,200);
 assert.equal((await api({op:'join',id,key:b,invite:key()},{account:'other'})).status,404);
 assert.equal((await api({op:'join',id,key:b,invite})).status,200);
 assert.equal((await api({op:'join',id,key:key(),invite})).status,404);
 assert.equal((await api({op:'sync',id,key:key()})).status,403);
 assert.equal((await api({op:'sync',id,key:a,rev:1,mail:{ack:0,frames:[{n:1,message:{session:id,side:'B'}}]}})).status,400);
 assert.equal((await api({op:'sync',id,key:a,rev:1,mail:{ack:0,frames:[]}})).status,200);
 assert.notEqual(db.prepare('SELECT invite_key FROM cells_relay').get().invite_key,invite);
 db.exec('UPDATE cells_relay SET expires=0');
 assert.equal((await api({op:'sync',id,key:a})).status,410);
});
test('two independent clients fly and transfer through the Site Worker mailboxes',async()=>{
 const {api}=fixture();let A,B;
 const transport=(getNode)=>cellRelay({onOpen:send=>getNode().attach(send),onMessage:m=>getNode().receive(m),
  onClose:()=>getNode().detach(),onStatus:()=>{},openLocal:()=>null,request:(_url,r)=>api(JSON.parse(r.body))});
 const a=transport(()=>A),b=transport(()=>B);
 const result=await a.create(origin+'/arena.html?modo=celdas'),iv=cellInvite(result.href);
 assert.equal(new URL(result.href).search,'?modo=celdas');
 assert.equal(cellInvite(origin+'/arena.html?modo=celdas#vuelo=broken'),null);
 A=createCellNode({side:'A',session:iv.id,instance:crypto.randomUUID(),playable:true});
 B=createCellNode({side:'B',session:iv.id,instance:crypto.randomUUID(),playable:true});
 const until=async predicate=>{
  const end=Date.now()+9500;
  while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,30));
  assert.ok(predicate());
 };
 const reader=setInterval(()=>{A.step();B.step();},40);
 try{
  result.begin();const begin=await b.join(iv.id,iv.invite);begin();
  await until(()=>A.inspect().ready&&B.inspect().ready);
  assert.ok(A.begin());
  assert.ok(A.input({kind:'waypoint',x:1800,y:582}));
  await until(()=>A.inspect().commitAck&&B.inspect().hits===1);
  assert.ok(A.input({kind:'waypoint',x:2040,y:582}));
  await until(()=>A.world().sectors[1].pilots[P01].x>1990);
  assert.equal(A.world().sectors[1].pilots[P01].hp,80);
  assert.equal(B.inspect().hits,1);
 }finally{clearInterval(reader);a.close();b.close();}
});

test('two local tabs exchange flight messages immediately without waiting for the HTTP relay',async()=>{
 const {api}=fixture(),routes=new Set();
 let A,B,blockHttp=false;
 const transport=(node)=>cellRelay({
  onOpen:send=>node().attach(send),onMessage:m=>node().receive(m),onClose:()=>node().detach(),
  onPath:path=>routes.add(path),onStatus:()=>{},
  request:(_url,r)=>{if(blockHttp)throw new Error('offline');return api(JSON.parse(r.body));},
 });
 const a=transport(()=>A),b=transport(()=>B);
 const room=await a.create(origin+'/arena.html?modo=celdas'),iv=cellInvite(room.href);
 A=createCellNode({side:'A',session:iv.id,instance:crypto.randomUUID(),playable:true});
 B=createCellNode({side:'B',session:iv.id,instance:crypto.randomUUID(),playable:true});
 const until=async predicate=>{
  const end=Date.now()+8500;
  while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,25));
  assert.ok(predicate());
 };
 const timer=setInterval(()=>{A.step();B.step();},35);
 try{
  room.begin();const begin=await b.join(iv.id,iv.invite);begin();
  await until(()=>A.inspect().ready&&B.inspect().ready&&routes.has('local'));
  blockHttp=true;
  assert.ok(A.begin());assert.ok(A.input({kind:'waypoint',x:1800,y:582}));
  await until(()=>A.inspect().commitAck&&B.inspect().hits===1);
  assert.ok(A.input({kind:'waypoint',x:2040,y:582}));
  await until(()=>A.world().sectors[1].pilots[P01].x>1990);
  assert.ok(A.inspect().latency<140);
  assert.equal(B.inspect().hits,1);
 }finally{clearInterval(timer);a.close();b.close();}
});

// Always exercise the real Worker plus the exact runtime transport. Inject
// packet delivery under the regular suite; an optional native engine also
// exercises SDP, ICE, SCTP, real DataChannel delivery and disconnect.
import {openCellDirect} from '../dist/cells/cells-direct.mjs';
async function directFlight(makeDirect){
 const {api}=fixture();let A,B,directOnly=false,relayed=0,signals=new Set(),offset=0;
 const paths={A:'internet',B:'internet'},direct={};
 let checkpointB=null,afterReload=false,firstSync=null;
 const guestSignals=[];
 const make=(side,node)=>cellRelay({
  onOpen:send=>node().attach(send),onMessage:m=>node().receive(m),onClose:()=>node().detach(),
  onPath:mode=>{paths[side]=mode;},onStatus:()=>{},openLocal:()=>null,
  clock:()=>Date.now()+offset,openDirect:opts=>(direct[side]=makeDirect(opts)),
  checkpoint:seat=>{if(side==='B')checkpointB=structuredClone({seat,node:node().save()});return true;},
  request:(_url,r)=>{
   const payload=JSON.parse(r.body);
   if(afterReload&&side==='B'&&payload.op==='sync'){
    firstSync??=payload;
    if(payload.mail?.signal)guestSignals.push(payload.mail.signal.gen);
   }
   if(payload.mail?.signal)signals.add(payload.mail.signal.type);
   if(directOnly)relayed+=(payload.mail?.frames?.length??0)+(payload.mail?.telemetry?.length??0);
   return api(payload);
  }
 });
 const a=make('A',()=>A);let b=make('B',()=>B);
 const room=await a.create(origin+'/arena.html?modo=celdas'),iv=cellInvite(room.href);
 A=createCellNode({side:'A',session:iv.id,instance:crypto.randomUUID(),playable:true});
 const guestInstance=crypto.randomUUID();
 B=createCellNode({side:'B',session:iv.id,instance:guestInstance,playable:true});
 const until=async predicate=>{
  const end=Date.now()+12000;
  while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,25));
  assert.ok(predicate());
 };
 const frame=setInterval(()=>{A.step();B.step();},35);
 try{
  room.begin();const begin=await b.join(iv.id,iv.invite);begin();
  await until(()=>A.inspect().ready&&B.inspect().ready&&paths.A==='rtc'&&paths.B==='rtc');
  assert.deepEqual([...signals].sort(),['answer','offer']);
  directOnly=true;
  assert.ok(A.begin());assert.ok(A.input({kind:'waypoint',x:1800,y:582}));
  await until(()=>B.inspect().run);
  assert.ok(B.input({kind:'waypoint',x:1430,y:420}));
  await until(()=>A.inspect().commitAck&&B.inspect().hits===1&&B.inspect().guest.owner==='A');
  assert.ok(A.input({kind:'waypoint',x:2070,y:582}));
  await until(()=>A.world().sectors[1].pilots[P01].x>2010);
  assert.ok(A.input({kind:'waypoint',x:1430,y:582}));
  assert.ok(B.input({kind:'waypoint',x:1900,y:420}));
  await until(()=>A.inspect().epoch===2&&A.inspect().owns&&A.world().sectors[1].pilots[P01].x<1460&&B.inspect().guest.owns&&B.world().sectors[1].pilots[P03].x>1860);
  assert.ok(A.input({kind:'waypoint',x:1900,y:582}));
  await until(()=>A.inspect().epoch===3&&B.inspect().owns&&A.inspect().current==='B');
  assert.equal(relayed,0,'no flight frames go through the Site while RTC is working');
  directOnly=false;
  direct.A.close();direct.B.close();
  await until(()=>paths.A==='internet'&&paths.B==='internet');
  assert.ok(A.input({kind:'waypoint',x:2270,y:582}));
  await until(()=>A.world().sectors[1].pilots[P01].x>2210);
  assert.equal(B.inspect().hits,1,'falling back cannot apply the impact twice');
  offset+=8000;
  await until(()=>paths.A==='rtc'&&paths.B==='rtc');
  assert.ok(A.input({kind:'waypoint',x:2400,y:582}));
  await until(()=>A.world().sectors[1].pilots[P01].x>2350);
  assert.equal(B.inspect().hits,1,'direct recovery cannot apply the impact twice');
  // A stays open. B restores one checkpoint after a single browser lifecycle.
  // Do not advance the simulated negotiation clock this time.
  b.close({leave:true});
  const restored=checkpointB;
  assert.ok(restored.seat.iceGen);
  afterReload=true;paths.B='internet';
  B=createCellNode({side:'B',session:iv.id,instance:guestInstance,playable:true,restore:restored.node});
  b=make('B',()=>B);
  const resume=await b.resumeSaved(restored.seat);resume();
  await until(()=>firstSync!==null);
  assert.ok(firstSync.mail.requestIce,'the very first sync asks for a fresh ICE generation');
  await until(()=>paths.B==='rtc'&&paths.A==='rtc'&&B.inspect().ready);
  assert.ok(guestSignals.length>0&&guestSignals.every(gen=>gen!==restored.seat.iceGen),'B never re-answers the old offer');
  assert.ok(B.input({kind:'waypoint',x:2030,y:420}));
  await until(()=>A.world().sectors[1].pilots[P03]?.x>2000);
  assert.equal(B.inspect().hits,1,'no action was duplicated by reload');
 }finally{clearInterval(frame);a.close();b.close();}
}
test('prefer direct transport and use HTTPS again after closing it',()=>directFlight((()=>{
 const peers={};
 function make(opts){
  const side=opts.role;
  let closed=false,connected=false;
  const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const other=()=>peers[side==='A'?'B':'A'];
  const link={receive:opts.onMail,connect(){
   if(connected||closed)return;connected=true;
   opts.onChannel(m=>{
    if(closed)return false;
    const copy=structuredClone(m);queueMicrotask(()=>{if(!closed)other()?.receive(copy);});return true;
   });
  },remote(d){
   if(side==='B'&&d.type==='offer')opts.publish({type:'answer',sdp});
   if(side==='A'&&d.type==='answer'){link.connect();other().connect();}
  },close(){if(closed)return;closed=true;opts.onLoss();}};
  peers[side]=link;
  if(side==='A')opts.publish({type:'offer',sdp});
  return link;
 }
 return make;
})()));
test('native WebRTC actually carries the crossing without HTTP flight frames', {skip:!process.env.ORBITA_TEST_WRTC}, async()=>{
 const mod=await import(process.env.ORBITA_TEST_WRTC);
 const WebRTC=mod.default??mod;
 await directFlight(opts=>openCellDirect({...opts,newPeer:()=>new WebRTC.RTCPeerConnection({iceServers:[],iceAdditionalHostAddresses:['127.0.0.1'],iceUseIpv6:false})}));
});

test('only active flights count toward the cap and leaving preserves the other seat',async()=>{
 const {api,db}=fixture(),make=()=>({id:crypto.randomUUID(),key:key(),invite:key()});
 const active=Array.from({length:8},make);
 const create=f=>api({op:'create',...f});
 for(const f of active)assert.equal((await create(f)).status,200);
 const next=make();
 assert.equal((await create(next)).status,409);
 const [abandoned,pair,closed]=active,b=key(),empty={ack:0,frames:[]};
 assert.equal((await api({op:'join',id:pair.id,key:b,invite:pair.invite})).status,200);
 assert.equal((await api({op:'leave',id:pair.id,key:pair.key,rev:8})).status,200);
 assert.equal((await create(next)).status,409,'the other pilot is still active');
 assert.equal((await api({op:'leave',id:closed.id,key:key(),rev:1})).status,403);
 assert.equal((await api({op:'leave',id:closed.id,key:closed.key,rev:2})).status,200);
 assert.equal((await api({op:'sync',id:closed.id,key:closed.key,rev:1,mail:empty})).status,200);
 assert.equal(db.prepare('SELECT a_ms FROM cells_relay WHERE id=?').get(closed.id).a_ms,0);
 assert.equal((await create(next)).status,200,'one closed tab freed a seat immediately');
 db.prepare('UPDATE cells_relay SET a_ms=? WHERE id=?').run(Date.now()-121000,abandoned.id);
 assert.equal((await create(make())).status,200,'abandoned flights expire from the count');
 assert.ok(db.prepare('SELECT expires FROM cells_relay WHERE id=?').get(abandoned.id).expires>Date.now());
 assert.equal((await api({op:'sync',id:pair.id,key:b,rev:2,mail:empty})).status,200);
});

test('a different authorized Site account cannot send or read flight messages until the host admits it',async()=>{
 const {api}=fixture(),id=crypto.randomUUID(),a=key(),b=key(),invite=key(),mail={ack:0,frames:[]};
 assert.equal((await api({op:'create',id,key:a,invite})).status,200);
 const j=await api({op:'join',id,key:b,invite},{account:'friend-123456789'});
 assert.equal((await j.json()).status,'pending');
 assert.equal((await api({op:'sync',id,key:b,rev:1,mail},{account:'friend-123456789'})).status,403);
 const {pending}=await (await api({op:'sync',id,key:a,rev:1,mail})).json();
 assert.equal(pending.accountHint,'23456789');
 assert.equal((await api({op:'decide',id,key:b,request:pending.id,approve:true},{account:'friend-123456789'})).status,403);
 assert.equal((await api({op:'decide',id,key:a,request:pending.id,approve:true})).status,200);
 assert.equal((await (await api({op:'join-status',id,key:b},{account:'friend-123456789'})).json()).status,'approved');
 assert.equal((await api({op:'sync',id,key:b,rev:1,mail},{account:'friend-123456789'})).status,200);
 assert.equal((await api({op:'resume',id,key:b},{account:'wrong-account'})).status,403);
 assert.equal((await api({op:'join',id,key:key(),invite},{account:'other'})).status,404);
});

test('reopening a closed tab during handoff restores the same seat and completes one transfer',async()=>{
 const {api}=fixture();let A,B,saved,stopDelivery=false;
 const ia=crypto.randomUUID(),ib=crypto.randomUUID();
 const make=(who,node)=>cellRelay({
  onOpen:send=>node().attach(send),onMessage:m=>node().receive(m),onClose:()=>node().detach(),
  onStatus:()=>{},openLocal:()=>null,openDirect:()=>null,
  checkpoint:seat=>{if(who==='A')saved=structuredClone({seat,node:node().save()});return true;},
  request:(_url,r)=>{
   const body=JSON.parse(r.body);
   if(who==='B'&&stopDelivery&&body.op==='sync')throw Error('Controlled network pause');
   return api(body);
  }
 });
 let a=make('A',()=>A);const b=make('B',()=>B);
 const room=await a.create(origin+'/arena.html?modo=celdas'),iv=cellInvite(room.href);
 A=createCellNode({side:'A',session:iv.id,instance:ia,playable:true});
 B=createCellNode({side:'B',session:iv.id,instance:ib,playable:true});
 const frame=setInterval(()=>{A?.step();B.step();},40);
 const until=async f=>{
  const end=Date.now()+11000;
  while(!f()&&Date.now()<end)await new Promise(r=>setTimeout(r,20));
  assert.ok(f());
 };
 try{
  room.begin();const join=await b.join(iv.id,iv.invite);join();
  await until(()=>A.inspect().ready&&B.inspect().ready);
  assert.ok(A.begin());await until(()=>A.inspect().peerPrepared&&B.inspect().stage==='prepared');
  stopDelivery=true;
  assert.ok(A.input({kind:'waypoint',x:1880,y:582}));
  await until(()=>A.inspect().stage==='transit');
  a.close({leave:true});A=null;
  assert.equal(saved.node.stage,'transit');
  assert.equal(Object.hasOwn(saved.node.pilots,P01),false);
  assert.equal(B.inspect().owns,false);
  const restored=saved;
  A=createCellNode({side:'A',session:iv.id,instance:ia,playable:true,restore:restored.node});
  a=make('A',()=>A);
  const resume=await a.resumeSaved(restored.seat);resume();stopDelivery=false;
  await until(()=>A.inspect().current==='B'&&B.inspect().hits===1&&B.inspect().owns);
  assert.ok(A.input({kind:'waypoint',x:1990,y:582}));
  await until(()=>A.world().sectors[1].pilots[P01].x>1960);
  assert.equal(A.inspect().owns,false);
  assert.equal(B.inspect().hits,1);
 }finally{clearInterval(frame);a.close();b.close();}
});

test('explicit exit hides a ship, supports re-entry, and a later silent disconnect transfers authority back',async()=>{
 const {api,db}=fixture();let A,B,saved;
 const ia=crypto.randomUUID(),ib=crypto.randomUUID();
 const make=(who,node)=>cellRelay({
  onOpen:send=>node().attach(send),onMessage:m=>node().receive(m),onClose:()=>node().detach(),
  onStatus:()=>{},openLocal:()=>null,openDirect:()=>null,
  authority:{canContinue:()=>node().canContinue(),receive:v=>node().authority(v)},
  checkpoint:seat=>{if(who==='A')saved=structuredClone({seat,node:node().save()});return true;},
  request:(_url,r)=>api(JSON.parse(r.body)),
 });
 let a=make('A',()=>A);const b=make('B',()=>B);
 const room=await a.create(origin+'/arena.html?modo=celdas'),iv=cellInvite(room.href);
 A=createCellNode({side:'A',session:iv.id,instance:ia,playable:true,managed:true});
 B=createCellNode({side:'B',session:iv.id,instance:ib,playable:true,managed:true});
 const frame=setInterval(()=>{A?.step();B.step();},40);
 const until=async f=>{
  const end=Date.now()+12000;
  while(!f()&&Date.now()<end)await new Promise(r=>setTimeout(r,25));
  assert.ok(f());
 };
 const ship=(node,id)=>node.world().sectors[1].pilots[id];
 try{
  room.begin();const join=await b.join(iv.id,iv.invite);join();
  await until(()=>A.inspect().ready&&B.inspect().ready&&A.inspect().leaseOK&&B.inspect().leaseOK);
  assert.ok(A.begin());await until(()=>B.inspect().run);
  assert.ok(A.input({kind:'waypoint',x:1820,y:582}));
  assert.ok(B.input({kind:'waypoint',x:1430,y:420}));
  await until(()=>A.inspect().current==='B'&&B.inspect().hits===1&&B.inspect().guest.owner==='A'&&
   db.prepare('SELECT flight_armed FROM cells_relay WHERE id=?').get(iv.id).flight_armed===1);
  assert.equal(db.prepare('SELECT authority_epoch FROM cells_relay WHERE id=?').get(iv.id).authority_epoch,0,
   'both seats present: using only the HTTP backup does not elect a solo simulator');
  const originalLife=ship(B,P03).life;
  await a.close({leave:true});A=null;
  await until(()=>B.inspect().solo?.side==='B'&&!B.visibleWorld().sectors[1].pilots[P01]);
  await until(()=>ship(B,P03).x<1460);
  assert.ok(B.input({kind:'waypoint',x:1220,y:420}));
  await until(()=>ship(B,P03).x<1260);
  assert.equal(ship(B,P03).life,originalLife);
  assert.equal(ship(B,P01).hp,80);
  const parked={x:ship(B,P01).x,y:ship(B,P01).y,life:ship(B,P01).life};
  const restored=saved;
  A=createCellNode({side:'A',session:iv.id,instance:ia,playable:true,managed:true,restore:restored.node});
  a=make('A',()=>A);
  const begin=await a.resumeSaved(restored.seat);begin();
  await until(()=>A.inspect().solo?.side==='B'&&A.inspect().ready&&ship(A,P03)?.x<1260);
  assert.equal(A.inspect().owns,false);
  await until(()=>Boolean(B.visibleWorld().sectors[1].pilots[P01]));
  const reentered=B.visibleWorld().sectors[1].pilots[P01];
  assert.deepEqual({x:reentered.x,y:reentered.y,life:reentered.life},parked);
  assert.equal(Object.keys(B.visibleWorld().sectors[1].pilots).length,4);
  assert.ok(A.input({kind:'waypoint',x:2050,y:582}));
  await until(()=>ship(A,P01).x>2000&&ship(B,P01).x>2000);
  assert.equal(ship(A,P01).hp,80);
  assert.equal(A.inspect().hits,1);
  assert.equal(B.inspect().hits,1);
  const peerHP=ship(A,P03).hp;
  // Simulate process death: no leave notice, heartbeat just expires.
  b.close();
  await until(()=>A.inspect().solo?.side==='A'&&!A.visibleWorld().sectors[1].pilots[P03]);
  assert.equal(ship(A,P03).hp,peerHP);
  assert.ok(A.input({kind:'waypoint',x:2200,y:582}));
  await until(()=>ship(A,P01).x>2170);
  assert.equal(A.inspect().hits,1);
 }finally{clearInterval(frame);a.close();b.close();}
});

test('a silent peer expires before the server elects a single surviving simulator',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),a=key(),b=key(),invite=key(),mail={ack:0,frames:[]};
 const sync=async(key,rev,canContinue=true)=>(await api({op:'sync',id,key,rev,mail,authority:1,canContinue})).json();
 assert.equal((await api({op:'create',id,key:a,invite})).status,200);
 assert.equal((await api({op:'join',id,key:b,invite})).status,200);
 assert.equal((await sync(a,1)).authority.solo,null);
 assert.equal((await sync(b,1)).authority.solo,null);
 db.prepare('UPDATE cells_relay SET a_ms=? WHERE id=?').run(Date.now()-6100,id);
 assert.equal((await sync(b,2,false)).authority.solo,null,'a node without a replicated world cannot claim it');
 assert.deepEqual((({epoch,solo})=>({epoch,solo}))((await sync(b,3)).authority),{epoch:1,solo:'B'});
 assert.deepEqual((({epoch,solo})=>({epoch,solo}))((await sync(a,4)).authority),{epoch:1,solo:'B'});
});

test('an authenticated live seat extends its flight past the original deadline, but stale and expired seats cannot renew it',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),a=key(),b=key(),invite=key();
 const mail={ack:0,frames:[]},sync=(key,rev)=>api({op:'sync',id,key,rev,mail,authority:1,canContinue:true});
 await api({op:'create',id,key:a,invite});await api({op:'join',id,key:b,invite});
 const soon=Date.now()+30000;
 db.prepare('UPDATE cells_relay SET expires=?,a_ms=0,b_ms=0,a_rev=10,b_rev=10 WHERE id=?').run(soon,id);
 const stale=await (await sync(a,9)).json();
 assert.equal(stale.expires,soon,'an old poll cannot extend the idle deadline');
 const fresh=await (await sync(b,11)).json();
 assert.ok(fresh.expires>Date.now()+47*3600000,'a paired flight stays resumable overnight');
 assert.ok(fresh.expires<=Date.now()+48*3600000,'the retention window is bounded');
 assert.equal((await (await api({op:'resume',id,key:a})).json()).expires,fresh.expires);
 assert.equal((await api({op:'leave',id,key:b,rev:12})).status,200);
 assert.equal(db.prepare('SELECT expires FROM cells_relay WHERE id=?').get(id).expires,fresh.expires,'leaving does not extend the room');
 db.prepare('UPDATE cells_relay SET expires=? WHERE id=?').run(Date.now()-1,id);
 assert.equal((await sync(a,13)).status,410,'old invitations are never revived');
});

test('renewed server deadlines reach local checkpoints; a true expiry resets the connector and permits a new flight',async()=>{
 const {api,db}=fixture();
 let saved,expiry,opened=false;
 const relay=cellRelay({openDirect:()=>null,openLocal:()=>null,onOpen:()=>{opened=true;},onMessage:()=>{},
  onClose:()=>{},onStatus:()=>{},onExpired:reason=>{expiry=reason;},
  checkpoint:seat=>{saved=structuredClone(seat);return true;},request:(_u,r)=>api(JSON.parse(r.body)),
 });
 const until=async predicate=>{
  const end=Date.now()+6000;
  while(!predicate()&&Date.now()<end)await new Promise(r=>setTimeout(r,30));
  assert.ok(predicate());
 };
 try{
  const flight=await relay.create(origin+'/arena.html?modo=celdas');
  const j=cellInvite(flight.href);
  await api({op:'join',id:j.id,key:key(),invite:j.invite});
  const initial=Date.now()+30000;
  db.prepare('UPDATE cells_relay SET expires=?,a_ms=0 WHERE id=?').run(initial,j.id);
  flight.begin();
  await until(()=>opened);relay.save();
  assert.ok(saved.expires>initial+3500000);
  db.prepare('UPDATE cells_relay SET expires=0 WHERE id=?').run(j.id);
  await until(()=>!!expiry);
  assert.equal(expiry.id,j.id);
  assert.match(expiry.message,/venció/);
  const next=await relay.create(origin+'/arena.html?modo=celdas');
  assert.notEqual(next.id,j.id);
 }finally{relay.close();}
});
