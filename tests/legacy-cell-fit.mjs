import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCellNode,P01,P03} from '../dist/cells/cells-node.mjs';
import {newFit,SHIELD_VISUAL_RADIUS} from '../dist/cells/ships/loadout.mjs';
import {resolveAim} from '../dist/cells/pve/domain/behaviors/shared.mjs';

function legacy(){
 let t=24000;const session=crypto.randomUUID();
 const init=(side,more={})=>createCellNode({side,session,instance:crypto.randomUUID(),
  playable:true,managed:true,combat:true,clock:()=>t,...more});
 const A=init('A'),B=init('B');
 return {now:t,setup:[A.save(),B.save()],init};
}
const equipment={profile:'vigia',weapon:'heavy'};
const pilot=(n,id)=>n.world().sectors[1].pilots[id];

test('opening old two-seat checkpoints equips both coasted-in seats without resetting hull, life or position',()=>{
 const {now,setup:[savedA,savedB],init}=legacy();
 Object.assign(savedA.pilots[P01],{x:1338,y:611,hp:57,life:7,cool:now+295});
 Object.assign(savedB.pilots[P03],{x:1744,y:901,hp:0,life:4});
 const A=init('A',{loadout:equipment,restore:structuredClone(savedA)});
 const B=init('B',{loadout:equipment,restore:structuredClone(savedB)});
 const a=pilot(A,P01),b=pilot(B,P03);
 assert.deepEqual([a.x,a.y,a.hp,a.life],[1338,611,57,7]);
 assert.deepEqual([a.fit.shield,a.fit.weaponWait,a.fit.weapon],[40,295,'laser']);
 assert.deepEqual([b.x,b.y,b.hp,b.life,b.fit.shield],[1744,901,0,4,0]);
 assert.equal(savedA.pilots[P01].fit,undefined);
});

test('restoring the existing solo simulator equips an unfitted legacy pilot and never refills a saved fit',()=>{
 const {setup:[old],init}=legacy();
 const {setup:[,other]}=legacy();
 const fitted={...newFit(equipment),shield:7,shieldWait:2670};
 old.pilots[P01].fit=fitted;
 old.pilots[P03]=other.pilots[P03];
 old.solo={side:'A',epoch:5};old.run=true;
 const n=init('A',{loadout:equipment,restore:structuredClone(old)});
 assert.deepEqual(pilot(n,P01).fit,fitted);
 assert.equal(pilot(n,P03).fit.shield,40);
 assert.equal(pilot(n,P03).fit.weapon,'laser');
 assert.equal(n.inspect().solo.epoch,5);
});

test('PvE beam ends on the rim when absorbed and still hits the center if it breaches',()=>{
 const p={x:1090,y:995,life:1,hp:100,fit:newFit(equipment)};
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
