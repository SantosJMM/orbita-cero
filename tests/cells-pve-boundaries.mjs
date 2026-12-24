import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCombat} from '../dist/cells/pve/domain/combat.mjs';
import {encodeCombatSnapshot,receiveCombatSnapshot} from '../dist/cells/pve/adapters/snapshot.mjs';

const hero={x:1090,y:995,hp:100,life:1,slot:'a'};

test('headless domain dispatches reinforcement without a snapshot or transport adapter',()=>{
 const army={A2:{x:1080,y:820,home:{x:1080,y:820},a:0,hp:80,life:1,back:0,cool:0,hurt:0}};
 const pve=createCombat({army,waves:{A:8500},gates:{},readReplica:()=>undefined,onBeam:()=>{}});
 const pilots={pilot:{...hero}};
 pve.step(pilots,0,1000,['A']);
 assert.equal(army.A2.mode,'scan');
 assert.equal(army.A3,undefined);
 pve.step(pilots,0,2450,['A']);
 assert.equal(army.A3.mode,'investigate');
 assert.deepEqual(army.A3.report,{x:hero.x,y:hero.y,id:'pilot',life:1});
});

test('stationary scan payload remains backward compatible and restores relative time across clocks',()=>{
 const home={x:1080,y:820};
 const state={army:{A2:{...home,home,a:0,hp:80,life:1,mode:'scan',back:0,cool:0,hurt:0,patrol:2,
  scan:{id:'pilot',life:1,x:1090,y:995,at:2450}}},waves:{A:1300},gates:{A:1150},shots:[]};
 const payload=JSON.parse(JSON.stringify(encodeCombatSnapshot(state,1000,['A'])));
 assert.deepEqual(payload,{units:{A2:{...home,home,a:0,hp:80,life:1,mode:'scan',wait:0,cooldown:0,
  flashing:false,patrol:2,scan:{id:'pilot',life:1,x:1090,y:995,wait:1450}}},next:{A:300},gap:{A:150},shots:[]});
 const replica={replica:{},remoteWaves:{},remoteGates:{},remoteShots:{}};
 receiveCombatSnapshot(replica,payload,27000,['A'],id=>id==='pilot');
 assert.equal(replica.replica.A2.scan.at,28450);
 assert.equal(replica.remoteWaves.A,27300);
 assert.equal(replica.remoteGates.A,27150);
 assert.equal(state.army.A2.scan.at,2450);
});

test('each declared spawn profile selects a distinct strategy, not a suffix from its ID',async()=>{
 const {enemyProfiles,spawnSlots,stats,slotsForSimulation}=await import('../dist/cells/pve/domain/profiles.mjs');
 const {enemyStrategies}=await import('../dist/cells/pve/domain/behaviors/index.mjs');
 assert.deepEqual(Object.keys(enemyStrategies).sort(),Object.keys(enemyProfiles).sort());
 assert.equal(new Set(Object.values(enemyStrategies)).size,3);
 for(const [id,record] of Object.entries(spawnSlots)){
  assert.equal(stats(id),enemyProfiles[record.type]);
  assert.equal(typeof enemyStrategies[record.type],'function');
 }
 assert.equal(stats('not-a-slot3'),undefined);
 assert.deepEqual(slotsForSimulation('A'),['A','A2','B2','A3','A4']);
 assert.deepEqual(slotsForSimulation('B'),['B','A2','B2','B3','B4']);
});
