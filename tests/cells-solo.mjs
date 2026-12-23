import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localDatabase} from './lobby-db.mjs';
import {cellRelay,cellInvite} from '../dist/cells/cells-relay.mjs';
import {createCellNode,P01,P03} from '../dist/cells/cells-node.mjs';
import {creditsOf} from '../dist/cells/ships/economy.mjs';
const {default:site}=await import('../dist/server/index.js');
const fit={profile:'vigia',weapon:'heavy'};
const visible=(n,id)=>n.visibleWorld().sectors[1].pilots[id];

test('a solo pilot receives both sectors, kills a real NPC, extracts and buys without a peer',()=>{
 let t=10000;
 const config={side:'A',session:crypto.randomUUID(),instance:crypto.randomUUID(),
  clock:()=>t,playable:true,managed:true,combat:true,loadout:fit};
 let A=createCellNode(config);
 const grant=()=>A.authority({epoch:1,solo:'A',peerPresent:false,until:t+6000});
 const frames=n=>{for(let i=0;i<n;i++){t+=50;grant();A.step();}};
 assert.equal(A.input({kind:'waypoint',x:1800,y:582}),false);
 grant();frames(16);
 assert.ok(A.inspect().run);
 assert.equal(A.inspect().ready,false);
 assert.deepEqual(Object.keys(A.visibleWorld().sectors[1].pilots),[P01]);
 const life=A.world().sectors[1].enemies['enemy-A'].life;
 for(let i=0;i<5;i++){
  assert.ok(A.input({kind:'fire',target:'enemy-A',life}));
  frames(22);
 }
 const own=()=>visible(A,P01);
 assert.equal(own().progress.kills,1);
 A.input({kind:'waypoint',x:own().progress.core.x,y:own().progress.core.y});
 for(let i=0;i<100&&!own().progress.core.carried;i++)frames(1);
 assert.ok(own().progress.core.carried);
 A.input({kind:'waypoint',x:1870,y:630});frames(136);
 assert.ok(own().x>1600);
 assert.ok(Object.values(A.world().sectors[1].enemies).some(d=>d.cell==='B'));
 A.input({kind:'dock'});frames(105);
 assert.equal(creditsOf(own()),50);
 assert.ok(A.input({kind:'purchase-shield'}));
 assert.equal(own().fit.shieldModule,'reinforced');
 const saved=JSON.parse(JSON.stringify(A.save()));
 A=createCellNode({...config,restore:saved});grant();frames(5);
 assert.equal(own().progress.delivered,1);
 assert.equal(own().fit.shieldModule,'reinforced');
 assert.equal(creditsOf(own()),0);
 assert.equal(visible(A,P03),undefined);
 assert.equal(A.inspect().run,true);
});

test('real Worker grants a solo lease, saves and resumes before pairing, admits a late guest to the same run, and transfers after exit',async()=>{
 const {db,adapter}=localDatabase(),origin='https://orbita.test';
 const api=payload=>site.fetch(new Request(origin+'/api/cells',{method:'POST',headers:{
  origin,'content-type':'application/json','oai-authenticated-user-id':'owner'},body:JSON.stringify(payload)}),{DB:adapter});
 const instances={A:crypto.randomUUID(),B:crypto.randomUUID()};
 let A,B,savedA;
 const held=new Set();
 const lock=async(id,role)=>{
  const seat=id+':'+role;
  if(held.has(seat))throw Error('Duplicate seat');
  held.add(seat);return ()=>held.delete(seat);
 };
 const connect=(side,get)=>cellRelay({lock,openDirect:()=>null,openLocal:()=>null,onOpen:send=>get().attach(send),
  onMessage:m=>get().receive(m),onClose:()=>get().detach(),onStatus:()=>{},
  authority:{startSolo:true,canContinue:()=>get().canContinue(),receive:v=>get().authority(v)},
  checkpoint:seat=>{if(side==='A')savedA=structuredClone({seat,node:get().save()});return true;},
  request:(_u,r)=>api(JSON.parse(r.body))});
 const until=async pred=>{const end=Date.now()+12000;while(!pred()&&Date.now()<end)await new Promise(r=>setTimeout(r,25));assert.ok(pred());};
 let a=connect('A',()=>A),b=connect('B',()=>B);
 const entry=await a.create(origin+'/arena.html?modo=celdas'),iv=cellInvite(entry.href);
 const spawn=(side,restore)=>createCellNode({side,session:iv.id,instance:instances[side],
  playable:true,managed:true,combat:true,loadout:{...fit,weapon:side==='A'?'heavy':'laser'},restore});
 A=spawn('A');
 const timer=setInterval(()=>{A?.step();B?.step();},40);
 try{
  entry.begin();await until(()=>A.inspect().run&&A.inspect().leaseOK);
  assert.equal(A.inspect().solo.side,'A');
  assert.equal(A.inspect().connected,false);
  assert.equal(visible(A,P03),undefined);
  assert.ok(db.prepare('SELECT expires FROM cells_relay WHERE id=?').get(iv.id).expires>Date.now()+47*3600000);
  assert.ok(A.input({kind:'waypoint',x:1850,y:582}));
  await until(()=>visible(A,P01).x>1800);
  const nonce=A.save().nonce;
  await a.close({leave:true});
  const checkpoint=savedA;
  A=spawn('A',checkpoint.node);a=connect('A',()=>A);
  (await a.resumeSaved(checkpoint.seat))();
  await until(()=>A.inspect().leaseOK);
  assert.equal(A.save().nonce,nonce);
  assert.ok(visible(A,P01).x>1800);
  B=spawn('B');(await b.join(iv.id,iv.invite))();
  await until(()=>B.inspect().run&&B.inspect().ready&&visible(B,P01)?.x>1800);
  assert.equal(B.save().nonce,nonce);
  assert.equal(visible(A,P03).fit.weapon,'laser');
  assert.equal(visible(B,P03).fit.weapon,'laser');
  assert.equal(creditsOf(visible(B,P03)),0);
  assert.ok(B.input({kind:'waypoint',x:1910,y:450}));
  await until(()=>visible(B,P03)?.y<470&&visible(A,P03)?.y<470);
  const guestLife=visible(A,P03).life;
  await a.close({leave:true});A=null;
  await until(()=>B.inspect().solo?.side==='B'&&B.inspect().leaseOK&&!visible(B,P01));
  assert.equal(visible(B,P03).life,guestLife);
  assert.ok(B.input({kind:'waypoint',x:1450,y:450}));
  await until(()=>visible(B,P03).x<1500);
 }finally{clearInterval(timer);a.close();b.close();}
});
