import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {multiTransport} from '../dist/cells/multi/transport.mjs';
import {multiURL,multiLink} from '../dist/cells/multi/identity.mjs';
import {safeInvitation,previewURL,parseFlight} from '../dist/pilot.js';
import {creditsOf} from '../dist/cells/ships/economy.mjs';
const {default:site}=await import('../dist/server/index.js');
const origin='https://orbita.test',key=()=>randomBytes(32).toString('hex');
const member=name=>({pilot:crypto.randomUUID(),key:key(),connection:crypto.randomUUID(),name,weapon:'laser'});
function fixture(){
 const {db,adapter}=localDatabase();
 const api=(p,source=origin)=>site.fetch(new Request(origin+'/api/cells-v2',{method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(p)}),{DB:adapter});
 return {db,api};
}
test('public N-pilot flight: no ChatGPT session, explicit admissions and capability isolation',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),invite=key(),a=member('Thanos'),b=member('Minini'),c=member('Tercero'),d=member('Cuarto');
 const call=(m,op,extra={})=>api({id,...m,op,...extra});
 assert.equal((await call(a,'create',{invite})).status,200);
 assert.equal((await call(b,'join',{invite:key()})).status,404);
 for(const m of [b,c,d])assert.equal((await (await call(m,'join',{invite})).json()).status,'pending');
 assert.equal((await call(b,'decide',{epoch:1,target:c.pilot,approve:true})).status,403);
 const s=await (await call(a,'sync',{epoch:1})).json();assert.equal(s.pending.length,3);
 for(const m of [b,c,d])assert.equal((await call(a,'decide',{epoch:1,target:m.pilot,approve:true})).status,200);
 const r=await (await call(c,'sync',{epoch:1})).json();assert.equal(r.members.length,4);assert.equal(r.members.filter(x=>x.online).length,4);
 assert.equal((await call({...c,key:key()},'sync')).status,403);
 assert.equal((await call(c,'sync',{epoch:1,checkpoint:{epoch:1,seq:1,world:{}}})).status,409);
 assert.notEqual(db.prepare('SELECT key_hash FROM cell_pilots WHERE id=?').get(a.pilot).key_hash,a.key);
 assert.equal((await api({id,...d,op:'sync'},'https://elsewhere.test')).status,403);
});
test('leader leaves, next authenticated capability wins epoch; former leader cannot write',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),invite=key(),a=member('A1'),b=member('B1'),c=member('C1');
 const call=(m,op,extra={})=>api({id,...m,op,...extra});
 await call(a,'create',{invite});
 for(const m of [b,c]){await call(m,'join',{invite});await call(a,'decide',{epoch:1,target:m.pilot,approve:true});}
 const state={epoch:1,seq:7,world:{pilots:{},acks:{[b.pilot]:4}}};
 assert.equal((await call(a,'sync',{epoch:1,checkpoint:state})).status,200);
 assert.equal((await call(a,'leave',{epoch:1})).status,200);
 const replies=await Promise.all([call(b,'sync',{epoch:1}),call(c,'sync',{epoch:1})]);
 const next=(await Promise.all(replies.map(x=>x.json())));
 assert.equal(next[0].epoch,2);assert.equal(next[1].epoch,2);assert.equal(next[0].leader,next[1].leader);
 assert.equal(next[0].checkpoint.seq,7);
 assert.equal((await call(a,'sync',{epoch:1,checkpoint:{...state,seq:8}})).status,409);
 assert.equal(db.prepare('SELECT seq FROM cell_flights WHERE id=?').get(id).seq,7);
});
test('shared simulation runs arbitrary pilot identities, parks and restores their own progress',()=>{
 let t=1000;const clock=()=>t,ids=Array.from({length:12},(_,i)=>({id:crypto.randomUUID(),name:'P'+i,weapon:'laser',online:true}));
 const sim=multiSimulation({instance:ids[0].id,clock});
 sim.members(ids);let world=sim.view().sectors[1];
 assert.equal(Object.keys(world.pilots).length,12);
 const id=ids[4].id,p=world.pilots[id];
 sim.input(id,{seq:1,command:{kind:'waypoint',x:2500,y:1300}});
 for(let i=0;i<50;i++){t+=50;sim.step();}
 assert.notEqual(sim.view().sectors[1].pilots[id].x,p.x);
 const saved=sim.save();const copy=multiSimulation({instance:ids[1].id,clock,restore:saved});
 copy.members(ids.map(m=>m.id===id?{...m,online:false}:m));
 assert.equal(copy.view().sectors[1].pilots[id],undefined);assert.ok(copy.save().parked[id]);
 copy.members(ids);assert.equal(copy.view().sectors[1].pilots[id].life,saved.pilots[id].life);
 assert.equal(copy.input(id,{seq:1,command:{kind:'dock'}}),false);
 assert.equal(creditsOf(copy.view().sectors[1].pilots[id]),0);
});
test('public invitation links preserve Celdas mode through hangar',()=>{
 const id=crypto.randomUUID(),href=multiURL(origin+'/',{id,invite:key()});
 assert.equal(multiLink(href).id,id);
 assert.equal(safeInvitation(href,origin+'/').href,href);
 assert.equal(parseFlight(previewURL(href).href).cells,true);
});
test('three independent transports: approval, flight, migration and independent reentry',async()=>{
 const {api}=fixture(),players=[member('Uno'),member('Dos'),member('Tres')],states=[null,null,null],saved=[null,null,null];
 const transports=players.map((m,i)=>multiTransport({direct:null,request:(_url,o)=>api(JSON.parse(o.body)),onView:w=>states[i]=w,onSave:r=>saved[i]=r}));
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const tick=setInterval(()=>transports.forEach(x=>x.tick()),50);
 async function wait(fn,timeout=10000){const end=Date.now()+timeout;while(!fn()&&Date.now()<end)await pause(40);assert.ok(fn());}
 try{
  const first=await transports[0].create({name:players[0].name,weapon:'laser'});
  await wait(()=>transports[0].info().ready);
  await Promise.all(transports.slice(1).map((x,i)=>x.join({id:first.id,invite:first.invite,name:players[i+1].name,weapon:'laser'})));
  await wait(()=>transports[0].info().pending.length===2);
  for(const m of transports[0].info().pending)await transports[0].decide(m.id,true);
  await wait(()=>states.every(s=>Object.keys(s?.sectors?.[1]?.pilots??{}).length===3));
  const guest=saved[2].pilot,before=states[2].sectors[1].pilots[guest].x;
  assert.ok(transports[2].input({kind:'waypoint',x:800,y:1400}));
  await wait(()=>Math.abs(states[2].sectors[1].pilots[guest].x-before)>10);
  await transports[0].close();
  await wait(()=>transports[1].info().epoch===2&&transports[2].info().epoch===2&&states[2]?.sectors?.[1]?.pilots?.[guest]);
  await wait(()=>Object.keys(states[2].sectors[1].pilots).length===2);
  const resume=saved[0];
  const replacement=multiTransport({direct:null,request:(_url,o)=>api(JSON.parse(o.body)),onView:w=>states[0]=w});
  transports[0]=replacement;await replacement.resume(resume);
  await wait(()=>states.every(s=>Object.keys(s?.sectors?.[1]?.pilots??{}).length===3));
 }finally{clearInterval(tick);await Promise.all(transports.map(x=>x.close()));}
});
test('50 admitted pilot identities fit in the checkpoint envelope and remain individually addressable',()=>{
 const ids=Array.from({length:50},(_,i)=>({id:crypto.randomUUID(),name:'P'+i,weapon:'laser',online:true}));
 const sim=multiSimulation({instance:ids[0].id});
 sim.members(ids);
 assert.equal(Object.keys(sim.view().sectors[1].pilots).length,50);
 assert.ok(JSON.stringify(sim.save()).length<180000);
 for(let i=0;i<ids.length;i++)assert.ok(sim.input(ids[i].id,{seq:1,command:{kind:'waypoint',x:50+i*40,y:1200}}));
 assert.equal(Object.keys(sim.save().acks).length,50);
});
test('individual shop purchase and command replay are preserved after leadership changes',()=>{
 const ids=[{id:crypto.randomUUID(),name:'A',weapon:'laser',online:true},{id:crypto.randomUUID(),name:'B',weapon:'laser',online:true},{id:crypto.randomUUID(),name:'C',weapon:'heavy',online:true}];
 const sim=multiSimulation({instance:ids[0].id});sim.members(ids);
 const snapshot=sim.save(),a=snapshot.pilots[ids[0].id];Object.assign(a,{x:1600,y:900,progress:{kills:3,delivered:3,lastLife:{A:3},core:null}});
 const leader=multiSimulation({instance:ids[1].id,restore:snapshot});leader.members(ids);
 assert.equal(creditsOf(leader.view().sectors[1].pilots[ids[0].id]),150);
 const command={seq:1,command:{kind:'purchase-module',module:'reinforced'}};
 assert.ok(leader.input(ids[0].id,command));assert.equal(creditsOf(leader.view().sectors[1].pilots[ids[0].id]),0);
 const takeover=multiSimulation({instance:ids[2].id,restore:leader.save()});takeover.members(ids);
 assert.equal(takeover.input(ids[0].id,command),false);
 assert.equal(takeover.view().sectors[1].pilots[ids[0].id].fit.shieldModule,'reinforced');
 assert.equal(takeover.view().sectors[1].pilots[ids[1].id].fit.shieldModule,undefined);
});
test('N independent peer lanes signal to the current browser simulator, then use direct messages',async()=>{
 const {api}=fixture(),states=[null,null,null],saved=[null,null,null],offers=new Map(),answers=new Map();
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const direct=options=>{
  const id=crypto.randomUUID(),record={options,other:null,closed:false};
  const makeSend=target=>packet=>{if(record.closed||target.closed)return false;queueMicrotask(()=>target.options.onMail(structuredClone(packet)));return true;};
  if(options.role==='A'){offers.set(id,record);queueMicrotask(()=>options.publish({type:'offer',sdp:id}));}
  else answers.set(id,record);
  return {async remote(description){
   if(options.role==='B'&&description.type==='offer'){
    const offer=offers.get(description.sdp);if(!offer)return;
    record.other=offer;options.publish({type:'answer',sdp:id});
   }else if(options.role==='A'&&description.type==='answer'){
    const answer=answers.get(description.sdp);if(!answer)return;record.other=answer;
    options.onChannel(makeSend(answer));
    answer.options.onChannel(packet=>{if(answer.closed||record.closed)return false;queueMicrotask(()=>options.onMail(structuredClone(packet)));return true;});
   }
  },close(){record.closed=true;options.onLoss();}};
 };
 const transports=states.map((_,i)=>multiTransport({direct,local:null,request:(_url,o)=>api(JSON.parse(o.body)),onView:w=>states[i]=w,onSave:r=>saved[i]=r}));
 const timer=setInterval(()=>transports.forEach(t=>t.tick()),50);
 async function wait(fn){const end=Date.now()+10000;while(!fn()&&Date.now()<end)await delay(40);assert.ok(fn());}
 try{
  const first=await transports[0].create({name:'Simulador',weapon:'laser'});
  await wait(()=>transports[0].info().ready);
  await Promise.all(transports.slice(1).map((t,i)=>t.join({id:first.id,invite:first.invite,name:'Piloto '+i,weapon:'laser'})));
  await wait(()=>transports[0].info().pending.length===2);
  for(const req of transports[0].info().pending)await transports[0].decide(req.id,true);
  await wait(()=>transports.every(t=>t.info().path==='Conexión directa'));
  await wait(()=>states.every(s=>Object.keys(s?.sectors?.[1]?.pilots??{}).length===3));
  assert.equal(offers.size,2);assert.equal(answers.size,2);
  const third=saved[2].pilot,p=states[1].sectors[1].pilots[third],before=p.x;
  assert.ok(transports[2].input({kind:'waypoint',x:2100,y:1100}));
  await wait(()=>Math.abs(states[1].sectors[1].pilots[third]?.x-before)>10);
 }finally{clearInterval(timer);await Promise.all(transports.map(t=>t.close()));}
});

