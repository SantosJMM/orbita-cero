import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EMPTY_COMBAT_READOUT,projectCombatReadout,patchCombatSignals} from '../dist/ui/combat-readout.mjs';
import {newFit} from '../dist/cells/ships/loadout.mjs';
import {DRONE} from '../dist/sim.js';

test('fitted flight renders shield and weapon phases without reporting fractional progress',()=>{
 const own={hp:100,fit:newFit({profile:'vigia',weapon:'heavy'})};
 const read=()=>projectCombatReadout({cells:true,own});
 assert.deepEqual(read(),{...EMPTY_COMBAT_READOUT,fitted:true,shield:40,weapon:'Cañón pesado'});
 Object.assign(own.fit,{shield:29.9,shieldWait:2480,weaponWait:310});
 assert.equal(read().shield,29);
 assert.equal(read().shieldStatus,'Recarga en 3 s');
 assert.equal(read().weapon,'Cañón pesado · Recargando');
 Object.assign(own.fit,{shieldWait:0,weaponWait:0});assert.equal(read().shieldStatus,'Recuperando escudo');
 own.fit.weaponModule='amplifier';
 assert.equal(read().weapon,'Cañón pesado · 45 daño');
 own.hp=0;assert.equal(read().shieldStatus,'');
 assert.deepEqual(projectCombatReadout({own}),EMPTY_COMBAT_READOUT);
});

test('lock labels and enemy capability briefs stay compatible across modes',()=>{
 assert.equal(projectCombatReadout({targetId:DRONE,target:{hp:160}}).target,'Blanco: Dron hostil');
 assert.equal(projectCombatReadout({targetId:'peer',target:{hp:50,slot:'b'}}).target,'Blanco: Piloto Ámbar');
 const guard={kind:'guard',hp:120,maxHP:160};
 const lock=projectCombatReadout({cells:true,targetId:'enemy-A',target:guard});
 assert.equal(lock.target,'Blanco: Guardia · 120/160');
 assert.match(lock.brief,/Defensa territorial/);
 assert.deepEqual(projectCombatReadout({cells:true,targetId:'enemy-A',target:{...guard,hp:0}}),EMPTY_COMBAT_READOUT);
});

test('unchanged snapshots trigger no signal writes; a shield hit does not dirty the target',()=>{
 const changes=[];
 const signals=Object.fromEntries(Object.entries(EMPTY_COMBAT_READOUT).map(([key,value])=>
  [key,{get val(){return value;},set val(next){value=next;changes.push(key);}}]));
 patchCombatSignals(signals,{...EMPTY_COMBAT_READOUT});
 assert.deepEqual(changes,[]);
 const own={hp:100,fit:newFit({profile:'vigia',weapon:'laser'})};
 const select={cells:true,targetId:'enemy-A',target:{kind:'guard',hp:160,maxHP:160},own};
 patchCombatSignals(signals,projectCombatReadout(select));changes.length=0;
 patchCombatSignals(signals,projectCombatReadout(structuredClone(select)));
 assert.deepEqual(changes,[]);
 own.fit.shield=30;
 patchCombatSignals(signals,projectCombatReadout(select));
 assert.deepEqual(changes,['shield','shieldStatus']);
});
