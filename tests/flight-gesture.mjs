import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HOLD_MS,beginFlightPress,updateFlightPress,finishFlightPress} from '../dist/flight-gesture.js';
import {fresh,join,action} from '../dist/sim.js?v=waypoint1';
import {sectorOf} from '../dist/sectors.js?v=1';
import {clearLeg} from '../dist/nav.js';

const input=pointerType=>({pointerId:7,pointerType,clientX:200,clientY:145});
for(const type of ['touch','mouse']){
 test(type+' on the main map plans a route around the obstacle',()=>{
  const state=fresh(1),id='pilot',event=input(type);
  join(state,id,1000);
  const pilot=state.pilots[id],rocks=sectorOf(1).rocks;
  const point={x:680,y:110};
  assert.equal(clearLeg(pilot,point,rocks),false);
  const press=beginFlightPress(event,point,1000,pilot.life);
  const command=finishFlightPress(press,event,1050,{life:pilot.life});
  assert.deepEqual(command,{kind:'waypoint',...point});
  action(state,id,command,1050);
  assert.equal(pilot.routeKind,'waypoint');
  assert.ok(pilot.route.length>=2);
 });
}

test('held steering stops at release without planning a route; a stalled frame cannot turn a hold into a tap',()=>{
 const event=input('touch'),press=beginFlightPress(event,{x:680,y:110},0,1);
 assert.equal(finishFlightPress(press,event,HOLD_MS,{life:1}),null);
 press.steering=true;
 assert.deepEqual(finishFlightPress(press,event,HOLD_MS+30,{life:1}),{kind:'stop'});
 assert.deepEqual(finishFlightPress(press,null,HOLD_MS+30,{life:1,cancel:true}),{kind:'stop'});
 assert.equal(finishFlightPress(press,event,HOLD_MS+30,{life:2}),null);
});

test('a drag back to the original point and a cancelled tap do not start a route',()=>{
 const event=input('mouse'),press=beginFlightPress(event,{x:680,y:110},0,1);
 assert.equal(finishFlightPress(press,event,40,{life:1,cancel:true}),null);
 updateFlightPress(press,{...event,clientX:240});
 updateFlightPress(press,event);
 assert.equal(finishFlightPress(press,event,70,{life:1}),null);
});
