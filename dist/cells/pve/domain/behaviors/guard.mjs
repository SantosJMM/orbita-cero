import {docked,distance,obstruction} from '../../../../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../../../../lab-geometry.js?v=2-v40';
import {bounds,clamp,near,walk} from '../arena.mjs?v=3-v72';
import {attack,provoked,resolveAim} from './shared.mjs?v=4-v74';

const offsets=[[-80,-60],[-34,70],[78,52],[30,-70]];

export function stepGuard(ctx){
 const {d,k,base,spec,live,dt,t,mates}=ctx;
 const alert=provoked(ctx,d.home),homeRange=distance(d,d.home);
 if(homeRange>spec.leash)d.returning=true;
 if(d.returning&&homeRange<105)d.returning=false;
 const tracked=live.find(([id,p])=>id===d.tracking&&distance(p,d.home)<=spec.detect+45);
 const intruder=tracked||live.map(v=>[distance(v[1],d),v]).filter(([, [,p]])=>
  distance(p,d.home)<=spec.detect&&!obstruction(d,p,LAB_SECTOR)).sort((a,b)=>a[0]-b[0])[0]?.[1];
 const chosen=!d.returning&&(alert||intruder);
 if(resolveAim(ctx,chosen))return;
 if(chosen){attack(ctx,chosen);return;}

 if(homeRange>spec.detect*.65)d.returning=true;
 d.mode=d.returning?'return':'patrol';
 const p=d.patrol??0,[dx,dy]=offsets[p];
 const patrol={x:clamp(d.home.x+dx,...bounds(k)),y:clamp(d.home.y+dy,36,1964)};
 const point=d.returning||!near(patrol.x,patrol.y)||docked(patrol,LAB_SECTOR)?d.home:patrol;
 if(distance(d,point)<12)d.patrol=(p+1)%4;
 walk(d,point,base,spec.speed*.43,dt,t,mates);
}
