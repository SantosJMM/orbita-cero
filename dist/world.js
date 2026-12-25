import {readPilotStats,validStatsState} from './pilot-stats.js?v=1';
import {aboard,fresh,join,leave,action,tick,DRONE,distance} from './sim.js?v=106';
import {sectorOf,SECTOR_IDS} from './sectors.js?v=3-v40';

import {MAP_REVISION} from './lab-geometry.js?v=2-v40';

export const newWorld=()=>({mapRevision:MAP_REVISION,sectors:{1:fresh(1),2:fresh(2)},transits:0});
export const pilotFor=(world,id)=>world.sectors[1].pilots[id]??world.sectors[2].pilots[id];
export const sectorFor=(world,id)=>Object.hasOwn(world.sectors[2].pilots,id)?2:1;
export const allPilots=world=>({...world.sectors[1].pilots,...world.sectors[2].pilots});
export function viewOf(world,id){
 const pilots=allPilots(world),zone=sectorFor(world,id),here=world.sectors[zone],other=world.sectors[sectorOf(zone).gate.to];
 const partner=Object.keys(pilots).find(key=>key!==id);
 return {
  ...here,
  pilotCount:Object.keys(pilots).length,
  partnerSector:partner?sectorFor(world,partner):null,
  score:{a:here.score.a+other.score.a,b:here.score.b+other.score.b},
  deliveries:here.deliveries+other.deliveries,
  droneKills:here.droneKills+other.droneKills,
  selfStats:readPilotStats([here,other],pilots[id]?.slot),
 };
}
export function worldSnapshot(s){
 if(!s||!Number.isSafeInteger(s.transits))return false;
 for(const id of SECTOR_IDS){
  const zone=s.sectors?.[id];
  if(zone?.sector!==id||!zone.pilots||!zone.drone||!Array.isArray(zone.shots)||!Array.isArray(zone.cores)||
    !zone.score||!Number.isSafeInteger(zone.deliveries)||!Number.isSafeInteger(zone.droneKills)||!validStatsState(zone))return false;
 }
 const first=Object.keys(s.sectors[1].pilots),second=Object.keys(s.sectors[2].pilots);
 return first.length+second.length<=2&&first.every(id=>!Object.hasOwn(s.sectors[2].pilots,id));
}
export function joinWorld(world,id,t){
 const pilot=pilotFor(world,id);
 if(pilot){pilot.seen=t;return;}
 const taken=Object.values(allPilots(world)).map(p=>p.slot);
 const slot=['a','b'].find(s=>!taken.includes(s));
 if(slot)join(world.sectors[1],id,t,slot);
}
export function leaveWorld(world,id,t){
 const s=world.sectors[sectorFor(world,id)];
 leave(s,id,t);
 if(s.drone.alert?.id===id)s.drone.alert=null;
 if(s.drone.tracking===id)s.drone.tracking=null;
 if(s.drone.chase?.id===id)s.drone.chase=null;
}
export function portalReady(s,p,id){
 const gate=sectorOf(s.sector).gate;
 return Boolean(gate&&p?.hp&&!aboard(s,id)&&distance(p,gate)<=gate.r);
}
export function actWorld(world,id,input,t){
 const from=sectorFor(world,id),s=world.sectors[from],p=s.pilots[id];
 if(!p||(input.sector!==undefined&&(input.sector!==from||input.visit!==(p.visit??0))))return false;
 if(input.kind!=='jump'){action(s,id,input,t);return true;}
 if(!portalReady(s,p,id))return false;
 const to=sectorOf(from).gate.to,dest=world.sectors[to];
 const entry=sectorOf(to).arrival[p.slot];
 leaveWorld(world,id,t);
 dest.pilots[id]={
  ...p,...entry,seen:t,a:to===2?0:Math.PI,visit:(p.visit??0)+1,life:p.life+1,
  x2:null,y2:null,route:null,routeGoal:null,steerUntil:0,detourRetry:0,dockStatus:null,routeKind:null,target:null,targetLife:null,
 };
 world.transits++;
 return true;
}
export function tickWorld(world,dt,t){for(const id of SECTOR_IDS)tick(world.sectors[id],dt,t);}
