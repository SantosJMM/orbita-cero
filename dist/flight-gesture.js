// A short press chooses the world point that was under the pointer when it
// landed. A held press hands control to steering, never to the route planner.
export const HOLD_MS=140;
const TAP_TRAVEL=14;

export function beginFlightPress(event,point,at,life){
 return {pointerId:event.pointerId,px:event.clientX,py:event.clientY,
  originX:event.clientX,originY:event.clientY,destination:point,start:at,life,steering:false,moved:false};
}

export function updateFlightPress(press,event){
 press.px=event.clientX;press.py=event.clientY;
 if(travel(press,event)>TAP_TRAVEL)press.moved=true;
}

function travel(press,event){
 return Math.hypot(event.clientX-press.originX,event.clientY-press.originY);
}

export function finishFlightPress(press,event,at,{cancel=false,life}={}){
 if(press.life!==life)return null;
 if(press.steering)return {kind:'stop'};
 if(cancel||!event||press.moved||at-press.start>=HOLD_MS||travel(press,event)>TAP_TRAVEL)return null;
 return {kind:'waypoint',...press.destination};
}
