import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';
import {isWorld,MAX_COMMAND_SEQ,MAX_SEQ_STEP} from '../dist/cells/multi/checkpoint.mjs';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {multiTransport} from '../dist/cells/multi/transport.mjs';
const {default:site}=await import('../dist/server/index.js');
const origin='https://orbita.test',key=()=>randomBytes(32).toString('hex');
const roster=n=>Array.from({length:n},(_,i)=>({id:crypto.randomUUID(),name:'P'+i,weapon:i%2?'heavy':'laser',online:true}));
const stored=sim=>JSON.parse(JSON.stringify(sim.save()));
function fixture(){
 const {db,adapter}=localDatabase();
 const api=p=>site.fetch(new Request(origin+'/api/cells-v2',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(p)}),{DB:adapter});
 return {db,api};
}
async function openFlight(api){
 const pilot={id:crypto.randomUUID(),pilot:crypto.randomUUID(),key:key(),connection:crypto.randomUUID(),name:'Líder',weapon:'laser'};
 const call=(op,extra={})=>api({...pilot,op,...extra});
 assert.equal((await call('create',{invite:key()})).status,200);
 return {pilot,save:(seq,world)=>call('sync',{epoch:1,checkpoint:{epoch:1,seq,world}})};
}

test('every world produced by a long fight passes the check and reloads',()=>{
 let t=1_000_000,seed=7;
 const clock=()=>t,random=()=>(seed=seed*16807%2147483647)/2147483647;
 const pilots=roster(6),seqs=Object.fromEntries(pilots.map(p=>[p.id,0])),seen=new Set();
 let sim=multiSimulation({instance:pilots[0].id,clock});
 sim.members(pilots);
 for(let i=0;i<12000;i++){
  t+=50;
  if(i%10===0)for(const [n,{id}] of pilots.entries()){
   const world=sim.view().sectors[1],me=world.pilots[id];
   if(!me)continue;
   const enemies=Object.entries(world.enemies).filter(([,e])=>e.hp).map(([k,e])=>({target:k,life:e.life,x:e.x,y:e.y}));
   const rivals=Object.entries(world.pilots).filter(([k,p])=>k!==id&&p.hp).map(([k,p])=>({target:k,life:p.life,x:p.x,y:p.y,attackerLife:me.life}));
   const near=[...enemies,...(random()<.3?rivals:[])].sort((a,b)=>Math.hypot(a.x-me.x,a.y-me.y)-Math.hypot(b.x-me.x,b.y-me.y))[0];
   const cores=me.progress?.cores??[],core=cores.find(c=>!c.carried)??cores[0];
   const command=!me.hp?{kind:'respawn'}:random()<.1?{kind:'boost'}:random()<.01?{kind:'skip-contract'}:random()<.05?{kind:'purchase-module',module:['reinforced','amplifier','reinforced-2','amplifier-2'][Math.floor(random()*4)]}:
    // The last two pilots stay out with their core, so danger rises.
    core&&!(n>3&&core.carried)&&random()<.5?(core.carried?{kind:'dock'}:{kind:'waypoint',x:core.x,y:core.y}):
    near&&random()<.7?{kind:'fire',target:near.target,life:near.life,...(near.attackerLife?{attackerLife:near.attackerLife}:{})}:
    near&&random()<.6?{kind:'waypoint',x:near.x,y:near.y}:{kind:'steer',x:random()*3200,y:random()*2000};
   sim.input(id,{seq:++seqs[id],command});
  }
  sim.step();
  if(i%20)continue;
  const world=stored(sim);
  assert.ok(isWorld(world),'frame '+i);
  for(const e of Object.values(world.pve.army))seen.add(e.mode);
  if(world.loot.length)seen.add('loot');
  for(const p of Object.values(world.pilots)){
   if(p.progress?.delivered)seen.add('delivered');
   if(p.fit.guardLeft)seen.add('guard');
   if(p.pvp?.kills)seen.add('pvp');
   if(p.progress?.contracts)seen.add('contract');
   if(p.progress?.danger?.units)seen.add('danger');
  }
  if(i%2000===0){
   sim=multiSimulation({instance:pilots[1].id,clock,restore:world});
   sim.members(pilots.map((p,n)=>({...p,online:n!==5||i%4000===0})));
  }
 }
 // The run is only evidence if it reached the states that carry extra fields.
 for(const state of ['patrol','aim','chase','scan','investigate','delivered','pvp','loot','contract','danger','guard'])assert.ok(seen.has(state),state);
});

