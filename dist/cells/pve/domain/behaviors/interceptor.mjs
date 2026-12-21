import {distance,obstruction} from '../../../../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../../../../lab-geometry.js?v=2-v40';
import {copyPoint,walk} from '../arena.mjs?v=2';
import {SEARCH_MS} from '../profiles.mjs?v=2';
import {attack,resolveAim,sidestep} from './shared.mjs?v=1';

export function stepInterceptor(ctx){
 const {d,k,spec,live,dt,t,mates}=ctx;
 if(d.returning&&distance(d,d.home)<105)d.returning=false;
 if(t>=d.searchUntil||!d.report){
  d.mode='withdraw';d.aim=null;d.tracking=null;
  walk(d,d.home,k,spec.speed,dt,t,mates);
  if(distance(d,d.home)<16||t>=(d.searchUntil??t)+SEARCH_MS){d.hp=0;d.back=0;d.retired=true;}
  return;
 }
 // The report is a waypoint, not a live position feed.
 const seen=live.find(([id,p])=>id===d.report.id&&p.life===d.report.life&&
  distance(d,p)<=spec.detect&&!obstruction(d,p,LAB_SECTOR));
 if(!seen){
  d.mode='investigate';d.aim=null;d.tracking=null;
  walk(d,d.report,k,spec.speed,dt,t,mates);
  return;
 }
 const [id,p]=seen;
 d.report={...copyPoint(p),id,life:p.life};
 if(!resolveAim(ctx,seen))attack(ctx,seen,sidestep);
}
