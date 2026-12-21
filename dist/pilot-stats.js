const slots=['a','b'];
const fields=['droneKills','assists','deliveries'];
const empty=()=>({droneKills:0,assists:0,deliveries:0});
export const blankPilotStats=()=>({a:empty(),b:empty()});
const slotBit=slot=>slot==='a'?1:slot==='b'?2:0;
const statValue=(n)=>Number.isSafeInteger(n)&&n>=0?n:0;
const plus=(x,y)=>Math.min(Number.MAX_SAFE_INTEGER,statValue(x)+statValue(y));
const hitMask=d=>Number.isInteger(d?.hitMask)&&d.hitMask>=0&&d.hitMask<=3?d.hitMask:0;
function increment(zone,slot,field){
 if(!slotBit(slot))return;
 const stats=(zone.pilotStats??=blankPilotStats())[slot];
 stats[field]=plus(stats[field],1);
}
export function recordDroneHit(zone,slot,destroyed){
 const bit=slotBit(slot);if(!bit)return;
 const drone=zone.drone;
 drone.hitMask=hitMask(drone)|bit;
 if(!destroyed)return;
 increment(zone,slot,'droneKills');
 for(const other of slots)if(other!==slot&&(drone.hitMask&slotBit(other)))increment(zone,other,'assists');
}
export function recordCoreDelivery(zone,slot){increment(zone,slot,'deliveries');}
export function readPilotStats(zones,slot){
 const stats=empty();if(!slotBit(slot))return stats;
 for(const zone of zones)
  for(const field of fields)stats[field]=plus(stats[field],zone.pilotStats?.[slot]?.[field]);
 return stats;
}
export function validStatsState(zone){
 // Previously saved worlds contain neither field. Their shared totals
 // are still valid; personal attribution starts with newly observed events.
 return (zone.pilotStats===undefined||
  (zone.pilotStats!==null&&slots.every(slot=>fields.every(field=>{
   const n=zone.pilotStats[slot]?.[field];
   return Number.isSafeInteger(n)&&n>=0;
  }))))&&(zone.drone.hitMask===undefined||hitMask(zone.drone)===zone.drone.hitMask);
}
