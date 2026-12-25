// A core aboard a destroyed ship stays on the map, open to every pilot. It is
// worth the same as any other delivery but keeps its own count, because its
// new owner never defeated the drone it came from.
import {CORE_TTL,distance} from '../../../sim.js?v=101';
import {endGuard} from '../../ships/loadout.mjs?v=100';
import {emptyProgress} from '../../ships/economy.mjs?v=101';

const PICKUP=58,LIMIT=50;

export function dropCargo(loot,ship,t){
 const core=ship.progress?.core;
 if(!core)return false;
 ship.progress.core=null;
 if(!core.carried)return false;
 const {slot,life}=core;
 loot.push({slot,life,x:ship.x,y:ship.y,until:t+CORE_TTL});
 if(loot.length>LIMIT)loot.shift();
 return true;
}
export function collectLoot(loot,pilots,t){
 return loot.filter(item=>{
  if(item.until<=t)return false;
  const near=Object.values(pilots).filter(p=>p.hp&&p.fit&&!p.progress?.core&&distance(p,item)<=PICKUP)
   .sort((a,b)=>distance(a,item)-distance(b,item))[0];
  if(!near)return true;
  const {slot,life,x,y}=item;
  (near.progress??=emptyProgress()).core={slot,life,x,y,carried:true,looted:true};
  endGuard(near);
  return false;
 });
}
// Where the salvage button leads: the pilot's own core first, then the
// nearest dropped one.
export function salvageGoal(own,loot=[]){
 if(!own?.hp)return null;
 const core=own.progress?.core;
 if(core)return core.carried?null:core;
 return [...loot].sort((a,b)=>distance(own,a)-distance(own,b))[0]??null;
}