test('creator can approve the third pilot from hangar after handing over simulation; no lease or connection mutation',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),invite=key(),a=member('Creator'),b=member('Simulator'),c=member('Third');
 const call=(m,op,extra={})=>api({id,...m,op,...extra});
 await call(a,'create',{invite});await call(b,'join',{invite});
 await call(a,'decide',{target:b.pilot,epoch:1,approve:true});
 await call(a,'sync',{epoch:1,checkpoint:{epoch:1,seq:1,world:{pilots:{},acks:{}}}});
 await call(a,'leave',{epoch:1});
 const first=await (await call(b,'sync',{epoch:1})).json();
 assert.equal(first.leader,b.pilot);
 assert.equal((await (await call(c,'join',{invite})).json()).status,'pending');
 const saved={...a,connection:crypto.randomUUID()};
 const before=db.prepare('SELECT leader,epoch,lease_until,seq FROM cell_flights WHERE id=?').get(id);
 assert.equal((await (await call(saved,'admissions')).json()).pending[0].id,c.pilot);
 assert.equal((await call({...b,connection:crypto.randomUUID()},'admission-decision',{target:c.pilot,approve:true})).status,403);
 assert.equal((await call(saved,'admission-decision',{target:c.pilot,approve:true})).status,200);
 assert.equal((await call(b,'decide',{epoch:2,target:c.pilot,approve:true})).status,409);
 assert.deepEqual(db.prepare('SELECT leader,epoch,lease_until,seq FROM cell_flights WHERE id=?').get(id),before);
 assert.equal((await (await call(c,'sync',{epoch:2})).json()).status,'approved');
});

