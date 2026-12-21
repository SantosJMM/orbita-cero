// Authoritative fitting and combat clocks for Celdas only. The mutable values
// are plain data; relative timers travel with the ship, not with its simulator.
export const SHIP_PROFILES=Object.freeze({
 vigia:Object.freeze({name:'Vigía I',role:'Escolta multipropósito',art:'vigia-i',weaponSlots:1,shieldSlots:1,hull:100,shield:40,shieldDelay:3500,shieldPerSecond:12}),
});
export const WEAPONS=Object.freeze({
 laser:Object.freeze({name:'Láser rápido',damage:20,cycle:520}),
 heavy:Object.freeze({name:'Cañón pesado',damage:36,cycle:1040}),
});
export const DEFAULT_SHIP='vigia';
export const DEFAULT_WEAPON='laser';
export const REINFORCED_SHIELD='reinforced';
export const shieldCapacity=fit=>(SHIP_PROFILES[fit?.profile]?.shield??0)+(fit?.shieldModule===REINFORCED_SHIELD?20:0);
export const SHIELD_FLASH_MS=230;
export const SHIELD_VISUAL_RADIUS=37;
const within=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
export const isWeapon=id=>typeof id==='string'&&Object.hasOwn(WEAPONS,id);

export function newFit(config){
 if(!config||typeof config.profile!=='string'||!Object.hasOwn(SHIP_PROFILES,config.profile)||!isWeapon(config.weapon))return null;
 return {profile:config.profile,weapon:config.weapon,shield:SHIP_PROFILES[config.profile].shield,shieldWait:0,weaponWait:0,shieldFlash:0};
}

// Migrate a legacy seat only where this browser actually simulates it.
export function fitLegacySeat(ship,t){
 if(ship.fit)return ship;
 const fit=newFit({profile:DEFAULT_SHIP,weapon:DEFAULT_WEAPON});
 if(!ship.hp)fit.shield=0;
 fit.weaponWait=Math.min(800,Math.max(0,(ship.cool??t)-t));
 return {...ship,fit};
}

export function shieldContact(ship,source){
 const dx=source.x-ship.x,dy=source.y-ship.y,d=Math.hypot(dx,dy);
 if(!d)return {x:ship.x,y:ship.y};
 const scale=Math.min(1,SHIELD_VISUAL_RADIUS/d);
 return {x:ship.x+dx*scale,y:ship.y+dy*scale};
}

export function readFit(fit){
 if(!fit||typeof fit.profile!=='string'||!Object.hasOwn(SHIP_PROFILES,fit.profile)||!isWeapon(fit.weapon))return null;
 if(fit.shieldModule!==undefined&&fit.shieldModule!==REINFORCED_SHIELD)return null;
 const p=SHIP_PROFILES[fit.profile],w=WEAPONS[fit.weapon];
 if(!within(fit.shield,0,shieldCapacity(fit))||!within(fit.shieldWait,0,p.shieldDelay)||
  !within(fit.weaponWait,0,Math.max(w.cycle,800))||!within(fit.shieldFlash,0,SHIELD_FLASH_MS))return null;
 const {profile,weapon,shield,shieldWait,weaponWait,shieldFlash}=fit;
 // Optional presentation metadata: older clients and checkpoints still work.
 const bearing=fit.shieldBearing;
 return {profile,weapon,shield,shieldWait,weaponWait,shieldFlash,
  ...(fit.shieldModule?{shieldModule:fit.shieldModule}:{}),
  ...(shieldFlash>0&&within(bearing,-Math.PI,Math.PI)?{shieldBearing:bearing}:{})};
}

export function fitFields(fit){
 const safe=readFit(fit);
 return safe?{fit:safe}:{};
}

export function stepFit(ship,dt){
 const f=ship.fit;if(!f||!ship.hp)return;
 const p=SHIP_PROFILES[f.profile],ms=dt*1000,waiting=f.shieldWait;
 f.weaponWait=Math.max(0,f.weaponWait-ms);
 f.shieldFlash=Math.max(0,f.shieldFlash-ms);
 if(!f.shieldFlash)delete f.shieldBearing;
 f.shieldWait=Math.max(0,waiting-ms);
 f.shield=Math.min(shieldCapacity(f),f.shield+Math.max(0,ms-waiting)*p.shieldPerSecond/1000);
}

export function impactShip(ship,damage,t,source){
 const f=ship.fit;
 if(f){
  const absorbed=Math.min(f.shield,damage);
  f.shield-=absorbed;damage-=absorbed;
  f.shieldWait=SHIP_PROFILES[f.profile].shieldDelay;
  if(absorbed){
   f.shieldFlash=SHIELD_FLASH_MS;
   const dx=source?.x-ship.x,dy=source?.y-ship.y;
   if(Number.isFinite(dx)&&Number.isFinite(dy)&&(dx||dy))f.shieldBearing=Math.atan2(dy,dx);
   else delete f.shieldBearing;
  }
 }
 if(damage){ship.hp=Math.max(0,ship.hp-damage);ship.hurt=t+230;}
}

export const weaponOf=ship=>ship.fit?WEAPONS[ship.fit.weapon]:WEAPONS[DEFAULT_WEAPON];
export const weaponReady=(ship,t)=>ship.fit?ship.fit.weaponWait<=0:t>=(ship.cool??0);
export function startWeaponCycle(ship,t){
 const {cycle}=weaponOf(ship);
 if(ship.fit)ship.fit.weaponWait=cycle;
 else ship.cool=t+cycle;
}
export function resetFit(ship){
 if(!ship.fit)return;
 const module=ship.fit.shieldModule;
 ship.fit=newFit(ship.fit);
 if(module){ship.fit.shieldModule=module;ship.fit.shield=shieldCapacity(ship.fit);}
 ship.fit.weaponWait=800;
}
