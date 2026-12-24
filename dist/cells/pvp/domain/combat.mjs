// PvP authority belongs to the temporary world simulator, not the renderer
// or either player's browser. The same fitting governs PvE and PvP.
import {RANGE,distance,docked,obstruction} from '../../../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../../../lab-geometry.js?v=2-v40';
import {impactShip,shieldContact,startWeaponCycle,weaponOf,weaponReady} from '../../ships/loadout.mjs?v=82';
import {settleSalvage} from '../../ships/economy.mjs?v=83r1';
import {isPilotId} from '../../../rtc-peer.js?v=92';

const life=n=>Number.isSafeInteger(n)&&n>0;
export const pilotFireCommand=m=>m?.kind==='fire'&&isPilotId(m.target)&&life(m.life)&&life(m.attackerLife)?
 {kind:'fire',target:m.target,life:m.life,attackerLife:m.attackerLife}:null;

const increment=(p,key)=>{
 const stats=p.pvp??={kills:0,deaths:0};
 stats[key]=Math.min(1_000_000,(stats[key]??0)+1);
};

export function createPilotCombat({pilots,onBeam=()=>{}}){
 function fire(id,cmd,t){
  const p=pilots[id],q=pilots[cmd.target];
  if(id===cmd.target||!p?.hp||!q?.hp||!p.fit||!q.fit||
    p.life!==cmd.attackerLife||q.life!==cmd.life||
    !weaponReady(p,t)||docked(p,LAB_SECTOR)||docked(q,LAB_SECTOR)||distance(p,q)>RANGE)return false;
  startWeaponCycle(p,t);
  const rock=obstruction(p,q,LAB_SECTOR);
  const damage=weaponOf(p).damage;
  const endpoint=rock??(q.fit.shield>=damage?shieldContact(q,p):q);
  onBeam(p,endpoint,t,p.slot,Boolean(rock),p.fit.weapon,id,cmd.target);
  if(rock)return true;
  impactShip(q,damage,t,p);
  if(!q.hp){
   Object.assign(q,{back:t+2500,x2:null,y2:null,steerUntil:0,route:null,routeGoal:null,dockStatus:null,routeKind:null,detourRetry:0,target:null,targetLife:null});
   // A destroyed ship loses unclaimed salvage, not credits or equipment.
   settleSalvage(q);
   increment(p,'kills');increment(q,'deaths');
  }
  return true;
 }
 return {fire};
}
