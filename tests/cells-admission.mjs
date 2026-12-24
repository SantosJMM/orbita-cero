import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {multiTransport} from '../dist/cells/multi/transport.mjs';
const {default:site}=await import('../dist/server/index.js');
const origin='https://orbita.test',key=()=>randomBytes(32).toString('hex');
const member=name=>({pilot:crypto.randomUUID(),key:key(),connection:crypto.randomUUID(),name,weapon:'laser'});
const emptyWorld={pilots:{},acks:{}};
function fixture(){
 const {db,adapter}=localDatabase();
 const api=(p,address)=>site.fetch(new Request(origin+'/api/cells-v2',{method:'POST',
  headers:{origin,'content-type':'application/json',...(address?{'cf-connecting-ip':address}:{})},body:JSON.stringify(p)}),{DB:adapter});
 return {db,api};
}
async function flight(){
 const {db,api}=fixture(),id=crypto.randomUUID(),invite=key(),a=member('Creador');
 const call=(m,op,extra={},address)=>api({id,...m,op,...extra},address);
 const read=async(...args)=>(await call(...args)).json();
 assert.equal((await call(a,'create',{invite})).status,200);
 const admit=async m=>{await call(m,'join',{invite});assert.equal((await call(a,'admission-decision',{target:m.pilot,approve:true})).status,200);};
 return {db,id,invite,a,call,read,admit};
}

test('the creator removes a pilot, who loses access at once',async()=>{
 const {db,id,invite,a,call,read,admit}=await flight(),b=member('Molesto'),c=member('Amigo');
 await admit(b);await admit(c);
 assert.equal((await read(a,'sync',{epoch:1})).creator,true);
 assert.equal((await read(b,'sync',{epoch:1})).creator,false);
 assert.equal((await call(b,'remove',{target:c.pilot})).status,403);
 assert.equal((await call(a,'remove',{target:a.pilot})).status,403);
 assert.equal((await call(a,'remove',{target:b.pilot})).status,200);
 assert.equal((await call(a,'remove',{target:b.pilot})).status,409);
 assert.deepEqual(await read(b,'sync',{epoch:1}).then(x=>[x.status,x.members]),['removed',undefined]);
 assert.equal((await call(b,'signal',{epoch:1,target:a.pilot,targetConnection:a.connection,description:{type:'answer',sdp:'x'}})).status,403);
 assert.deepEqual((await read(a,'sync',{epoch:1})).members.map(x=>x.id).sort(),[a.pilot,c.pilot].sort());
 // The same pilot cannot go straight back into the queue.
 assert.equal((await read(b,'join',{invite})).status,'removed');
 db.prepare('UPDATE cell_pilots SET seen=? WHERE flight=? AND id=?').run(Date.now()-120100,id,b.pilot);
 assert.equal((await read(b,'join',{invite})).status,'pending');
});

test('removing the current simulator hands the flight to another pilot',async()=>{
 const {a,call,read,admit}=await flight(),b=member('Simulador');
 await admit(b);
 await call(a,'sync',{epoch:1,checkpoint:{epoch:1,seq:1,world:emptyWorld}});
 await call(a,'leave',{epoch:1});
 assert.equal((await read(b,'sync',{epoch:1})).leader,b.pilot);
 const back={...a,connection:crypto.randomUUID()};
 await call(back,'resume');
 assert.equal((await call(back,'remove',{target:b.pilot})).status,200);
 assert.equal((await read(b,'sync',{epoch:2,checkpoint:{epoch:2,seq:2,world:emptyWorld}})).status,'removed');
 const next=await read(back,'sync',{epoch:2});
 assert.equal(next.leader,a.pilot);assert.equal(next.epoch,3);assert.equal(next.checkpoint.seq,1);
});

test('a refused pilot waits before asking again',async()=>{
 const {db,invite,a,call,read}=await flight(),b=member('Insistente');
 await call(b,'join',{invite});
 assert.equal((await call(a,'admission-decision',{target:b.pilot,approve:false})).status,200);
 assert.equal((await read(b,'join',{invite})).status,'denied');
 assert.deepEqual((await read(a,'admissions')).pending,[]);
 db.prepare('UPDATE cell_pilots SET seen=? WHERE id=?').run(Date.now()-120100,b.pilot);
 assert.equal((await read(b,'join',{invite})).status,'pending');
});

test('a removed member leaves no ship behind; a disconnected one keeps it',()=>{
 const crew=['A','B','C'].map(name=>({id:crypto.randomUUID(),name,weapon:'laser',online:true})),sim=multiSimulation({instance:crew[0].id});
 sim.members(crew);
 for(const m of crew)sim.input(m.id,{seq:1,command:{kind:'stop'}});
 sim.members([crew[0],{...crew[1],online:false}]);
 const world=sim.save();
 assert.deepEqual(Object.keys(world.pilots),[crew[0].id]);
 assert.deepEqual(Object.keys(world.parked),[crew[1].id]);
 assert.deepEqual(Object.keys(world.acks).sort(),[crew[0].id,crew[1].id].sort());
});

test('the removed browser stops flying and says why',async()=>{
 const {api}=fixture(),status=[null,null],text=[null,null];
 const peers=status.map((_,i)=>multiTransport({direct:null,local:null,request:(_url,o)=>api(JSON.parse(o.body)),
  onStatus:(message,s)=>{if(message)text[i]=message;if(s)status[i]=s;}}));
 const timer=setInterval(()=>peers.forEach(p=>p.tick()),50),pause=ms=>new Promise(r=>setTimeout(r,ms));
 const wait=async fn=>{const end=Date.now()+10000;while(!fn()&&Date.now()<end)await pause(40);assert.ok(fn());};
 try{
  const first=await peers[0].create({name:'Creador',weapon:'laser'});
  await wait(()=>peers[0].info().ready);
  await peers[1].join({id:first.id,invite:first.invite,name:'Molesto',weapon:'laser'});
  await wait(()=>peers[0].info().pending.length===1);
  const target=peers[0].info().pending[0].id;
  await peers[0].decide(target,true);
  await wait(()=>peers[1].info().ready&&peers[0].info().members.length===2);
  assert.ok(peers[0].info().creator);assert.ok(!peers[1].info().creator);
  await peers[0].remove(target);
  await wait(()=>status[1]==='removed');
  assert.match(text[1],/te retiró/);
  assert.equal(peers[1].info().ready,false);
  assert.equal(peers[1].input({kind:'stop'}),false);
  await wait(()=>peers[0].info().members.length===1&&peers[0].info().ready);
 }finally{clearInterval(timer);await Promise.all(peers.map(p=>p.close()));}
});

test('a stored signal keeps only its type and SDP',async()=>{
 const {db,a,call,read,admit}=await flight(),b=member('Par');
 await admit(b);await call(b,'sync',{epoch:1});
 const description={type:'offer',sdp:'v=0',padding:'x'.repeat(200000)};
 assert.equal((await call(a,'signal',{epoch:1,target:b.pilot,targetConnection:b.connection,description})).status,200);
 assert.deepEqual(JSON.parse(db.prepare('SELECT description FROM cell_signals').get().description),{type:'offer',sdp:'v=0'});
 assert.equal((await read(b,'sync',{epoch:1})).signals[0].description.sdp,'v=0');
});
