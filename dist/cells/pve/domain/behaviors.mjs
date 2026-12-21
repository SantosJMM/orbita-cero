// State transitions for individual NPC roles. Reports are resolved by the
// authoritative simulation immediately in the same tick, never by the renderer.
import {docked,distance,obstruction} from '../../../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../../../lab-geometry.js?v=2-v40';
import {bounds,clamp,copyPoint,escapePoint,near,positions,walk} from './arena.mjs?v=1';
import {scoutBounds,seam} from './scout-transfer.mjs?v=1';
import {SCAN_MS,SEARCH_MS,ESCAPE_REPLAN} from './profiles.mjs?v=1';

function scanScout(d,spec,live,alert,t,reinforcementActive){
 const critical=d.hp<=spec.maxHP/4;
 const contacts=critical?(alert&&!obstruction(d,alert[1],LAB_SECTOR)?[alert]:[]):live.filter(([,p])=>distance(d,p)<=spec.detect&&!obstruction(d,p,LAB_SECTOR));
 const contact=d.scan?contacts.find(([id,p])=>id===d.scan.id&&p.life===d.scan.life):
  [...contacts].sort((a,b)=>distance(d,a[1])-distance(d,b[1]))[0];
 if(d.scan&&!contact){d.scan=null;d.scanAfter=t+1200;}
 const sheltered=critical&&d.escape&&distance(d,d.escape)<24;
 if(!d.scan&&contact&&!reinforcementActive&&t>=(d.scanAfter??0)&&(!alert||sheltered)){
  const [id,p]=contact;
  d.scan={id,life:p.life,at:t+SCAN_MS,x:p.x,y:p.y};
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

function pursueReport(d,k,spec,live,dt,t,mates){
 if(t>=d.searchUntil||!d.report){
  d.mode='withdraw';d.aim=null;d.tracking=null;
  walk(d,d.home,k,spec.speed,dt,t,mates);
  if(distance(d,d.home)<16||t>=(d.searchUntil??t)+SEARCH_MS){d.hp=0;d.back=0;d.retired=true;}
  return null;
 }
 // The report is a waypoint, not a live position feed.
 const seen=live.find(([id,p])=>id===d.report.id&&p.life===d.report.life&&
  distance(d,p)<=spec.detect&&!obstruction(d,p,LAB_SECTOR));
 if(seen){
  const [id,p]=seen;d.report={...copyPoint(p),id,life:p.life};
  return seen;
 }else{
  d.mode='investigate';d.aim=null;d.tracking=null;
  walk(d,d.report,k,spec.speed,dt,t,mates);
  return null;
 }
}

export function updateEnemy({d,k,base,spec,live,dt,t,mates,reinforcementActive,onReport,onBeam,onCross}){
 const alert=t<d.alertUntil&&live.find(([id,p])=>id===d.alert&&p.life===(d.alertLife??p.life)&&distance(p,spec.kind==='scout'?d:d.home)<spec.leash);
 if(spec.kind==='scout'){
  const {waiting,report}=scanScout(d,spec,live,alert,t,reinforcementActive);
  if(waiting)return;
  if(report)onReport(report);
  // The lane at y=1280 takes scouts around the central safe zone. Each
  // patrol completes a survey leg in its own cell before trying the border.
  if(d.travel&&!alert&&d.hp>spec.maxHP/4){
   d.mode='patrol';d.aim=null;d.tracking=null;
   const point={x:seam,y:1280};
   walk(d,point,base,spec.speed*.84,dt,t,mates,scoutBounds(base));
   if(Math.abs(d.x-seam)<7&&Math.abs(d.y-point.y)<10){
    d.x=seam;
    onCross();
   }
   return;
  }
 }
 if(spec.kind==='scout'&&d.hp<=spec.maxHP/4){
  const threat=alert?.[1];
  d.mode='retreat';d.aim=null;d.tracking=null;
  if(!d.escape||(threat&&t>=d.escapeAt&&distance(d,threat)<200)){
   d.escape=escapePoint(base+'2',d,threat);d.escapeAt=t+ESCAPE_REPLAN;d.route=null;
  }
  walk(d,d.escape,base,spec.speed*1.3,dt,t,mates);
  return;
 }
 const homeRange=distance(d,d.home);
 if(spec.kind!=='scout'&&homeRange>spec.leash)d.returning=true;
 if(d.returning&&(homeRange<105||spec.kind==='scout'))d.returning=false;
 const tracked=live.find(([id,p])=>id===d.tracking&&distance(p,d.home)<=spec.detect+45);
 const intruder=spec.kind==='guard'&&(tracked||live.map(v=>[distance(v[1],d),v]).filter(([, [,p]])=>
  distance(p,d.home)<=spec.detect&&!obstruction(d,p,LAB_SECTOR)).sort((a,b)=>a[0]-b[0])[0]?.[1]);
 let intercepted=null;
 if(spec.kind==='interceptor'){
  intercepted=pursueReport(d,k,spec,live,dt,t,mates);
  if(!intercepted)return;
 }
 const chosen=intercepted||(!d.returning&&(alert||intruder));
 d.tracking=chosen?.[0]??null;
 // Stop charging if the target disengages into safety or leaves the territory.
 if(d.aim&&(d.aim.id!==chosen?.[0]||d.aim.life!==chosen?.[1]?.life)){d.aim=null;d.cool=t+350;}
 if(d.aim){
  d.mode='aim';
  const aim=d.aim;
  if(t<aim.at)return;
  d.aim=null;d.cool=t+spec.cadence;
  const rock=obstruction(d,aim,LAB_SECTOR);
  onBeam(base,d,rock??aim,t,'drone',Boolean(rock),spec.kind);
  const victim=live.find(([id,p])=>id===aim.id&&p.life===aim.life)?.[1];
  if(victim&&!rock&&distance(victim,aim)<=34&&!obstruction(d,victim,LAB_SECTOR)){
   victim.hp=Math.max(0,victim.hp-spec.damage);victim.hurt=t+230;
   if(!victim.hp)Object.assign(victim,{back:t+2500,x2:null,y2:null,route:null,routeGoal:null,steerUntil:0});
  }
  return;
 }
 if(!chosen){
  if(spec.kind==='guard'&&homeRange>spec.detect*.65)d.returning=true;
  d.mode=d.returning?'return':'patrol';
  const p=d.patrol??0,dx=[-80,-34,78,30][p],dy=[-60,70,52,-70][p];
  const patrol=spec.kind==='scout'?positions[base+'2'][(p+1)%4]:
   {x:clamp(d.home.x+dx,...bounds(k)),y:clamp(d.home.y+dy,36,1964)};
  if(spec.kind==='scout'&&(!near(patrol.x,patrol.y)||docked(patrol,LAB_SECTOR)))d.patrol=(p+1)%4;
  const point=d.returning||!near(patrol.x,patrol.y)||docked(patrol,LAB_SECTOR)?d.home:patrol;
  if(distance(d,point)<12){
   d.patrol=(p+1)%4;
   if(spec.kind==='scout'&&p===3)d.travel=true;
  }
  walk(d,point,base,spec.speed*(spec.kind==='scout'?.68:.43),dt,t,mates);
  return;
 }
 d.mode='chase';
 const [id,p]=chosen,gap=distance(d,p),cover=obstruction(d,p,LAB_SECTOR);
 if(gap<=spec.range&&!cover&&t>=d.cool){
  d.a=Math.atan2(p.y-d.y,p.x-d.x);
  d.mode='aim';d.aim={...copyPoint(p),id,life:p.life,at:t+spec.wind};
 }else if(gap>spec.stand||cover)walk(d,p,base,spec.speed,dt,t,mates);
 else if(k.length>1&&gap<150){
  const a=Math.atan2(d.y-p.y,d.x-p.x)+(d.life%2?.55:-.55);
  walk(d,{x:d.x+Math.cos(a)*80,y:d.y+Math.sin(a)*80},base,spec.speed*.75,dt,t,mates);
 }
}
