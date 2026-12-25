// First cooperative contract: an actual hit interrupts a live threat targeting
// the other seat's cargo. Geometry and target life are checked at hit time.
// Presentation may use the read-only opportunity selector, never creditEscort.
import {RANGE,distance,docked,obstruction,pilotSpeed} from '../../sim.js?v=101';
import {LAB_SECTOR,LAB_CELL} from '../../lab-geometry.js?v=2-v40';
import {HIT_RADIUS} from '../pve/domain/behaviors/shared.mjs?v=101';
import {creditEscort} from '../ships/economy.mjs?v=101';

export const ESCORT_DISTANCE=600;
const inCell=(p,cell)=>p&&((p.x<LAB_CELL.w)===(cell==='A'));

export function escortOpportunity({pilots,id,enemy,cell,now,detect,absent=null}){
 const pilot=pilots?.[id];
 if(!pilot?.hp||!pilot.fit||!enemy?.hp||enemy.offered||!['A','B'].includes(cell)||
  !inCell(pilot,cell)||docked(pilot,LAB_SECTOR)||id===absent)return null;
 for(const kind of ['scan','aim']){
  const threat=enemy[kind];
  if(!threat||threat.id===id||threat.id===absent||!Number.isFinite(threat.at)||threat.at<=now)continue;
  const carrier=pilots[threat.id],cargo=carrier?.progress?.core;
  if(!carrier?.hp||!carrier.fit||carrier.life!==threat.life||!cargo?.carried||
   !inCell(carrier,cell)||docked(carrier,LAB_SECTOR)||distance(pilot,carrier)>ESCORT_DISTANCE||
   obstruction(enemy,carrier,LAB_SECTOR))continue;
  if(kind==='scan'&&(!Number.isFinite(detect)||distance(enemy,carrier)>detect))continue;
  if(kind==='aim'&&(!Number.isFinite(threat.x)||!Number.isFinite(threat.y)||
    // The mark may be ahead of the carrier: ask whether it can still be hit.
    distance(carrier,threat)>HIT_RADIUS+pilotSpeed(carrier)*(threat.at-now)/1000||obstruction(enemy,threat,LAB_SECTOR)))continue;
  return {kind,carrier};
 }
 return null;
}

// Called only after the existing authoritative firing checks and an
// unobstructed hit. Repeated protection is useful but cannot farm one cargo.
export function protectCarrier(input){
 const opportunity=escortOpportunity(input);
 if(!opportunity)return false;
 const {kind,carrier}=opportunity,{enemy,now,pilots,id}=input;
 if(kind==='scan'){enemy.scan=null;enemy.scanAfter=now+1200;}
 else{enemy.aim=null;enemy.cool=now+350;}
 creditEscort(pilots[id],carrier);
 return true;
}

export function escortTarget({pilots,id,enemies,now}){
 const pilot=pilots?.[id];if(!pilot?.hp||!pilot.fit||pilot.fit.weaponWait>0)return null;
 return Object.entries(enemies??{}).filter(([,enemy])=>distance(pilot,enemy)<=RANGE&&
  !obstruction(pilot,enemy,LAB_SECTOR)&&escortOpportunity({
  pilots,id,enemy,cell:enemy.cell,now,detect:enemy.detect,
 })).sort(([,a],[,b])=>distance(pilot,a)-distance(pilot,b))[0]?.[0]??null;
}
