// Rising danger. The clock starts with the first defeat after leaving the
// station; time outside and every further defeat push it up. Defeats at a higher level add
// pending units: entering the station banks them, losing the ship drops them.
// No imports: the Worker bundles this file to validate checkpoints.

export const LEVEL_MS=30_000,DEFEAT_MS=10_000,MAX_LEVEL=3,DANGER_CREDITS=30;
const DAMAGE_STEP=.5,RETURN_STEP=.2,MAX=1_000_000;
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;

export const dangerLevel=ship=>Math.min(MAX_LEVEL,Math.floor((ship?.progress?.danger?.ms??0)/LEVEL_MS));
export const pendingCredits=ship=>(ship?.progress?.danger?.units??0)*DANGER_CREDITS;
export const dangerCredits=progress=>(progress?.banked??0)*DANGER_CREDITS;
export const enemyDamage=(spec,ship)=>Math.round(spec.damage*(1+DAMAGE_STEP*dangerLevel(ship)));
export const returnFactor=level=>1-RETURN_STEP*level;

export function dangerDefeat(ship){
 const level=dangerLevel(ship),danger=ship.progress.danger;
 if(!danger){ship.progress.danger={ms:0,units:0};return;}
 danger.units=Math.min(MAX,danger.units+level);
 danger.ms=Math.min(LEVEL_MS*MAX_LEVEL,danger.ms+DEFEAT_MS);
}
export function stepDanger(ship,dt,atStation=false){
 const p=ship.progress,danger=p?.danger;
 if(!danger)return;
 if(!ship.hp){delete p.danger;return;}
 if(atStation){
  if(danger.units)p.banked=Math.min(MAX,(p.banked??0)+danger.units);
  delete p.danger;return;
 }
 danger.ms=Math.min(LEVEL_MS*MAX_LEVEL,danger.ms+dt*1000);
}
// Copies valid danger fields, or returns null for a malformed record.
export function readDanger({danger,banked}){
 const result={};
 if(banked!==undefined){if(!count(banked))return null;result.banked=banked;}
 if(danger!==undefined){
  if(!danger||!Number.isFinite(danger.ms)||danger.ms<0||danger.ms>LEVEL_MS*MAX_LEVEL||!count(danger.units))return null;
  result.danger={ms:danger.ms,units:danger.units};
 }
 return result;
}
