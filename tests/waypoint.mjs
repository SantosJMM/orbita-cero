import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planWaypoint,clearLeg} from '../dist/nav.js';
import {fresh,join,action,tick,W,H} from '../dist/sim.js?v=waypoint1';
import {sectorOf} from '../dist/sectors.js?v=1';
import {validInput} from '../dist/room.js';
const id='36c4699a-7966-4f94-9d94-028d6f6929ec';
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const examples=[
 {sector:1,start:{x:400,y:595},goal:{x:680,y:110}},
 {sector:2,start:{x:295,y:507},goal:{x:675,y:232}},
];
for(const {sector,start,goal} of examples){
 test('radar autonav avoids the actual obstacles in sector '+sector,()=>{
  const geo=sectorOf(sector),s=fresh(sector);join(s,id,1e6);
  const p=s.pilots[id];Object.assign(p,start);
  s.drone.cool=9e6;
  assert.equal(clearLeg(start,goal,geo.rocks),false);
  action(s,id,{kind:'waypoint',...goal},1e6);
  assert.ok(p.route.length>=2);
  let leg=start;
  for(const next of p.route){
   assert.ok(clearLeg(leg,next,geo.rocks));leg=next;
  }
  for(let n=1;n<=150&&p.route;n++){
   join(s,id,1e6+n*50);tick(s,.05,1e6+n*50);
   assert.ok(geo.rocks.every(r=>distance(p,r)>r.r+11));
  }
  assert.equal(p.dockStatus,'arrived');assert.ok(distance(p,goal)<2);
 });
}
test('a tap inside a rock yields a reachable point outside its hull and buffer',()=>{
 const sector=sectorOf(1),r=sector.rocks[0],start={x:400,y:595};
 const plan=planWaypoint(start,r,sector.rocks,W,H);
 assert.equal(plan.goal.adjusted,true);
 assert.ok(distance(plan.goal,r)>r.r+17);
 assert.ok(distance(plan.goal,r)<r.r+25);
 assert.deepEqual(plan.legs.at(-1),{x:plan.goal.x,y:plan.goal.y});
});
test('manual flight clears the radar goal and invalid numbers never start a route',()=>{
 const s=fresh();join(s,id,1e6);
 const p=s.pilots[id];
 assert.equal(validInput({kind:'waypoint',x:NaN,y:0}),false);
 assert.equal(validInput({kind:'waypoint',x:100,y:100,sector:1,visit:0}),true);
 action(s,id,{kind:'waypoint',x:680,y:110},1e6);
 assert.ok(p.routeGoal);
 action(s,id,{kind:'move',x:780,y:390},1e6+50);
 assert.equal(p.route,null);assert.equal(p.routeGoal,null);
 assert.equal(p.x2,780);
});
