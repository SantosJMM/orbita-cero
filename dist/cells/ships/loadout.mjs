// Authoritative fitting and combat clocks for Celdas only. The mutable values
// are plain data; relative timers travel with the ship, not with its simulator.
// `speed` multiplies the cruise speed, `hold` is the number of cores aboard and
// `price` is paid once. A ship without a price belongs to every pilot.
export const SHIP_PROFILES=Object.freeze({
 vigia:Object.freeze({name:'Vigía I',role:'Escolta multipropósito',art:'vigia-i',weaponSlots:1,shieldSlots:1,hull:100,shield:40,shieldDelay:3500,shieldPerSecond:12,speed:1,hold:8,boostCooldown:6000,tier:0,price:0}),
 saeta:Object.freeze({name:'Saeta',role:'Ataque rápido',art:'saeta',weaponSlots:1,shieldSlots:1,hull:80,shield:40,shieldDelay:3500,shieldPerSecond:12,speed:1.2,hold:6,boostCooldown:4000,tier:1,price:5000}),
 bastion:Object.freeze({name:'Bastión',role:'Carguero blindado',art:'bastion',weaponSlots:1,shieldSlots:1,hull:180,shield:60,shieldDelay:3500,shieldPerSecond:12,speed:.88,hold:14,boostCooldown:6000,tier:2,price:12000}),
});
export const WEAPONS=Object.freeze({
 laser:Object.freeze({name:'Láser rápido',damage:20,cycle:520}),
 heavy:Object.freeze({name:'Cañón pesado',damage:36,cycle:1040}),
});
export const DEFAULT_SHIP='vigia';
export const DEFAULT_WEAPON='laser';
export const isShip=id=>typeof id==='string'&&Object.hasOwn(SHIP_PROFILES,id);
export const MAX_HOLD=Math.max(...Object.values(SHIP_PROFILES).map(s=>s.hold));
export const MAX_HULL=Math.max(...Object.values(SHIP_PROFILES).map(s=>s.hull));
const profileOf=ship=>SHIP_PROFILES[ship?.fit?.profile]??SHIP_PROFILES[DEFAULT_SHIP];
export const hullOf=ship=>profileOf(ship).hull;
export const holdOf=ship=>profileOf(ship).hold;
export const speedOf=ship=>profileOf(ship).speed;
// Bought ships, in catalog order. `fit.ships` exists only after a purchase.
export const ownsShip=(ships,id)=>isShip(id)&&(!SHIP_PROFILES[id].price||Boolean(ships?.includes(id)));
export const validShips=ships=>Array.isArray(ships)&&ships.length>0&&new Set(ships).size===ships.length&&
 ships.every(id=>isShip(id)&&SHIP_PROFILES[id].price>0);
export const shipsPrice=ships=>(ships??[]).reduce((sum,id)=>sum+SHIP_PROFILES[id].price,0);
// Moves the pilot, modules and damage to another ship they own.
export function boardShip(ship,id){
 const f=ship.fit,hull=ship.hp/hullOf(ship),charge=f.shield/shieldCapacity(f);
 f.profile=id;
 ship.hp=hull*hullOf(ship);f.shield=charge*shieldCapacity(f);
}
export const REINFORCED_SHIELD='reinforced';
export const WEAPON_AMPLIFIER='amplifier';
// One catalog defines fitting slots, benefits and station prices. The IDs and
// slot fields are persisted, and each level replaces the previous one; client input never contains a price or damage.
export const MODULES=Object.freeze({
 [REINFORCED_SHIELD]:Object.freeze({field:'shieldModule',level:1,name:'Escudo reforzado',price:150,shieldBonus:20}),
 'reinforced-2':Object.freeze({field:'shieldModule',level:2,name:'Escudo reforzado II',price:400,shieldBonus:40}),
 'reinforced-3':Object.freeze({field:'shieldModule',level:3,name:'Escudo reforzado III',price:900,shieldBonus:60}),
 [WEAPON_AMPLIFIER]:Object.freeze({field:'weaponModule',level:1,name:'Amplificador',price:150,damagePercent:25}),
 'amplifier-2':Object.freeze({field:'weaponModule',level:2,name:'Amplificador II',price:400,damagePercent:50}),
 'amplifier-3':Object.freeze({field:'weaponModule',level:3,name:'Amplificador III',price:900,damagePercent:75}),
});
export const MAX_LEVEL=3;
export const isModule=id=>typeof id==='string'&&Object.hasOwn(MODULES,id);
export const equippedModules=fit=>Object.keys(MODULES).filter(id=>fit?.[MODULES[id].field]===id);
export const moduleLevel=(fit,field)=>MODULES[fit?.[field]]?.level??0;
// Equipment level, from 0 to 8: both module levels plus the tier of the ship.
export const gearLevel=ship=>moduleLevel(ship?.fit,'shieldModule')+moduleLevel(ship?.fit,'weaponModule')+profileOf(ship).tier;
export const moduleAt=(field,level)=>Object.keys(MODULES).find(id=>MODULES[id].field===field&&MODULES[id].level===level)??null;
export const shieldCapacity=fit=>(SHIP_PROFILES[fit?.profile]?.shield??0)+(MODULES[fit?.shieldModule]?.shieldBonus??0);
export const BOOST_MS=400,BOOST_COOLDOWN=6000,GUARD_MS=3000;
export const SHIELD_FLASH_MS=230;
export const SHIELD_VISUAL_RADIUS=37;
const within=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
export const isWeapon=id=>typeof id==='string'&&Object.hasOwn(WEAPONS,id);