test('pending requests stay alive while the guest waits; inactive requests expire',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),invite=key(),a=member('Creator'),b=member('Waiting'),c=member('Inactive');
 const call=(m,op,extra={})=>api({id,...m,op,...extra});
 await call(a,'create',{invite});
 for(const m of [b,c])await call(m,'join',{invite});
 const older=Date.now()-119000;
 db.prepare('UPDATE cell_pilots SET seen=? WHERE flight=? AND status=?').run(older,id,'pending');
 assert.equal((await (await call(b,'sync')).json()).status,'pending');
 assert.ok(db.prepare('SELECT seen FROM cell_pilots WHERE flight=? AND id=?').get(id,b.pilot).seen>older);
 db.prepare('UPDATE cell_pilots SET seen=? WHERE flight=? AND id=?').run(Date.now()-120100,id,c.pilot);
 assert.equal((await (await call(c,'sync')).json()).status,'expired');
 const pending=await (await call(a,'admissions')).json();
 assert.deepEqual(pending.pending.map(x=>x.id),[b.pilot]);
 assert.equal((await call(a,'admission-decision',{target:c.pilot,approve:true})).status,409);
});

test('v89 flight without creator column value keeps original creator after relay handoff',async()=>{
 const {api,db}=fixture(),id=crypto.randomUUID(),invite=key(),a=member('Original'),b=member('Peer'),c=member('Pending');
 const call=(m,op,extra={})=>api({id,...m,op,...extra});
 await call(a,'create',{invite});db.prepare('UPDATE cell_flights SET creator=NULL WHERE id=?').run(id);
 await call(b,'join',{invite});await call(a,'decide',{epoch:1,target:b.pilot,approve:true});
 await call(a,'sync',{epoch:1,checkpoint:{epoch:1,seq:1,world:{pilots:{},acks:{}}}});
 await call(a,'leave',{epoch:1});await call(b,'sync',{epoch:1});await call(c,'join',{invite});
 assert.equal((await (await call(a,'admissions')).json()).pending[0].id,c.pilot);
 assert.equal((await call(a,'admission-decision',{target:c.pilot,approve:true})).status,200);
});

