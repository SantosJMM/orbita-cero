import {docked,distance,obstruction} from '../../../../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../../../../lab-geometry.js?v=2-v40';
import {copyPoint,escapePoint,near,positions,walk} from '../arena.mjs?v=3-v72';
import {scoutBounds,seam} from '../scout-transfer.mjs?v=3-v72';
import {ESCAPE_REPLAN,slotFor} from '../profiles.mjs?v=3-v72';
import {attack,provoked,resolveAim,sidestep} from './shared.mjs?v=4-v74';

function scanScout(d,spec,live,alert,t,reinforcementActive){
 const critical=d.hp<=spec.maxHP*spec.retreatFraction;
 const contacts=critical?(alert&&!obstruction(d,alert[1],LAB_SECTOR)?[alert]:[]):live.filter(([,p])=>distance(d,p)<=spec.detect&&!obstruction(d,p,LAB_SECTOR));
 const contact=d.scan?contacts.find(([id,p])=>id===d.scan.id&&p.life===d.scan.life):
  [...contacts].sort((a,b)=>distance(d,a[1])-distance(d,b[1]))[0];
 if(d.scan&&!contact){d.scan=null;d.scanAfter=t+1200;}
 const sheltered=critical&&d.escape&&distance(d,d.escape)<24;
 if(!d.scan&&contact&&!reinforcementActive&&t>=(d.scanAfter??0)&&(!alert||sheltered)){
  const [id,p]=contact;
  d.scan={id,life:p.life,at:t+spec.scanMs,x:p.x,y:p.y};
 }
 if(d.scan){
  d.mode='scan';d.aim=null;d.tracking=null;
  if(t<d.scan.at)return {waiting:true};
  d.scan=null;
  const [id,p]=contact;
  return {report:{kind:'ScoutReported',id,life:p.life,...copyPoint(p)}};
 }
 return {};
}

export function stepScout(ctx){
 const {d,base,spec,live,dt,t,mates,reinforcementActive,onReport,onCross}=ctx;
 const alert=provoked(ctx,d),critical=d.hp<=spec.maxHP*spec.retreatFraction;
 const {waiting,report}=scanScout(d,spec,live,alert,t,reinforcementActive);
 if(waiting)return;
 if(report)onReport(report);

 // The lane at y=1280 goes around the safe zone after a local patrol circuit.
 if(d.travel&&!alert&&!critical){
  d.mode='patrol';d.aim=null;d.tracking=null;
  const point={x:seam,y:1280};
  walk(d,point,base,spec.speed*.84,dt,t,mates,scoutBounds(base));
  if(Math.abs(d.x-seam)<7&&Math.abs(d.y-point.y)<10){d.x=seam;onCross();}
  return;
 }
 const patrolSlot=slotFor(base,'scout');
 if(critical){
  const threat=alert?.[1];
  d.mode='retreat';d.aim=null;d.tracking=null;
  if(!d.escape||(threat&&t>=d.escapeAt&&distance(d,threat)<200)){
   d.escape=escapePoint(patrolSlot,d,threat);d.escapeAt=t+ESCAPE_REPLAN;d.route=null;
  }
  walk(d,d.escape,base,spec.speed*1.3,dt,t,mates);
  return;
 }

 if(d.returning)d.returning=false;
 if(resolveAim(ctx,alert))return;
 if(alert){attack(ctx,alert,sidestep);return;}
 d.mode='patrol';
 const p=d.patrol??0,patrol=positions[patrolSlot][(p+1)%4];
 const clear=near(patrol.x,patrol.y)&&!docked(patrol,LAB_SECTOR);
 if(!clear)d.patrol=(p+1)%4;
 const point=clear?patrol:d.home;
 if(distance(d,point)<12){
  d.patrol=(p+1)%4;
  if(p===3)d.travel=true;
 }
 walk(d,point,base,spec.speed*.68,dt,t,mates);
}
