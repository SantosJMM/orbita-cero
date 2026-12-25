import {test} from 'node:test';
import assert from 'node:assert/strict';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {isWorld} from '../dist/cells/multi/checkpoint.mjs';
import {cargoOf,waitingOf,creditsOf,moduleOffer,purchaseModule,purchaseShield,readProgress,salvage,settleSalvage} from '../dist/cells/ships/economy.mjs';
import {moduleAt,newFit,readFit,resetFit,shieldCapacity,stepFit,weaponOf,WEAPON_AMPLIFIER,REINFORCED_SHIELD} from '../dist/cells/ships/loadout.mjs';
import {combatCommand,cellCombat} from '../dist/cells/cells-pve.mjs';
import {dropCargo} from '../dist/cells/pvp/domain/loot.mjs';
import {sectorOf} from '../dist/sectors.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';
import {fresh,tick,HOLD,SALVAGE_SPEED} from '../dist/sim.js';
import {enemyProfiles} from '../dist/cells/pve/domain/profiles.mjs';

const fit={profile:'vigia',weapon:'heavy'};
const dock=sectorOf(LAB_SECTOR).dock;
function deliver(p,count){
 for(let i=0;i<count;i++){
  assert.ok(salvage(p,'A',{x:p.x,y:p.y,life:(p.progress?.lastLife.A??0)+1}));assert.ok(settleSalvage(p));
 }
}
test('a core from a defeated drone pays once, and only the station can sell a module',()=>{
 const p={x:1050,y:520,hp:100,fit:newFit(fit)},enemy={x:1100,y:520,life:1};
 assert.equal(salvage(p,'A',enemy),true);
 assert.equal(salvage(p,'A',enemy),false);
 assert.equal(creditsOf(p),0);
 assert.equal(settleSalvage(p),0);
 assert.equal(p.progress.cores[0].carried,true);
 assert.equal(purchaseShield(p),false);
 Object.assign(p,{x:dock.x,y:dock.y});
 assert.equal(settleSalvage(p),1);
 assert.equal(settleSalvage(p),0);
 assert.equal(creditsOf(p),50);
 assert.equal(purchaseShield(p),false);
 deliver(p,2);
 assert.equal(purchaseShield(p),true);
 assert.equal(purchaseShield(p),false);
 assert.equal(creditsOf(p),0);
 assert.equal(shieldCapacity(p.fit),60);
 assert.equal(p.fit.shield,40);
 stepFit(p,3);
 assert.equal(readFit(p.fit).shield,60);
 resetFit(p);
 assert.equal(p.fit.shield,60);
 assert.equal(p.fit.weapon,'heavy');
});

test('a full hold slows its own pilot below an interceptor',()=>{
 const run=progress=>{
  const s=fresh(LAB_SECTOR);s.drone.hp=0;s.drone.back=Infinity;
  s.pilots.p={x:300,y:1200,x2:1500,y2:1200,a:0,hp:100,seen:1000,steerUntil:0,route:null,progress};
  for(let t=1050;t<=2000;t+=50)tick(s,.05,t);
  return Math.round(s.pilots.p.x-300);
 };
 assert.equal(run(undefined),290);
 assert.equal(run({cores:[{carried:false}]}),290);
 assert.equal(run({cores:Array(HOLD).fill({carried:true})}),200);
 assert.ok(SALVAGE_SPEED<enemyProfiles.interceptor.speed);
});

test('a destroyed hull keeps the core it had not collected but does not erase delivered credits',()=>{
 const p={x:1000,y:500,hp:100,fit:newFit(fit)};
 salvage(p,'A',{x:1000,y:500,life:1});settleSalvage(p);
 Object.assign(p,{x:dock.x,y:dock.y});settleSalvage(p);
 salvage(p,'A',{x:1100,y:700,life:2});
 p.hp=0;assert.equal(settleSalvage(p),0);assert.equal(dropCargo([],p,0),false);
 assert.equal(p.progress.cores.length,1);
 assert.equal(creditsOf(p),50);
 assert.equal(readProgress({...p.progress,delivered:99}),null);
});

