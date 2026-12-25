import {guarded,hullOf,isShip,resetFit,startGuard,startWeaponCycle,weaponOf,weaponReady,REINFORCED_SHIELD,isModule} from '../../ships/loadout.mjs?v=106';
// The authoritative rules. A read-only replica lookup only informs population
// pacing. Network I/O, message validation, and rendering stay outside this module.
import {RANGE,docked,distance,obstruction} from '../../../sim.js?v=106';
import {LAB_SECTOR} from '../../../lab-geometry.js?v=2-v40';
import {WAVE_DELAY,HUNT_DELAY,HUNT_LEVEL,SPAWN_GAP,ALERT_MS,ENEMIES,slots,cell,stats,spawnSlots,slotFor,slotsForSimulation} from './profiles.mjs?v=106';
import {positions,pilotReturn,near,rangeCell,pickSpawn} from './arena.mjs?v=106';
import {adoptScout,mobile,newest,offerScout,otherCell,unitCell} from './scout-transfer.mjs?v=106';
import {enemyStrategies} from './behaviors/index.mjs?v=106';

import {purchaseModule,takeShip} from '../../ships/economy.mjs?v=106';
import {dangerLevel,returnFactor} from '../../missions/danger.mjs?v=106';
import {protectCarrier} from '../../missions/escort.mjs?v=106';

export const combatCommand=m=>m?.kind==='purchase-shield'?{kind:'purchase-module',module:REINFORCED_SHIELD}:
 m?.kind==='purchase-module'&&isModule(m.module)?{kind:'purchase-module',module:m.module}:
 m?.kind==='take-ship'&&isShip(m.ship)?{kind:'take-ship',ship:m.ship}:m?.kind==='respawn'?{kind:'respawn'}:
 m?.kind==='fire'&&ENEMIES.includes(m.target)&&Number.isSafeInteger(m.life)&&m.life>0?
 {kind:'fire',target:m.target,life:m.life}:null;

