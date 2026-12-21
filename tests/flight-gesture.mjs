import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HOLD_MS,MOUSE_STILL_HOLD_MS,beginFlightPress,updateFlightPress,finishFlightPress,shouldSteerFlightPress} from '../dist/flight-gesture.js';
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

test('a 220 ms desktop click on the arena detours the rock instead of starting manual steering',()=>{
 const event=input('mouse'),point={x:620,y:180};
 const state=fresh(1),id='pilot';
 join(state,id,1000);
 const pilot=state.pilots[id],rocks=sectorOf(1).rocks;
 assert.equal(clearLeg(pilot,point,rocks),false);
 const press=beginFlightPress(event,point,1000,pilot.life);
 assert.equal(shouldSteerFlightPress(press,1140),false);
 updateFlightPress(press,{...event,clientX:event.clientX+4,clientY:event.clientY+3});
 assert.equal(shouldSteerFlightPress(press,1210),false);
 const command=finishFlightPress(press,event,1220,{life:pilot.life});
 assert.deepEqual(command,{kind:'waypoint',...point});
 action(state,id,command,1220);
 assert.ok(pilot.route.length>1);
 assert.ok(clearLeg(pilot,pilot.route[0],rocks));
});

test('deliberate desktop steering and touch holds keep separate semantics',()=>{
 const point={x:620,y:180},mouse=input('mouse'),touch=input('touch');
 const stationary=beginFlightPress(mouse,point,0,1);
 assert.equal(shouldSteerFlightPress(stationary,MOUSE_STILL_HOLD_MS-1),false);
 assert.equal(shouldSteerFlightPress(stationary,MOUSE_STILL_HOLD_MS),true);
 assert.equal(finishFlightPress(stationary,mouse,MOUSE_STILL_HOLD_MS,{life:1}),null);
 const drag=beginFlightPress(mouse,point,0,1);
 updateFlightPress(drag,{...mouse,clientX:mouse.clientX+36});
 assert.equal(shouldSteerFlightPress(drag,HOLD_MS),true);
 drag.steering=true;
 assert.deepEqual(finishFlightPress(drag,mouse,220,{life:1}),{kind:'stop'});
 const heldTouch=beginFlightPress(touch,point,0,1);
 assert.equal(shouldSteerFlightPress(heldTouch,HOLD_MS),true);
 assert.equal(finishFlightPress(heldTouch,touch,220,{life:1}),null);
});

test('delayed pointerup processing preserves the actual click interval',()=>{
 const mouse={...input('mouse'),timeStamp:1000},point={x:620,y:180};
 const press=beginFlightPress(mouse,point,1070,1);
 assert.deepEqual(finishFlightPress(press,{...mouse,timeStamp:1120},1490,{life:1}),{kind:'waypoint',...point});
});
