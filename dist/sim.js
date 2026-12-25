import {blankPilotStats,recordDroneHit,recordCoreDelivery} from './pilot-stats.js?v=1';
import {clearLeg,routeTo,planWaypoint} from './nav.js?v=7';
import {holdOf,hullOf,speedOf} from './cells/ships/loadout.mjs?v=108';
import {LAB_SECTOR} from './lab-geometry.js?v=2-v40';
import {W,H,DOCK,ROCKS,sectorOf} from './sectors.js?v=3-v40';
export {W,H,DOCK,ROCKS};
export const RANGE=430;
export const SHIP_SPEED=290,CORE_SPEED=182,SALVAGE_SPEED=200;
// Cores that fit in one ship of a two-pilot room. Celdas ships have their own hold. Each one aboard takes an equal part of the
// speed, so only a full hold flies at CORE_SPEED or SALVAGE_SPEED.
export const HOLD=8;
const loaded=(full,cores,hold=HOLD)=>SHIP_SPEED-(SHIP_SPEED-full)*Math.min(1,cores/hold);
// Two-pilot rooms store their shared cores in the sector; Celdas stores each pilot's own.
export const aboard=(s,id)=>(s.cores??[]).filter(c=>c.carrier===id).length;
export const cruiseSpeed=(p,sectorCores=0)=>sectorCores?loaded(CORE_SPEED,sectorCores):
 loaded(SALVAGE_SPEED,p.progress?.cores?.filter(c=>c.carried).length??0,holdOf(p))*speedOf(p);