export function createCombat({army,waves,gates,readReplica,onBeam,onDefeat=()=>{}}){
 // Highest danger level among the pilots of each cell, refreshed every step.
 const heat={A:0,B:0};
 function returnDelay(target){
  if(spawnSlots[target].arrival==='dispatch')return 0;
  if(spawnSlots[target].arrival==='hunt')return HUNT_DELAY;
  let here=0,away=0;
  for(const k of slots){
   if(k===target)continue;
   const d=newest(army[k],readReplica(k));
   if(!d?.hp)continue;
   if(unitCell(k,d)===unitCell(target,army[target]))here++;
   else away++;
  }
  return (stats(target).baseReturn+here*2900+away*1000)*returnFactor(heat[unitCell(target,army[target])]);
 }
 // An interceptor leaves its base toward a contact's position at that moment.
 function sortie(slot,contact,pilots,t){
  const life=(army[slot]?.life??0)+1,spawn=pickSpawn(slot,life,pilots,army);
  if(!spawn)return false;
  const {id,life:targetLife,x,y}=contact,spec=stats(slot);
  army[slot]={...spawn,home:spawn,a:Math.atan2(y-spawn.y,x-spawn.x),hp:spec.maxHP,
   life,back:0,hurt:0,cool:t+500,mode:'investigate',report:{x,y,id,life:targetLife},searchUntil:t+spec.searchMs};
  return true;
 }
 // Without waiting for a scout, a pilot who stays out long enough is hunted.
 function hunt(base,live,pilots,t){
  const slot=slots.find(k=>cell(k)===base&&spawnSlots[k].arrival==='hunt'),d=army[slot];
  if(d?.hp||t<(d?.back??0)||t<(gates[base]??0))return;
  const [id,p]=[...live].sort(([,a],[,b])=>dangerLevel(b)-dangerLevel(a))[0]??[];
  if(dangerLevel(p)<HUNT_LEVEL)return;
  if(sortie(slot,{id,life:p.life,x:p.x,y:p.y},pilots,t))gates[base]=t+SPAWN_GAP;
 }
 function fire(local,id,cmd,t,owns,absent=null){
  const p=local.pilots[id];if(!p||id===absent)return false;
  if(cmd.kind==='purchase-module')return owns.length>0&&purchaseModule(p,cmd.module);
  if(cmd.kind==='take-ship')return owns.length>0&&takeShip(p,cmd.ship);
  if(cmd.kind==='respawn'){
   if(p.hp||t<(p.back??0))return false;
   const k=owns.length===1?owns[0]:rangeCell(p,'A')?'A':'B';if(!owns.includes(k))return false;
   const threats=Object.entries(army).filter(([s,d])=>unitCell(s,d)===k&&d.hp).map(([,d])=>d);
   const clearance=q=>Math.min(...threats.map(d=>distance(q,d)),3200);
   const spawn=[...pilotReturn[k]].filter(q=>near(q.x,q.y)).sort((a,b)=>clearance(b)-clearance(a))[0];
   Object.assign(p,spawn,{hp:hullOf(p),life:p.life+1,back:0,hurt:0,cool:t+800,x2:null,y2:null,route:null,routeGoal:null,steerUntil:0});
   resetFit(p);startGuard(p);
   return true;
  }
  const k=cmd.target.slice(6),d=army[k];
  const owner=unitCell(k,d);
  if(!owns.includes(owner)||!d?.hp||d.offered||cmd.life!==d.life||!p.hp||!rangeCell(p,owner)||!weaponReady(p,t)||docked(p,LAB_SECTOR)||distance(p,d)>RANGE)return false;
  startWeaponCycle(p,t);
  const rock=obstruction(p,d,LAB_SECTOR);
  onBeam(owner,p,rock??d,t,p.slot,Boolean(rock),p.fit?.weapon==='heavy'?'heavy':undefined);
  if(!rock){
   protectCarrier({pilots:local.pilots,id,enemy:d,cell:owner,now:t,detect:stats(k).detect,absent});
   if(d.scan){d.scan=null;d.scanAfter=t+1200;}
   d.hp=Math.max(0,d.hp-weaponOf(p).damage);d.hurt=t+230;
   if(d.hp){d.alert=id;d.alertLife=p.life;d.alertUntil=t+ALERT_MS;}
   else{onDefeat(p,k,d);d.downAt=t;d.back=spawnSlots[k].arrival==='dispatch'?0:t+returnDelay(k);d.scan=null;d.tracking=null;d.alert=null;d.route=null;d.aim=null;d.escape=null;}
  }
  return true;
 }
 function step(pilots,dt,t,owns,exclude){
  const moved=new Set();
  for(const base of owns){
   const live=Object.entries(pilots).filter(([id,p])=>id!==exclude&&p.hp&&rangeCell(p,base)&&!docked(p,LAB_SECTOR));
   const targets=live.filter(([,p])=>!guarded(p));
   heat[base]=Math.max(0,...live.map(([,p])=>dangerLevel(p)));
   if(live.length&&army[slotFor(base,'guard')])waves[base]??=t+WAVE_DELAY;
   for(const k of slotsForSimulation(base)){
    let d=army[k];
    if(unitCell(k,d)!==base||d?.offered||moved.has(k))continue;
    if(mobile(k)&&!d&&readReplica(k))continue;
    const spec=stats(k),{arrival}=spawnSlots[k];
    if((arrival==='dispatch'||arrival==='hunt')&&!d?.hp)continue;
    if(d&&!d.hp){
     // Preserve time already spent down, but recalculate as the map fills/empties.
     d.downAt??=Math.min(t,(d.back??t)-spec.previousReturn);
     d.back=Math.max(d.downAt+returnDelay(k),gates[base]??0);
    }
    if((!d||(!d.hp&&t>=d.back))&&live.length&&t>=(gates[base]??0)&&(arrival==='initial'||t>=waves[base])){
     const life=(d?.life??0)+1,spawn=pickSpawn(mobile(k)?slotFor(base,spec.kind):k,life,pilots,army);
     if(spawn){
      d=army[k]={...spawn,home:spawn,a:base==='A'?0:Math.PI,hp:spec.maxHP,life,cool:t+925,back:0,hurt:0,patrol:0,
       ...(mobile(k)&&d?.owner?{owner:base,handoff:d.handoff??0}:{})};
      gates[base]=t+SPAWN_GAP;
      if(arrival==='initial')waves[base]??=t+WAVE_DELAY;
     }
    }
    if(!d?.hp)continue;
    d.home??=positions[k][0];
    const mates=Object.entries(army).filter(([other,p])=>other!==k&&unitCell(other,p)===base&&p.hp).map(([,p])=>p);
    const reportSlot=slotFor(base,'interceptor'),reinforcement=army[reportSlot];
    enemyStrategies[spec.kind]({d,k,base,spec,live:targets,dt,t,mates,reinforcementActive:Boolean(reinforcement?.hp),onBeam,onCross(){
     offerScout(d);
     if(owns.includes(otherCell(base))){Object.assign(d,adoptScout(k,d));moved.add(k);}
    },onReport(report){
     if(!sortie(reportSlot,report,pilots,t)){d.scanAfter=t+1200;return;}
     d.reported=true;
     d.scanAfter=t+spec.scanCooldown;
    }});
    if(arrival==='hunt'&&!d.hp)d.back=t+HUNT_DELAY;
   }
   hunt(base,targets,pilots,t);
  }
 }
 return {fire,step};
}
