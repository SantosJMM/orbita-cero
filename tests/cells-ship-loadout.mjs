import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cellCombat} from '../dist/cells/cells-pve.mjs';
import {impactShip,newFit,readFit,resetFit,startWeaponCycle,stepFit,weaponReady} from '../dist/cells/ships/loadout.mjs';

const fitted=(weapon='laser')=>({id:'pilot',x:1365,y:582,hp:100,life:1,slot:'a',fit:newFit({profile:'vigia',weapon})});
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
