import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCellNode,P01,P03} from '../dist/cells/cells-node.mjs';
import {creditsOf,moduleOffer,purchaseModule,purchaseShield,readProgress,salvage,settleSalvage} from '../dist/cells/ships/economy.mjs';
import {newFit,readFit,resetFit,shieldCapacity,stepFit,weaponOf,WEAPON_AMPLIFIER,REINFORCED_SHIELD} from '../dist/cells/ships/loadout.mjs';
import {combatCommand,cellCombat} from '../dist/cells/cells-pve.mjs';
import {sectorOf} from '../dist/sectors.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';

const fit={profile:'vigia',weapon:'heavy'};
const dock=sectorOf(LAB_SECTOR).dock;
test('a core from a defeated drone pays once, and only the station can sell a module',()=>{
 const p={x:1050,y:520,hp:100,fit:newFit(fit)},enemy={x:1100,y:520,life:1};
 assert.equal(salvage(p,'A',enemy),true);
 assert.equal(salvage(p,'A',enemy),false);
 assert.equal(creditsOf(p),0);
 assert.equal(settleSalvage(p),false);
 assert.equal(p.progress.core.carried,true);
 assert.equal(purchaseShield(p),false);
 Object.assign(p,{x:dock.x,y:dock.y});
 assert.equal(settleSalvage(p),true);
 assert.equal(settleSalvage(p),false);
 assert.equal(creditsOf(p),50);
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

test('destroyed hull drops unclaimed cargo but does not erase delivered credits',()=>{
 const p={x:1000,y:500,hp:100,fit:newFit(fit)};
 salvage(p,'A',{x:1000,y:500,life:1});settleSalvage(p);
 Object.assign(p,{x:dock.x,y:dock.y});settleSalvage(p);
 salvage(p,'A',{x:1100,y:700,life:2});
 p.hp=0;settleSalvage(p);
 assert.equal(p.progress.core,null);
 assert.equal(creditsOf(p),50);
 assert.equal(readProgress({...p.progress,delivered:99}),null);
});

test('real NPC defeat, collection, crossing, payout, purchases, checkpoint and lease takeover',()=>{
 const session=crypto.randomUUID(),ids={A:crypto.randomUUID(),B:crypto.randomUUID()};
 let t=10000,queue=[],A,B;
 const spawn=(side,restore)=>createCellNode({side,session,instance:ids[side],clock:()=>t,playable:true,combat:true,
  managed:true,loadout:fit,restore});
 A=spawn('A');B=spawn('B');
 const go=()=>{A.attach(p=>{queue.push([B,structuredClone(p)]);return true;});B.attach(p=>{queue.push([A,structuredClone(p)]);return true;});};
 const frames=(n,update)=>{for(let i=0;i<n;i++){
  t+=50;update?.();A.step();B.step();const due=queue;queue=[];
  for(const [to,p] of due)to.receive(p);
 }};
 const own=n=>n.world().sectors[1].pilots[P01];
 const grant=()=>{for(const n of [A,B])n.authority({epoch:0,until:t+6500,peerPresent:true});};
 const npc=()=>A.world().sectors[1].enemies['enemy-A'];
 grant();go();frames(15,grant);assert.ok(A.begin());frames(16,grant);
 const life=npc().life;
 for(let i=0;i<5;i++){
  assert.ok(A.input({kind:'fire',target:'enemy-A',life}),'heavy shot '+i);
  frames(22,grant);
 }
 assert.equal(own(A).progress.kills,1);
 const core=own(A).progress.core;assert.ok(core&&!core.carried);
 A.input({kind:'waypoint',x:core.x,y:core.y});
 for(let i=0;i<100&&!own(A).progress?.core?.carried;i++)frames(1,grant);
 assert.ok(own(A).progress.core.carried);
 assert.equal(creditsOf(own(A)),0);
 // Deliberately cross away from the dock with cargo in transit.
 A.input({kind:'waypoint',x:1870,y:630});frames(136,grant);
 assert.equal(A.inspect().current,'B');
 assert.equal(own(B).progress.core.carried,true);
 assert.equal(creditsOf(own(A)),0);
 assert.equal(B.world().sectors[1].pilots[P03].progress,undefined);
 A.input({kind:'dock'});frames(105,grant);
 assert.equal(own(A).progress.delivered,1);
 assert.equal(creditsOf(own(A)),50);
 assert.equal(own(B).progress.core,null);
 A.input({kind:'purchase-shield'});A.input({kind:'purchase-shield'});frames(15,grant);
 assert.equal(own(B).fit.shieldModule,'reinforced');
 assert.equal(own(A).fit.shieldModule,'reinforced');
 assert.equal(creditsOf(own(A)),0);
 // The station still rejects an unaffordable purchase, including one routed
 // from A to B, the simulator now owning P01.
 assert.ok(A.input({kind:'purchase-module',module:WEAPON_AMPLIFIER}));
 frames(8,grant);
 assert.equal(own(B).fit.weaponModule,undefined);
 // Seed two further core receipts via the same domain boundary. The first
 // receipt above came from actual combat; these shorten the network fixture.
 assert.equal(A.inspect().current,'B');
 for(const next of [life+1,life+2]){
  const ship=own(B);
  assert.ok(salvage(ship,'A',{x:ship.x,y:ship.y,life:next}));
  assert.ok(settleSalvage(ship));
 }
 frames(8,grant);
 assert.equal(creditsOf(own(A)),100);
 for(let retry=0;retry<2;retry++)assert.ok(A.input({kind:'purchase-module',module:WEAPON_AMPLIFIER}));
 frames(12,grant);
 assert.equal(own(B).fit.weaponModule,WEAPON_AMPLIFIER);
 assert.equal(own(A).fit.weaponModule,WEAPON_AMPLIFIER);
 assert.equal(weaponOf(own(A)).damage,45);
 assert.equal(creditsOf(own(A)),0);
 assert.equal(B.world().sectors[1].pilots[P03].fit.weaponModule,undefined);
 assert.equal(creditsOf(B.world().sectors[1].pilots[P03]),0);
 // Reload both pilots from serialized data and let the surviving simulator take the lease.
 const sa=JSON.parse(JSON.stringify(A.save())),sb=JSON.parse(JSON.stringify(B.save()));
 A=spawn('A',sa);B=spawn('B',sb);go();grant();frames(35,grant);
 assert.equal(own(A).progress.delivered,3);
 assert.equal(own(A).fit.weaponModule,WEAPON_AMPLIFIER);
 A.detach();B.detach();B.authority({epoch:1,until:t+6500,peerPresent:false,solo:'B'});
 frames(25);
 assert.equal(own(B).progress.delivered,3);
 assert.equal(own(B).fit.weaponModule,WEAPON_AMPLIFIER);
 assert.equal(own(B).fit.shieldModule,'reinforced');
 assert.equal(creditsOf(own(B)),0);
});


test('module catalogue supports independent slots, bounded purchases and real damage',()=>{
 for(const weapon of ['laser','heavy']){
  const p={x:dock.x-20,y:dock.y,hp:100,fit:newFit({profile:'vigia',weapon})};
  const other={hp:100,fit:newFit({profile:'vigia',weapon})};
  assert.equal(moduleOffer(p,WEAPON_AMPLIFIER),'funds');
  for(let life=1;life<=3;life++){
   assert.ok(salvage(p,'A',{x:p.x,y:p.y,life}));
   assert.ok(settleSalvage(p));
  }
  assert.equal(creditsOf(p),150);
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
  assert.equal(creditsOf(p),50);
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
