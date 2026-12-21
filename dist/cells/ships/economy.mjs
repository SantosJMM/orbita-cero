// Private-flight salvage. Only the simulator that owns a seat can change it.
// The same pilot record carries cargo, receipts and fitting through a handoff.
import {distance,docked} from '../../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../../lab-geometry.js?v=2-v40';
import {slots} from '../pve/domain/profiles.mjs?v=3-v72';
import {REINFORCED_SHIELD} from './loadout.mjs?v=5-v80';

export const CORE_CREDITS=50;
export const SHIELD_PRICE=50;
const MAX=1_000_000;
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;
const coord=(n,max)=>Number.isFinite(n)&&n>=34&&n<=max;
const ownSlot=slot=>slots.includes(slot);

function empty(){return {kills:0,delivered:0,lastLife:{},core:null};}
export function readProgress(raw){
 if(!raw||!amount(raw.kills)||!amount(raw.delivered)||raw.delivered>raw.kills||
  !raw.lastLife||typeof raw.lastLife!=='object'||Array.isArray(raw.lastLife)||Object.keys(raw.lastLife).length>slots.length)return null;
 const lastLife={};
 for(const [slot,life] of Object.entries(raw.lastLife)){
  if(!ownSlot(slot)||!Number.isSafeInteger(life)||life<1)return null;
  lastLife[slot]=life;
 }
 const c=raw.core;
 if(c!==null&&(!c||!ownSlot(c.slot)||!Number.isSafeInteger(c.life)||c.life<1||c.life>lastLife[c.slot]||
  !coord(c.x,3166)||!coord(c.y,1966)||typeof c.carried!=='boolean'||raw.delivered>=raw.kills))return null;
 return {kills:raw.kills,delivered:raw.delivered,lastLife,core:c&&{slot:c.slot,life:c.life,x:c.x,y:c.y,carried:c.carried}};
}
export function economyFields(progress){
 const value=readProgress(progress);
 return value?{progress:value}:{};
}
export function salvage(ship,slot,enemy){
 if(!ship?.fit||!ship.hp||!ownSlot(slot)||!Number.isSafeInteger(enemy?.life)||enemy.life<1||
  !coord(enemy.x,3166)||!coord(enemy.y,1966))return false;
 const progress=ship.progress??empty();
 if(enemy.life<=(progress.lastLife[slot]??0)||progress.kills>=MAX)return false;
 progress.kills++;progress.lastLife[slot]=enemy.life;
 progress.core??={slot,life:enemy.life,x:enemy.x,y:enemy.y,carried:false};
 ship.progress=progress;
 return true;
}
export function settleSalvage(ship){
 const p=ship.progress,c=p?.core;
 if(!c)return false;
 if(!ship.hp){p.core=null;return true;}
 if(!c.carried&&distance(ship,c)<=58)c.carried=true;
 if(c.carried&&docked(ship,LAB_SECTOR)){
  p.core=null;p.delivered++;
  return true;
 }
 return false;
}
export const creditsOf=ship=>Math.max(0,(ship?.progress?.delivered??0)*CORE_CREDITS-
 (ship?.fit?.shieldModule===REINFORCED_SHIELD?SHIELD_PRICE:0));
export function purchaseShield(ship){
 if(!ship?.hp||!ship.fit||ship.fit.shieldModule||!docked(ship,LAB_SECTOR)||creditsOf(ship)<SHIELD_PRICE)return false;
 ship.fit.shieldModule=REINFORCED_SHIELD;
 return true;
}