test('each defeat leaves its own core, the hold takes eight and the station buys them together',()=>{
 const p={x:1000,y:500,hp:100,fit:newFit(fit)};
 for(let life=1;life<=9;life++){assert.ok(salvage(p,'A',{x:1000,y:500,life}));settleSalvage(p);}
 assert.equal(cargoOf(p).length,HOLD);assert.equal(waitingOf(p).length,1);
 assert.deepEqual(readProgress(p.progress),p.progress);
 for(let life=10;life<=16;life++)salvage(p,'A',{x:2000,y:500,life});
 assert.equal(waitingOf(p).length,6);assert.equal(waitingOf(p).at(-1).life,16);
 assert.deepEqual(readProgress(p.progress),p.progress);
 const [first]=p.progress.cores;
 assert.equal(readProgress({...p.progress,cores:[...p.progress.cores.slice(0,-1),first]}),null);
 Object.assign(p,{x:dock.x,y:dock.y});
 assert.equal(settleSalvage(p),HOLD);assert.equal(creditsOf(p),HOLD*50);assert.equal(waitingOf(p).length,6);
});
test('a checkpoint made before the hold keeps its single core',()=>{
 let t=1000;const id=crypto.randomUUID(),crew=[{id,name:'P',weapon:'laser',online:true}];
 const start=restore=>{const s=multiSimulation({instance:id,clock:()=>t,restore});s.members(crew);return s;};
 const old=JSON.parse(JSON.stringify(start().save()));
 old.pilots[id].progress={kills:1,delivered:0,lastLife:{A:1},core:{slot:'A',life:1,x:600,y:600,carried:true}};
 assert.ok(isWorld(old));
 const saved=start(old).save(),p=saved.pilots[id];
 assert.equal(cargoOf(p).length,1);assert.equal(Object.hasOwn(p.progress,'core'),false);
 assert.deepEqual(readProgress(p.progress),p.progress);assert.ok(isWorld(saved));
});

test('real NPC defeat, collection, crossing, payout, purchases, checkpoint and takeover',()=>{
 let t=10000;
 const clock=()=>t,crew=['heavy','laser'].map((weapon,i)=>({id:crypto.randomUUID(),name:'P'+i,weapon,online:true}));
 const [me,other]=crew.map(m=>m.id),seq={[me]:0,[other]:0};
 const start=(leader,restore)=>{const s=multiSimulation({instance:leader,clock,restore});s.members(crew);return s;};
 let sim=start(me);
 const world=()=>sim.view().sectors[1],own=()=>world().pilots[me];
 const send=(command,id=me)=>sim.input(id,{seq:++seq[id],command});
 const frames=n=>{for(let i=0;i<n;i++){t+=50;sim.step();}};
 const until=(done,limit=300)=>{for(let i=0;i<limit&&!done();i++)frames(1);assert.ok(done());};
 frames(16);
 const life=world().enemies['enemy-A'].life;
 for(let i=0;i<5;i++){assert.ok(send({kind:'fire',target:'enemy-A',life}),'heavy shot '+i);frames(22);}
 assert.equal(own().progress.kills,1);
 const [core]=own().progress.cores;assert.ok(core&&!core.carried);
 send({kind:'waypoint',x:core.x,y:core.y});until(()=>own().progress.cores[0].carried);
 assert.equal(creditsOf(own()),0);
 // Deliberately cross away from the dock with cargo in transit.
 send({kind:'waypoint',x:1870,y:630});until(()=>own().x>1800);
 assert.equal(sim.cellOf(me),'B');
 assert.ok(own().progress.cores[0].carried);
 assert.equal(world().pilots[other].progress,undefined);
 send({kind:'dock'});until(()=>own().progress.delivered===1);
 assert.equal(creditsOf(own()),50);assert.deepEqual(own().progress.cores.filter(c=>c.carried),[]);
 // The payout arrives at the edge of the station, where purchases are allowed.
 // Further receipts through the same domain functions shorten the fixture.
 const reload=extra=>{const saved=JSON.parse(JSON.stringify(sim.save()));deliver(saved.pilots[me],extra);sim=start(me,saved);};
 assert.equal(send({kind:'purchase-shield'}),false);
 reload(2);
 assert.ok(send({kind:'purchase-shield'}));assert.equal(send({kind:'purchase-shield'}),false);
 assert.equal(own().fit.shieldModule,REINFORCED_SHIELD);assert.equal(creditsOf(own()),0);
 assert.equal(send({kind:'purchase-module',module:WEAPON_AMPLIFIER}),false);
 reload(3);
 assert.equal(creditsOf(own()),150);
 assert.ok(send({kind:'purchase-module',module:WEAPON_AMPLIFIER}));
 assert.equal(weaponOf(own()).damage,45);assert.equal(creditsOf(own()),0);
 sim=start(other,JSON.parse(JSON.stringify(sim.save())));frames(18);
 assert.equal(own().progress.delivered,6);
 assert.equal(own().fit.weaponModule,WEAPON_AMPLIFIER);assert.equal(own().fit.shieldModule,REINFORCED_SHIELD);
 assert.equal(creditsOf(own()),0);
 assert.equal(world().pilots[other].fit.weaponModule,undefined);assert.equal(creditsOf(world().pilots[other]),0);
});