// Several cores released by one ship land around it instead of in one pile.
export const scatter=(p,i)=>i?{x:clamp(p.x+Math.cos(i*2.4)*26,34,3166),y:clamp(p.y+Math.sin(i*2.4)*26,34,1966)}:{x:p.x,y:p.y};
export const BOOST=2.4;
export const pilotSpeed=(p,sectorCores)=>cruiseSpeed(p,sectorCores)*(p.fit?.boostLeft>0?BOOST:1);
export const DRONE='drone', DRONE_HP=160, DRONE_FIRE_RANGE=285, DRONE_DETECT_RANGE=405, DRONE_ALERT_MS=7000, DRONE_RETURN=4500, CORE_TTL=55000;
const droneStart=(t=0,id=1)=>({...sectorOf(id).drone,a:0,life:t,hp:DRONE_HP,cool:t+1200,hurt:0,back:0,alert:null,tracking:null,chase:null,hitMask:0});
export const fresh=(sector=1)=>({sector,pilots:{},shots:[],score:{a:0,b:0},pilotStats:blankPilotStats(),drone:droneStart(0,sector),droneKills:0,cores:[],deliveries:0,lastEvent:null,soundSeq:0});
export const targetOf=(s,id)=>id===DRONE?s.drone:s.pilots[id];
export const clamp=(n,l,h)=>Math.max(l,Math.min(n,h));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const docked=(p,id=1)=>{const dock=sectorOf(id).dock;return distance(p,dock)<=dock.r;};
export function obstruction(a,b,id=1){
 const dx=b.x-a.x,dy=b.y-a.y,dd=dx*dx+dy*dy;
 if(dd===0)return null;
 let hit=null;
 for(const rock of sectorOf(id).rocks){
  const ox=a.x-rock.x,oy=a.y-rock.y;
  const k=ox*dx+oy*dy, disc=k*k-dd*(ox*ox+oy*oy-rock.r*rock.r);
  if(disc<0)continue;
  const t=(-k-Math.sqrt(disc))/dd;
  if(t>=0&&t<=1&&(!hit||t<hit.t))hit={t,x:a.x+t*dx,y:a.y+t*dy};
 }
 return hit;
}
function notify(s,type,t,slot){s.lastEvent={type,t,slot};}
function respawn(p,id){Object.assign(p,{...sectorOf(id).spawn[p.slot],life:(p.life??0)+1,targetLife:null,x2:null,y2:null,a:p.slot==='a'?0:Math.PI,hp:100,cool:0,hurt:0,target:null,steerUntil:0,route:null,routeGoal:null,dockStatus:null,routeKind:null,detourRetry:0});}
export function join(s,id,t,requestedSlot=null){
 if(!s.pilots[id]){
  const occupied=Object.values(s.pilots).map(p=>p.slot);
  const slot=(requestedSlot?[requestedSlot]:['a','b']).find(x=>!occupied.includes(x));
  if(!slot)return;
  s.pilots[id]={slot,seen:t};
  respawn(s.pilots[id],s.sector);
 }
 s.pilots[id].seen=t;
}
function drop(s,id,p,t){
 const cores=s.cores.filter(c=>c.carrier===id);
 if(!cores.length)return;
 cores.forEach((c,i)=>Object.assign(c,scatter(p,i),{carrier:null,dropped:t,expires:t+CORE_TTL}));
 notify(s,'dropped',t,p.slot);
}
function clearTarget(p){p.target=null;p.targetLife=null;}
function releaseTarget(s,id){
 for(const p of Object.values(s.pilots))if(p.target===id)clearTarget(p);
}
export function leave(s,id,t){
 const p=s.pilots[id];if(!p)return;
 drop(s,id,p,t);releaseTarget(s,id);delete s.pilots[id];
}
function trace(s,p,q,t,slot,blocked=false){
 s.shots.push({seq:++s.soundSeq,x:p.x,y:p.y,x2:q.x,y2:q.y,slot,blocked,until:t+180});
}
function laser(s,p,q,t,slot,damage){
 q.hp=Math.max(0,q.hp-damage);q.hurt=t+230;
 trace(s,p,q,t,slot);
}
function down(s,id,p,t){
 p.back=t+2000;clearTarget(p);releaseTarget(s,id);clearRoute(p);p.x2=null;p.y2=null;drop(s,id,p,t);
}
function clearRoute(p){p.route=null;p.routeGoal=null;p.dockStatus=null;p.routeKind=null;p.detourRetry=0;}
function setDockLeg(p){
 const next=p.route?.[0];
 p.x2=next?.x??null;p.y2=next?.y??null;
}
function startRoute(s,p,kind='dock',retry=1,point=null){
 const sector=sectorOf(s.sector);
 p.steerUntil=0;p.routeKind=kind;
 if(kind==='waypoint'&&point){
  const plan=planWaypoint(p,point,sector.rocks,sector.w,sector.h);
  p.routeGoal=plan?.goal??null;p.route=plan?.legs??null;
 }else{
  if(kind!=='waypoint')p.routeGoal=null;
  const goal=kind==='waypoint'?p.routeGoal:sector[kind];
  p.route=goal?routeTo(p,goal,sector.rocks,sector.w,sector.h):null;
 }
 p.detourRetry=retry;p.dockStatus=p.route?'routing':'blocked';
 setDockLeg(p);
}
export function action(s,id,m,t){
 const p=s.pilots[id]; if(!p)return;
 if(m.kind==='respawn'&&!p.hp&&p.back<=t){respawn(p,s.sector);return;}
 if(!p.hp)return;
 if(m.kind==='waypoint'&&Number.isFinite(m.x)&&Number.isFinite(m.y)){startRoute(s,p,'waypoint',1,m);return;}
 if(m.kind==='dock'||m.kind==='gate'){startRoute(s,p,m.kind);return;}
 if(m.kind==='stop'){clearRoute(p);p.x2=null;p.y2=null;p.steerUntil=0;return;}
 if((m.kind==='move'||m.kind==='steer')&&Number.isFinite(m.x)&&Number.isFinite(m.y)){
  clearRoute(p);
  const {w,h}=sectorOf(s.sector);
  p.x2=clamp(m.x,34,w-34);p.y2=clamp(m.y,34,h-34);
  p.steerUntil=m.kind==='steer'?t+550:0;
 }
 if(m.kind==='clear-target'){
  if(p.target===m.target&&p.targetLife===m.life)clearTarget(p);
  return;
 }
 if(m.kind==='target'&&m.target!==id){
  const target=targetOf(s,m.target);
  if(target?.hp&&(m.life===undefined||target.life===m.life)){p.target=m.target;p.targetLife=target.life;}
 }
 if(m.kind!=='fire'||p.cool>t)return;
 const q=targetOf(s,p.target);
 if(!q?.hp||p.targetLife!==q.life||(m.target!==undefined&&m.target!==p.target)||(m.life!==undefined&&m.life!==q.life)||distance(p,q)>RANGE||docked(p,s.sector)||(p.target!==DRONE&&docked(q,s.sector)))return;
 p.cool=t+520;
 const blocked=obstruction(p,q,s.sector);
 if(blocked){trace(s,p,blocked,t,p.slot,true);return;}
 laser(s,p,q,t,p.slot,20);
 if(p.target===DRONE){
  recordDroneHit(s,p.slot,!q.hp);
  if(q.hp)q.alert={id,life:p.life,until:t+DRONE_ALERT_MS};
 }
 if(!q.hp){
  if(p.target===DRONE){
   releaseTarget(s,DRONE);q.alert=null;q.tracking=null;q.chase=null;q.back=t+DRONE_RETURN;s.droneKills++;
   s.cores.push({x:q.x,y:q.y,carrier:null,dropped:t,expires:t+CORE_TTL});
   notify(s,'ready',t,p.slot);
  }else{down(s,p.target,q,t);s.score[p.slot]++;}
 }
}
function canMove(x,y,id){
 return sectorOf(id).rocks.every(r=>Math.hypot(x-r.x,y-r.y)>r.r+11);
}
function step(p,a,d,id){
 const {w,h}=sectorOf(id);
 const x=clamp(p.x+Math.cos(a)*d,34,w-34),y=clamp(p.y+Math.sin(a)*d,34,h-34);
 if(canMove(x,y,id)){p.x=x;p.y=y;return true;}
 if(Math.abs(x-p.x)>.05&&canMove(x,p.y,id)){p.x=x;return true;}
 if(Math.abs(y-p.y)>.05&&canMove(p.x,y,id)){p.y=y;return true;}
 return false;
}
export function tick(s,dt,t){
 for(const [id,p] of Object.entries(s.pilots)){
  if(t-p.seen>18000){leave(s,id,t);continue;}
  if(!p.hp)continue;
  if(p.steerUntil&&t>=p.steerUntil){p.x2=null;p.y2=null;p.steerUntil=0;}
  if(p.x2!==null){
   const dx=p.x2-p.x,dy=p.y2-p.y,d=Math.hypot(dx,dy),a=Math.atan2(dy,dx);
   const speed=pilotSpeed(p,aboard(s,id));
   if(d<2){
    if(p.route){
     p.route.shift();setDockLeg(p);
     if(!p.route.length){p.route=null;p.dockStatus='arrived';}
    }else{p.x2=null;p.y2=null;}
   }else if(!step(p,a,Math.min(d,Math.min(speed,p.route?Math.max(105,d*5):d*5)*dt),s.sector)){
    if(p.route&&p.detourRetry){startRoute(s,p,p.routeKind,0);}
    else if(p.route){p.route=null;p.dockStatus='blocked';setDockLeg(p);}
    else{p.x2=null;p.y2=null;}
   }else{
    p.a+=Math.atan2(Math.sin(a-p.a),Math.cos(a-p.a))*Math.min(1,dt*10);
   }
  }
  if(docked(p,s.sector))p.hp=Math.min(hullOf(p),p.hp+dt*18);
 }
 updateCores(s,t);
 updateDrone(s,dt,t);
 s.shots=s.shots.filter(x=>x.until>t);
}
function updateCores(s,t){
 s.cores=s.cores.filter(c=>{
  if(c.carrier){
   const p=s.pilots[c.carrier];
   if(!p?.hp){Object.assign(c,{carrier:null,dropped:t,expires:t+CORE_TTL});return true;}
   c.x=p.x;c.y=p.y;
   if(!docked(p,s.sector))return true;
   s.deliveries++;recordCoreDelivery(s,p.slot);notify(s,'delivered',t,p.slot);
   return false;
  }
  if(t>=c.expires){notify(s,'lost',t);return false;}
  if(t-c.dropped>=240){
   let near=44,id=null;
   for(const [i,p] of Object.entries(s.pilots)){
    const d=distance(p,c);if(p.hp&&d<near&&aboard(s,i)<HOLD){near=d;id=i;}
   }
   if(id){c.carrier=id;notify(s,'carrying',t,s.pilots[id].slot);}
  }
  return true;
 });
}
function droneTarget(s,d,t){
 const alert=d.alert;
 if(alert){
  const attacker=s.pilots[alert.id];
  if(t<alert.until&&attacker?.hp&&attacker.life===alert.life&&!docked(attacker,s.sector))return [alert.id,attacker];
  d.alert=null;
 }
 let q=null,id=null,dist=DRONE_DETECT_RANGE;
 for(const [i,p] of Object.entries(s.pilots)){
  const pd=distance(p,d);
  if(p.hp&&!docked(p,s.sector)&&pd<dist){q=p;id=i;dist=pd;}
 }
 return [id,q];
}
function pursuitWaypoint(s,d,q,id,t){
 const {rocks,w,h}=sectorOf(s.sector);
 if(clearLeg(d,q,rocks)){d.chase=null;return q;}
 if(!d.chase||d.chase.id!==id||d.chase.until<=t){
  d.chase={id,until:t+375,legs:routeTo(d,q,rocks,w,h)??[]};
 }
 const legs=d.chase.legs;
 while(legs.length&&distance(d,legs[0])<3)legs.shift();
 return legs[0]??q;
}
function updateDrone(s,dt,t){
 const d=s.drone;
 if(!d.hp){if(t>=d.back)s.drone=droneStart(t,s.sector);return;}
 const [id,q]=droneTarget(s,d,t);
 d.tracking=id;
 if(!q){d.chase=null;return;}
 const dist=distance(d,q),blocked=obstruction(d,q,s.sector===LAB_SECTOR?LAB_SECTOR:1);
 const move=dist>224||Boolean(blocked);
 const waypoint=move?pursuitWaypoint(s,d,q,id,t):q;
 const a=Math.atan2(waypoint.y-d.y,waypoint.x-d.x);
 d.a+=Math.atan2(Math.sin(a-d.a),Math.cos(a-d.a))*Math.min(1,dt*8);
 if(move){
  const advance=Math.min(waypoint===q&&!blocked?Math.max(0,dist-224):distance(d,waypoint),123*dt);
  for(const skew of [0,.7,-.7,1.45,-1.45]){
   if(step(d,a+skew,advance,s.sector))break;
  }
 }
 if(distance(d,q)>DRONE_FIRE_RANGE||t<d.cool)return;
 const cover=obstruction(d,q,s.sector);
 d.cool=t+1250;
 if(cover){trace(s,d,cover,t,'drone',true);return;}
 laser(s,d,q,t,'drone',8);
 if(!q.hp)down(s,id,q,t);
}
