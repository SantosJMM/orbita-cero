import {test} from 'node:test';
import assert from 'node:assert/strict';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {createCombat} from '../dist/cells/pve/domain/combat.mjs';
import {GUARD_MS,guarded,impactShip,newFit,readFit,startGuard,stepFit} from '../dist/cells/ships/loadout.mjs';
import {collectLoot} from '../dist/cells/pvp/domain/loot.mjs';
import {projectCombatReadout} from '../dist/ui/combat-readout.mjs';

const ship=(x,y)=>({x,y,hp:100,life:2,slot:'a',a:0,seen:1000,x2:null,y2:null,back:0,fit:newFit({profile:'vigia',weapon:'laser'})});

test('a respawned ship cannot be hurt for three seconds, and the clock survives a checkpoint',()=>{
 const p=ship(1000,600);startGuard(p);
 impactShip(p,500,1000,{x:0,y:0});
 assert.equal(p.hp,100);assert.equal(p.fit.shield,40);assert.equal(p.fit.shieldFlash,0);
 assert.deepEqual(readFit(JSON.parse(JSON.stringify(p.fit))),p.fit);
 assert.equal(readFit({...p.fit,guardLeft:GUARD_MS+1}).guardLeft,undefined);
 stepFit(p,2.95);assert.equal(guarded(p),true);
 assert.equal(projectCombatReadout({cells:true,own:p}).shieldStatus,'Protección 1 s');
 stepFit(p,.05);assert.equal(guarded(p),false);assert.equal(Object.hasOwn(p.fit,'guardLeft'),false);
 impactShip(p,10,1000);assert.equal(p.fit.shield,30);
});
test('enemies ignore a protected pilot and attack when the protection ends',()=>{
 const run=protect=>{
  const p=ship(1010,740),army={A:{x:1010,y:520,home:{x:1010,y:520},a:0,hp:160,life:1,back:0,cool:0,hurt:0}};
  if(protect)startGuard(p);
  const rules=createCombat({army,waves:{A:Infinity},gates:{},readReplica:()=>undefined,onBeam(){}});
  let first=null;
  for(let t=1000;t<6000&&first===null;t+=50){rules.step({p},.05,t,['A']);if(army.A.aim)first=t;stepFit(p,.05);}
  return first;
 };
 assert.ok(run(false)<1500);assert.ok(run(true)>=4000);
});
test('pilots cannot attack a protected ship, firing ends its protection, and joining gives none',()=>{
 let t=10000;const a=crypto.randomUUID(),b=crypto.randomUUID(),crew=[a,b].map(id=>({id,name:'P',weapon:'laser',online:true}));
 const start=restore=>{const s=multiSimulation({instance:a,clock:()=>t,restore});s.members(crew);return s;};
 let sim=start();
 const world=JSON.parse(JSON.stringify(sim.save()));
 assert.ok(!guarded(world.pilots[a])&&!guarded(world.pilots[b]));
 Object.assign(world.pilots[b],{hp:0,back:t});
 sim=start(world);
 assert.ok(sim.input(b,{seq:1,command:{kind:'respawn'}}));
 const placed=JSON.parse(JSON.stringify(sim.save()));
 assert.equal(placed.pilots[b].fit.guardLeft,GUARD_MS);
 Object.assign(placed.pilots[a],{x:1500,y:250});Object.assign(placed.pilots[b],{x:1700,y:250});
 for(const p of Object.values(placed.pilots))p.fit.weaponWait=0;
 sim=start(placed);
 const fire=(from,to,seq,s=sim.save())=>sim.input(from,{seq,command:{kind:'fire',target:to,life:s.pilots[to].life,attackerLife:s.pilots[from].life}});
 assert.equal(fire(a,b,1),false);assert.equal(sim.save().pilots[a].fit.weaponWait,0);
 assert.equal(fire(b,a,2),true);assert.equal(guarded(sim.save().pilots[b]),false);
 assert.equal(fire(a,b,2),true);assert.equal(sim.save().pilots[b].fit.shield,20);
});
test('taking a dropped core ends the protection',()=>{
 const p=ship(1000,600);startGuard(p);
 assert.deepEqual(collectLoot([{slot:'A',life:1,x:1010,y:600,until:9000}],{p},1000),[]);
 assert.equal(guarded(p),false);
});