test('module catalogue supports independent slots, bounded purchases and real damage',()=>{
 for(const weapon of ['laser','heavy']){
  const p={x:dock.x-20,y:dock.y,hp:100,fit:newFit({profile:'vigia',weapon})};
  const other={hp:100,fit:newFit({profile:'vigia',weapon})};
  assert.equal(moduleOffer(p,WEAPON_AMPLIFIER),'funds');
  deliver(p,6);
  assert.equal(creditsOf(p),300);
  assert.equal(purchaseModule(p,'__proto__'),false);
  assert.equal(combatCommand({kind:'purchase-module',module:'unknown'}),null);
  assert.deepEqual(combatCommand({kind:'purchase-module',module:WEAPON_AMPLIFIER,price:0,damage:9000}),
   {kind:'purchase-module',module:WEAPON_AMPLIFIER});
  p.x=1200;p.y=580;
  assert.equal(moduleOffer(p,WEAPON_AMPLIFIER),'station');
  assert.equal(purchaseModule(p,WEAPON_AMPLIFIER),false);
  Object.assign(p,{x:dock.x-20,y:dock.y,hp:0});
  assert.equal(purchaseModule(p,WEAPON_AMPLIFIER),false);
  p.hp=100;
  assert.equal(purchaseModule(p,WEAPON_AMPLIFIER),true);
  assert.equal(creditsOf(p),150);
  assert.equal(purchaseModule(p,WEAPON_AMPLIFIER),false);
  assert.equal(purchaseModule(p,REINFORCED_SHIELD),true);
  assert.equal(creditsOf(p),0);
  assert.deepEqual(readFit(p.fit),p.fit);
  assert.equal(readFit({...p.fit,weaponModule:REINFORCED_SHIELD}),null);
  assert.equal(readFit({...p.fit,shieldModule:WEAPON_AMPLIFIER}),null);
  resetFit(p);
  assert.equal(p.fit.weaponModule,WEAPON_AMPLIFIER);
  assert.equal(p.fit.shield,60);
  assert.equal(other.fit.weaponModule,undefined);
  assert.equal(creditsOf(other),0);
  assert.equal(weaponOf(p).cycle,weaponOf(other).cycle);
  // Actual damage is resolved by combat, not just displayed by the HUD.
  Object.assign(p,{x:1365,y:582,life:1,slot:'a'});p.fit.weaponWait=0;
  const cell=cellCombat({side:'A',instance:crypto.randomUUID()});
  const local={pilots:{pilot:p}};
  cell.step(local.pilots,0,1000,['A']);
  assert.ok(cell.fire(local,'pilot',{kind:'fire',target:'enemy-A',life:1},1000,['A']));
  assert.equal(cell.view(1000,['A']).enemies['enemy-A'].hp,160-(weapon==='laser'?25:45));
 }
});

test('levels are bought in order, charge every step and stay within the persisted format',()=>{
 const p={x:dock.x,y:dock.y,hp:100,fit:newFit({profile:'vigia',weapon:'heavy'})};
 deliver(p,58);
 assert.equal(creditsOf(p),2900);
 assert.equal(moduleOffer(p,'reinforced-2'),'unavailable');
 assert.equal(purchaseModule(p,'amplifier-3'),false);
 const steps=[[60,45,2600],[80,54,1800],[100,63,0]];
 for(const [index,[shield,damage,left]] of steps.entries()){
  assert.ok(purchaseModule(p,moduleAt('shieldModule',index+1)));
  assert.ok(purchaseModule(p,moduleAt('weaponModule',index+1)));
  assert.deepEqual([shieldCapacity(p.fit),weaponOf(p).damage,creditsOf(p)],[shield,damage,left]);
  assert.deepEqual(readFit(p.fit),p.fit);
 }
 assert.equal(moduleOffer(p,REINFORCED_SHIELD),'equipped');
 assert.equal(moduleAt('shieldModule',4),null);assert.equal(moduleOffer(p,null),'unavailable');
 resetFit(p);
 assert.equal(p.fit.shieldModule,'reinforced-3');assert.equal(p.fit.shield,100);
});