test('third pilot fires on the creator through the real worker mailbox; another pilot is untouched',async()=>{
 const {api}=fixture(),states=[null,null,null],saved=[null,null,null],seen=states.map(()=>new Set());
 const peers=states.map((_,i)=>multiTransport({direct:null,local:null,request:(_url,o)=>api(JSON.parse(o.body)),onView:w=>{states[i]=w;for(const shot of w.sectors[1].shots)if(shot.shooter)seen[i].add(shot.shooter+':'+shot.target);},onSave:r=>saved[i]=r}));
 const timer=setInterval(()=>peers.forEach(t=>t.tick()),50);
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 async function wait(fn){const end=Date.now()+10000;while(!fn()&&Date.now()<end)await pause(40);assert.ok(fn());}
 try{
  const first=await peers[0].create({name:'Thanos',weapon:'laser'});
  await wait(()=>peers[0].info().ready);
  for(let i=1;i<3;i++){
   await peers[i].join({id:first.id,invite:first.invite,name:i===1?'Minini':'Tercero',weapon:'laser'});
   await wait(()=>peers[0].info().pending.length===1);
   await peers[0].decide(peers[0].info().pending[0].id,true);
   await wait(()=>states[i]?.sectors[1].pilots[saved[i].pilot]);
  }
  await wait(()=>states.every(s=>Object.keys(s?.sectors[1].pilots??{}).length===3));
  const [a,b,c]=saved.map(s=>s.pilot);
  const view=()=>states[0]?.sectors[1],before=view().pilots[a].fit.shield;
  assert.ok(peers[2].input({kind:'fire',target:a,life:view().pilots[a].life,attackerLife:view().pilots[c].life}));
  await wait(()=>states.every(s=>s?.sectors[1].pilots[a].fit.shield<before));
  await wait(()=>seen.every(s=>s.has(c+':'+a)));
  assert.ok(seen.every(s=>!s.has(c+':'+b)));
  assert.equal(view().pilots[b].pvp?.deaths??0,0);
 }finally{clearInterval(timer);await Promise.all(peers.map(p=>p.close()));}
});