test('malformed worlds are refused by the Worker and leave the last save intact',async()=>{
 const {api,db}=fixture(),{pilot,save}=await openFlight(api);
 const sim=multiSimulation({instance:pilot.pilot});
 sim.members([{id:pilot.pilot,name:'Líder',weapon:'laser',online:true}]);
 for(let i=0;i<3;i++)sim.step();
 const good=stored(sim);
 assert.equal((await save(1,good)).status,200);
 const change=edit=>{const w=structuredClone(good);edit(w,w.pilots[pilot.pilot]);return w;};
 const broken=[
  [],{},{pilots:null},{pilots:{},pvpShots:5},{pilots:{intruso:{}}},{pilots:{},pve:{army:{Z9:{}}}},{pilots:{},pve:5},
  change((w,p)=>{p.x=null;}),change((w,p)=>{p.fit.weapon='death-ray';}),change((w,p)=>{delete p.fit;}),
  change((w,p)=>{p.route=[null];}),change((w,p)=>{p.progress={cores:[{}]};}),
  change(w=>{w.parked={[pilot.pilot]:7};}),change(w=>{w.pvpShots=[null];}),
  change(w=>{w.acks={[pilot.pilot]:MAX_COMMAND_SEQ+1};}),
 ];
 for(const world of broken)assert.equal((await save(2,world)).status,400,JSON.stringify(world).slice(0,80));
 assert.equal(db.prepare('SELECT seq FROM cell_flights').get().seq,1);
 assert.equal((await save(2,good)).status,200);
});

test('a leader cannot exhaust the checkpoint sequence',async()=>{
 const {api}=fixture(),{save}=await openFlight(api),world={pilots:{},acks:{}};
 assert.equal((await save(Number.MAX_SAFE_INTEGER,world)).status,400);
 assert.equal((await save(MAX_SEQ_STEP+1,world)).status,400);
 assert.equal((await save(MAX_SEQ_STEP,world)).status,200);
 assert.equal((await save(MAX_SEQ_STEP+1,world)).status,200);
});

test('a pilot cannot push its own command counter past the stored limit',()=>{
 const [a]=roster(1),sim=multiSimulation({instance:a.id});
 sim.members([a]);
 assert.equal(sim.input(a.id,{seq:Number.MAX_SAFE_INTEGER,command:{kind:'stop'}}),false);
 assert.ok(sim.input(a.id,{seq:1,command:{kind:'stop'}}));
 assert.ok(isWorld(stored(sim)));
});

test('a flight that already holds a broken world starts again and can save',async()=>{
 const {api,db}=fixture();let saved,view;
 const open=()=>multiTransport({direct:null,local:null,request:(_url,o)=>api(JSON.parse(o.body)),onView:w=>view=w,onSave:r=>saved=r});
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 let transport=open();
 const timer=setInterval(()=>transport.tick(),50);
 const wait=async fn=>{const end=Date.now()+10000;while(!fn()&&Date.now()<end)await pause(40);assert.ok(fn());};
 try{
  await transport.create({name:'Líder',weapon:'laser'});
  await wait(()=>db.prepare('SELECT seq FROM cell_flights').get().seq>0);
  await transport.close();
  db.prepare('UPDATE cell_flights SET checkpoint=?').run(JSON.stringify({epoch:1,seq:900,world:{pilots:{},pvpShots:5}}));
  db.prepare('UPDATE cell_flights SET seq=900').run();
  view=null;transport=open();
  await transport.resume(saved);
  await wait(()=>view?.sectors[1].pilots[saved.pilot]);
  await wait(()=>db.prepare('SELECT seq FROM cell_flights').get().seq>900);
  assert.ok(isWorld(JSON.parse(db.prepare('SELECT checkpoint FROM cell_flights').get().checkpoint).world));
 }finally{clearInterval(timer);await transport.close();}
});
