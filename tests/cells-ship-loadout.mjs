import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cellCombat} from '../dist/cells/cells-pve.mjs';
import {fresh,tick} from '../dist/sim.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';
import {leadPoint} from '../dist/cells/pve/domain/arena.mjs';
import {resolveAim} from '../dist/cells/pve/domain/behaviors/shared.mjs';
import {SHIELD_VISUAL_RADIUS,impactShip,newFit,readFit,resetFit,startBoost,startWeaponCycle,stepFit,weaponReady} from '../dist/cells/ships/loadout.mjs';

const fitted=(weapon='laser')=>({id:'pilot',x:1365,y:582,hp:100,life:1,slot:'a',fit:newFit({profile:'vigia',weapon})});
test('a boost needs a course, outruns the predicted mark and recharges in six seconds',()=>{
 const run=boosted=>{
  const s=fresh(LAB_SECTOR);s.drone.hp=0;s.drone.back=Infinity;
  const p=s.pilots.p={...fitted(),x:300,y:1200,a:0,x2:1500,y2:1200,seen:1000,steerUntil:0,route:null};
  if(boosted)assert.ok(startBoost(p));
  assert.deepEqual(leadPoint(p,.43),{x:300+290*.43,y:1200});
  for(let t=1050;t<=1450;t+=50){tick(s,.05,t);stepFit(p,.05);}
  return p;
 };
 const plain=run(false),fast=run(true);
 assert.ok(fast.x-plain.x>100&&fast.x-plain.x<175);
 assert.equal(fast.fit.boostLeft,undefined);assert.deepEqual(readFit(fast.fit),fast.fit);
 assert.equal(startBoost(fast),false);
 stepFit(fast,5.6);assert.equal(fast.fit.boostWait,undefined);
 fast.x2=null;assert.equal(startBoost(fast),false);
 fast.x2=900;assert.ok(startBoost(fast));
 resetFit(fast);assert.equal(fast.fit.boostWait,undefined);
 fast.hp=0;assert.equal(startBoost(fast),false);
});
test('damage consumes the shield before hull and only time beyond the lockout regenerates it',()=>{
 const p=fitted();impactShip(p,32,1000);
 assert.equal(p.hp,100);assert.equal(p.fit.shield,8);
 impactShip(p,14,1200);assert.equal(p.hp,94);assert.equal(p.fit.shield,0);
 stepFit(p,3.4);assert.equal(p.fit.shield,0);
 stepFit(p,.6);assert.equal(p.fit.shield,6);
 stepFit(p,10);assert.equal(p.fit.shield,40);assert.equal(p.hp,94);
});

test('the cannon hits harder but keeps a longer remaining cycle than the laser',()=>{
 const p=fitted('heavy'),q=fitted();
 for(const ship of [p,q]){
  const cell=cellCombat({side:'A',instance:crypto.randomUUID()});
  const local={pilots:{pilot:ship}};
  cell.step(local.pilots,0,1000,['A']);
  const aim={kind:'fire',target:'enemy-A',life:1};
  assert.ok(cell.fire(local,'pilot',aim,1000,['A']));
  assert.equal(cell.view(1000,['A']).enemies['enemy-A'].hp,ship===p?124:140);
  assert.ok(!cell.fire(local,'pilot',aim,1009,['A']));
  stepFit(ship,.55);
  assert.equal(weaponReady(ship,1550),ship===q);
 }
});

test('fit snapshots are bounded, copy state, and respawning preserves the selected weapon',()=>{
 const p=fitted('heavy');startWeaponCycle(p,0);
 impactShip(p,25,1000);const wire=readFit(p.fit);
 assert.notEqual(wire,p.fit);assert.deepEqual(wire,p.fit);
 assert.equal(readFit({...wire,shield:41}),null);
 assert.equal(readFit({...wire,weapon:'paper'}),null);
 assert.equal(readFit({...wire,shieldWait:3501}),null);
 assert.equal(readFit({...wire,weaponWait:-1}),null);
 resetFit(p);assert.equal(p.fit.weapon,'heavy');assert.equal(p.fit.shield,40);assert.equal(p.fit.weaponWait,800);
});

test('PvE beam ends on the rim when absorbed and still hits the center if it breaches',()=>{
 const p={x:1090,y:995,life:1,hp:100,fit:newFit({profile:'vigia',weapon:'heavy'})};
 const source={x:1080,y:820};let end;
 const shoot=t=>resolveAim({d:{...source,aim:{x:p.x,y:p.y,id:'pilot',life:1,at:t}},
  base:'A',spec:{damage:10,cadence:1900},live:[['pilot',p]],t,onBeam:(base,from,to)=>{end=to}},['pilot',p]);
 shoot(2000);
 assert.ok(Math.abs(Math.hypot(end.x-p.x,end.y-p.y)-SHIELD_VISUAL_RADIUS)<1e-7);
 assert.ok(end.y<p.y&&end.y>source.y);assert.equal(p.hp,100);
 p.fit.shield=4;
 shoot(2500);
 assert.deepEqual([end.x,end.y],[p.x,p.y]);
 assert.equal(p.fit.shield,0);assert.equal(p.hp,94);
});
