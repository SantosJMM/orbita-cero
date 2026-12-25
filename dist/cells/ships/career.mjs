// What a pilot keeps between flights: credits earned, modules, ships and PvP results.
// Cargo, position and the current contract belong to one flight. The Worker
// bundles this file, so it must not import game geometry.
import {MODULES,hullOf,moduleAt,ownsShip,shieldCapacity,shipsPrice,validShips} from './loadout.mjs?v=107';

// Best PvP points for one defeat, as in economy.mjs.
const LIMIT=1e9,MAX_POINTS=3;
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=LIMIT;
const level=(field,n)=>n===0||Boolean(moduleAt(field,n));
export const NEW_CAREER=Object.freeze({earned:0,kills:0,delivered:0,shield:0,weapon:0,pvp:Object.freeze({kills:0,deaths:0,bounties:0})});

export const isCareer=s=>Boolean(s)&&['earned','kills','delivered'].every(k=>count(s[k]))&&
 (s.ships===undefined?s.ship===undefined:validShips(s.ships)&&ownsShip(s.ships,s.ship))&&
 level('shieldModule',s.shield)&&level('weaponModule',s.weapon)&&
 Boolean(s.pvp)&&['kills','deaths','bounties'].every(k=>count(s.pvp[k]))&&s.pvp.bounties<=s.pvp.kills*MAX_POINTS;
export const copyCareer=({earned,kills,delivered,shield,weapon,ships,ship,pvp})=>
 ({earned,kills,delivered,shield,weapon,...(ships?{ships:[...ships],ship}:{}),pvp:{kills:pvp.kills,deaths:pvp.deaths,bounties:pvp.bounties}});
export const spentOf=s=>Object.values(MODULES).reduce((sum,m)=>
 sum+(m.level<=(m.field==='shieldModule'?s.shield:s.weapon)?m.price:0),shipsPrice(s.ships));

// Puts a saved career on a new ship. `claim` tells which entry into a flight
// this ship belongs to; the Worker ignores saves that carry an older one.
export function enlist(ship,{claim,state}){
 const base=copyCareer(state??NEW_CAREER);
 ship.career={claim,base};
 for(const [field,n] of [['shieldModule',base.shield],['weaponModule',base.weapon]])if(n)ship.fit[field]=moduleAt(field,n);
 if(base.ships)Object.assign(ship.fit,{ships:[...base.ships],profile:base.ship});
 ship.hp=hullOf(ship);ship.fit.shield=shieldCapacity(ship.fit);
 return ship;
}

// The simulator runs in a pilot's browser, so the Worker only accepts changes
// that a real flight could produce. Nothing goes down, modules and ships
// must be paid for, and gains since the flight was entered stay under a generous pace.
const PACE={earned:[1500,3000],kills:[30,60],delivered:[30,60]};
const PVP_PACE={kills:[20,30],deaths:[20,30],bounties:[30,18]};
const within=(pace,next,saved,base,minutes)=>Object.entries(pace).every(([k,[burst,perMinute]])=>
 next[k]>=saved[k]&&next[k]-base[k]<=burst+perMinute*minutes);
export function acceptCareer({next,saved,base,elapsed,rivals}){
 if(!isCareer(next))return null;
 saved??=NEW_CAREER;base??=NEW_CAREER;
 const minutes=Math.max(0,elapsed)/60000;
 if(!within(PACE,next,saved,base,minutes)||next.shield<saved.shield||next.weapon<saved.weapon||
  !(saved.ships??[]).every(id=>next.ships?.includes(id))||spentOf(next)>next.earned)return null;
 const result=copyCareer(next);
 // PvP results need a second pilot with a career in the same flight.
 if(!rivals||!within(PVP_PACE,next.pvp,saved.pvp,base.pvp,minutes))result.pvp=copyCareer(saved).pvp;
 return result;
}
