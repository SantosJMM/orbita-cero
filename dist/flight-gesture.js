// Tap/click chooses the world point under the pointer when it landed.
// Touch keeps its existing hold timing. A desktop press without travel gets
// extra time so an ordinary, slightly slow click isn't mistaken for steering.
export const HOLD_MS=140;
export const MOUSE_STILL_HOLD_MS=360;
const TAP_TRAVEL=14;

const eventTime=e=>Number.isFinite(e?.timeStamp)&&e.timeStamp>=0?e.timeStamp:null;
const holdThreshold=press=>press.mouse&&!press.moved?MOUSE_STILL_HOLD_MS:HOLD_MS;

export function beginFlightPress(event,point,at,life){
 return {pointerId:event.pointerId,px:event.clientX,py:event.clientY,
  originX:event.clientX,originY:event.clientY,destination:point,start:at,eventStart:eventTime(event),
  life,mouse:event.pointerType==='mouse',steering:false,moved:false};
}

export function updateFlightPress(press,event){
 press.px=event.clientX;press.py=event.clientY;
 if(travel(press,event)>TAP_TRAVEL)press.moved=true;
}

export function shouldSteerFlightPress(press,at){
 return press.steering||at-press.start>=holdThreshold(press);
}

function travel(press,event){
 return Math.hypot(event.clientX-press.originX,event.clientY-press.originY);
}

export function finishFlightPress(press,event,at,{cancel=false,life}={}){
 if(press.life!==life)return null;
 if(press.steering)return {kind:'stop'};
 if(cancel||!event||press.moved||travel(press,event)>TAP_TRAVEL)return null;
 // Use the pointer-event interval for release when available; a busy render
 // thread must not turn a short click into a hold just by processing it late.
 const end=eventTime(event);
 const elapsed=press.eventStart!==null&&end!==null&&end>=press.eventStart?end-press.eventStart:at-press.start;
 if(elapsed>=holdThreshold(press))return null;
 return {kind:'waypoint',...press.destination};
}
