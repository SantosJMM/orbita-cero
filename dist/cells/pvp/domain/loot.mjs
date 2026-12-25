// Cores aboard a destroyed ship stay on the map, open to every pilot. Each is
// worth the same as any other delivery but keeps its own count, because its
// new owner never defeated the drone it came from.
import {CORE_TTL,distance,scatter} from '../../../sim.js?v=108';
import {endGuard,holdOf} from '../../ships/loadout.mjs?v=108';
import {cargoOf,emptyProgress,waitingOf} from '../../ships/economy.mjs?v=108';

const PICKUP=58,LIMIT=50;

export function dropCargo(loot,ship,t){
 const cargo=cargoOf(ship);
 if(!cargo.length)return false;
 ship.progress.cores=waitingOf(ship);
 cargo.forEach(({slot,life},i)=>loot.push({slot,life,...scatter(ship,i),until:t+CORE_TTL}));
 if(loot.length>LIMIT)loot.splice(0,loot.length-LIMIT);
 return true;
}
export function collectLoot(loot,pilots,t){
 return loot.filter(item=>{
  if(item.until<=t)return false;
  const near=Object.values(pilots).filter(p=>p.hp&&p.fit&&cargoOf(p).length<holdOf(p)&&distance(p,item)<=PICKUP)
   .sort((a,b)=>distance(a,item)-distance(b,item))[0];
  if(!near)return true;
  const {slot,life,x,y}=item;
  (near.progress??=emptyProgress()).cores.push({slot,life,x,y,carried:true,looted:true});
  endGuard(near);
  return false;
 });
}
// Where the salvage button leads: the pilot's own nearest core first,
// then the nearest dropped one.
export function salvageGoal(own,loot=[]){
 if(!own?.hp)return null;
 if(cargoOf(own).length>=holdOf(own))return null;
 const nearest=list=>[...list].sort((a,b)=>distance(own,a)-distance(own,b))[0];
 return nearest(waitingOf(own))??nearest(loot)??null;
}