export function newFit(config){
 if(!config||typeof config.profile!=='string'||!Object.hasOwn(SHIP_PROFILES,config.profile)||!isWeapon(config.weapon))return null;
 return {profile:config.profile,weapon:config.weapon,shield:SHIP_PROFILES[config.profile].shield,shieldWait:0,weaponWait:0,shieldFlash:0};
}

export function shieldContact(ship,source){
 const dx=source.x-ship.x,dy=source.y-ship.y,d=Math.hypot(dx,dy);
 if(!d)return {x:ship.x,y:ship.y};
 const scale=Math.min(1,SHIELD_VISUAL_RADIUS/d);
 return {x:ship.x+dx*scale,y:ship.y+dy*scale};
}

export function readFit(fit){
 if(!fit||typeof fit.profile!=='string'||!Object.hasOwn(SHIP_PROFILES,fit.profile)||!isWeapon(fit.weapon))return null;
 if(fit.ships!==undefined&&!validShips(fit.ships)||!ownsShip(fit.ships,fit.profile))return null;
 for(const field of ['shieldModule','weaponModule']){
  const id=fit[field];
  if(id!==undefined&&(!isModule(id)||MODULES[id].field!==field))return null;
 }
 const p=SHIP_PROFILES[fit.profile],w=WEAPONS[fit.weapon];
 if(!within(fit.shield,0,shieldCapacity(fit))||!within(fit.shieldWait,0,p.shieldDelay)||
  !within(fit.weaponWait,0,Math.max(w.cycle,800))||!within(fit.shieldFlash,0,SHIELD_FLASH_MS))return null;
 const {profile,weapon,shield,shieldWait,weaponWait,shieldFlash}=fit;
 // Optional presentation metadata: older clients and checkpoints still work.
 const bearing=fit.shieldBearing;
 return {profile,weapon,shield,shieldWait,weaponWait,shieldFlash,
  ...(fit.ships?{ships:[...fit.ships]}:{}),
  ...Object.fromEntries(equippedModules(fit).map(id=>[MODULES[id].field,id])),
  ...Object.fromEntries([['boostLeft',BOOST_MS],['boostWait',BOOST_COOLDOWN],['guardLeft',GUARD_MS]].filter(([key,max])=>fit[key]>0&&fit[key]<=max).map(([key])=>[key,fit[key]])),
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
 for(const key of ['boostLeft','boostWait','guardLeft'])if(f[key]!==undefined){
  f[key]-=ms;
  if(!(f[key]>0))delete f[key];
 }
 f.shieldWait=Math.max(0,waiting-ms);
 f.shield=Math.min(shieldCapacity(f),f.shield+Math.max(0,ms-waiting)*p.shieldPerSecond/1000);
}

// A ship that has just returned cannot be hurt until it acts: firing or
// taking a dropped core ends the protection early.
export const guarded=ship=>ship?.fit?.guardLeft>0;
export const startGuard=ship=>{if(ship.fit)ship.fit.guardLeft=GUARD_MS;};
export const endGuard=ship=>{delete ship.fit?.guardLeft;};
export function impactShip(ship,damage,t,source){
 if(guarded(ship))return;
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

export const weaponOf=ship=>{
 const id=ship.fit?.weapon??DEFAULT_WEAPON;
 const base=WEAPONS[id],percent=MODULES[ship.fit?.weaponModule]?.damagePercent??0;
 return percent?{...base,damage:Math.round(base.damage*(100+percent)/100)}:base;
};
export const weaponReady=(ship,t)=>ship.fit?ship.fit.weaponWait<=0:t>=(ship.cool??0);
export function startWeaponCycle(ship,t){
 const {cycle}=weaponOf(ship);
 endGuard(ship);
 if(ship.fit)ship.fit.weaponWait=cycle;
 else ship.cool=t+cycle;
}
// These clocks exist only while they run, so older checkpoints stay valid.
export const canBoost=ship=>Boolean(ship?.hp&&ship.fit&&!ship.fit.boostWait&&ship.x2!=null);
export function startBoost(ship){
 if(!canBoost(ship))return false;
 Object.assign(ship.fit,{boostLeft:BOOST_MS,boostWait:profileOf(ship).boostCooldown});
 return true;
}
export function resetFit(ship){
 if(!ship.fit)return;
 const modules=equippedModules(ship.fit),{ships}=ship.fit;
 ship.fit=newFit(ship.fit);
 if(ships)ship.fit.ships=ships;
 for(const id of modules)ship.fit[MODULES[id].field]=id;
 ship.fit.shield=shieldCapacity(ship.fit);
 ship.fit.weaponWait=800;
}
