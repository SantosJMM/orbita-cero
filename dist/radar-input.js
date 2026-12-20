import {TAP_TRAVEL} from './touch-aim.js?v=1';

export function radarBounds(element){
 const {left:x,top:y,width:w,height:h}=element.getBoundingClientRect();
 return w>0&&h>0?{x,y,w,h}:null;
}

function radarPoint(bounds,event){
 if(!bounds)return null;
 const x=(event.clientX-bounds.x)/bounds.w,y=(event.clientY-bounds.y)/bounds.h;
 return x>=0&&x<=1&&y>=0&&y<=1?{x,y}:null;
}

export function bindRadarInput(element,{onWaypoint,onTouch,canUse}){
 let press=null;
 const cancel=event=>{
  if(!press||(event&&event.pointerId!==press.id))return;
  const {id}=press;
  press=null;
  if(element.hasPointerCapture(id))element.releasePointerCapture(id);
 };
 const withinTravel=event=>Math.hypot(event.clientX-press.x,event.clientY-press.y)<=TAP_TRAVEL;
 element.addEventListener('pointerdown',event=>{
  if(press||event.isPrimary===false||event.button!==0||!canUse()||!radarPoint(radarBounds(element),event))return;
  if(event.pointerType==='touch')onTouch();
  press={id:event.pointerId,x:event.clientX,y:event.clientY};
  element.setPointerCapture(event.pointerId);
 });
 element.addEventListener('pointermove',event=>{
  if(event.pointerId===press?.id&&!withinTravel(event))cancel(event);
 });
 element.addEventListener('pointerup',event=>{
  if(event.pointerId!==press?.id)return;
  const point=withinTravel(event)?radarPoint(radarBounds(element),event):null;
  cancel(event);
  if(point&&canUse())onWaypoint(point);
 });
 element.addEventListener('pointercancel',cancel);
 element.addEventListener('lostpointercapture',cancel);
 element.addEventListener('contextmenu',event=>event.preventDefault());
 return cancel;
}
