import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allPilots,joinWorld,newWorld,pilotFor,viewOf,worldSnapshot} from '../dist/world.js';
import {action,tick,DRONE,DOCK} from '../dist/sim.js';
import {makeCheckpoint,restoreCheckpoint} from '../dist/match-save.js';
const d=(droneKills,assists,deliveries)=>({droneKills,assists,deliveries});
const a='e0dd9a56-a430-41af-af6b-f3c51fa584f2',b='8077cf74-fe6c-41d5-b785-676f47c8c57b';
function setup(){
 const w=newWorld();
 joinWorld(w,a,1000);joinWorld(w,b,1000);
 return {w,s:w.sectors[1],p:pilotFor(w,a),q:pilotFor(w,b)};
}
function shot(s,id,t){
 action(s,id,{kind:'target',target:DRONE,life:s.drone.life},t);
 action(s,id,{kind:'fire',target:DRONE,life:s.drone.life},t);
}
test('damage, finishing blow and delivery are attributed separately; both players see the same shared totals',()=>{
 const {w,s,p,q}=setup();
 Object.assign(p,{x:DOCK.x+120,y:DOCK.y-35});Object.assign(q,{x:DOCK.x+120,y:DOCK.y-65});
 Object.assign(s.drone,{x:DOCK.x+125,y:DOCK.y-47,hp:60});
 shot(s,a,1050);shot(s,a,1700);shot(s,b,1720);
 assert.equal(s.drone.hp,0);
 assert.equal(s.droneKills,1);
 assert.deepEqual(viewOf(w,a).selfStats,d(0,1,0));
 assert.deepEqual(viewOf(w,b).selfStats,d(1,0,0));
 // A later click on this same dead drone must not award another kill.
 shot(s,b,2300);
 assert.deepEqual(viewOf(w,b).selfStats,d(1,0,0));
 // Position the assisting pilot nearest the dropped core, then dock.
 Object.assign(p,{x:s.cores[0].x,y:s.cores[0].y});tick(s,0,2320);
 assert.equal(s.cores[0].carrier,a);
 Object.assign(p,{x:DOCK.x,y:DOCK.y});tick(s,0,2400);tick(s,0,2450);
 assert.deepEqual(viewOf(w,a).selfStats,d(0,1,1));
 assert.deepEqual(viewOf(w,b).selfStats,d(1,0,0));
 for(const id of [a,b]){
  assert.equal(viewOf(w,id).deliveries,1);assert.equal(viewOf(w,id).droneKills,1);
 }
});
test('an assisted encounter, attribution and legacy totals survive a reload and role rotation',()=>{
 const {w,s,p}=setup();
 delete s.pilotStats;delete s.drone.hitMask;s.droneKills=11;s.deliveries=9;
 assert.equal(worldSnapshot(w),true);
 assert.deepEqual(viewOf(w,a).selfStats,d(0,0,0));
 Object.assign(p,{x:DOCK.x+120,y:DOCK.y-55});
 Object.assign(s.drone,{x:DOCK.x+126,y:DOCK.y-86,hp:40});
 shot(s,a,1100);assert.equal(s.drone.hitMask,1);
 const snap=makeCheckpoint(w,1200);
 const after=restoreCheckpoint({...snap,hostSlot:'b'},b,a,3000);
 const zone=after.sectors[1];
 Object.assign(pilotFor(after,b),{x:DOCK.x+125,y:DOCK.y-60});
 shot(zone,b,3150);
 assert.deepEqual(viewOf(after,a).selfStats,d(0,1,0));
 assert.deepEqual(viewOf(after,b).selfStats,d(1,0,0));
 assert.equal(viewOf(after,a).droneKills,12);
 assert.equal(viewOf(after,b).deliveries,9);
 // After a respawn, old contributors must not earn credit again.
 zone.cores=[];tick(zone,0,8000);
 assert.equal(zone.drone.hitMask,0);
 Object.assign(zone.drone,{x:DOCK.x+125,y:DOCK.y-85,hp:20});
 shot(zone,b,8700);
 assert.deepEqual(viewOf(after,a).selfStats,d(0,1,0));
 assert.deepEqual(viewOf(after,b).selfStats,d(2,0,0));
 assert.equal(Object.keys(allPilots(after)).length,2);
});
test('individual stats roll up across sectors and reject invalid replica counters',()=>{
 const {w}=setup();
 w.sectors[1].pilotStats.a=d(3,0,2);w.sectors[2].pilotStats.a=d(1,2,1);
 w.sectors[1].pilotStats.b=d(5,1,0);
 assert.deepEqual(viewOf(w,a).selfStats,d(4,2,3));
 assert.deepEqual(viewOf(w,b).selfStats,d(5,1,0));
 assert.equal(worldSnapshot(w),true);
 w.sectors[2].pilotStats.a.assists=-1;
 assert.equal(worldSnapshot(w),false);
});
