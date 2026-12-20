import {targetClick} from './target-click.js?v=9';

export const TAP_TRAVEL=14;
const TAP_DURATION=360;
const DOUBLE_TAP_MS=340;
const DOUBLE_TAP_TRAVEL=44;

export function touchAim(previous,press,release,selected){
 if(press.moved||release.at-press.at>TAP_DURATION||
    Math.hypot(release.x-press.x,release.y-press.y)>TAP_TRAVEL)return {kind:'ignore',previous:null};
 const next={key:press.key,x:release.x,y:release.y,at:release.at};
 const same=previous?.key===next.key&&next.at-previous.at>=0&&next.at-previous.at<=DOUBLE_TAP_MS&&
  Math.hypot(next.x-previous.x,next.y-previous.y)<=DOUBLE_TAP_TRAVEL;
 const count=same?previous.count+1:1;
 const plan=targetClick(same?previous:null,{key:next.key,count},selected);
 return {kind:plan.kind,previous:{...next,count}};
}
