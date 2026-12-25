import {impactShip,shieldContact} from '../../../ships/loadout.mjs?v=106';
import {distance,obstruction} from '../../../../sim.js?v=106';
import {LAB_SECTOR} from '../../../../lab-geometry.js?v=2-v40';
import {enemyDamage} from '../../../missions/danger.mjs?v=106';
import {copyPoint,leadPoint,walk} from '../arena.mjs?v=106';

export const HIT_RADIUS=34;

export function provoked({d,live,t,spec},anchor){
 return t<d.alertUntil&&live.find(([id,p])=>id===d.alert&&
  p.life===(d.alertLife??p.life)&&distance(p,anchor)<spec.leash);
}

// A charged shot belongs to the target life that was originally marked.
export function resolveAim({d,base,spec,live,t,onBeam},chosen){
 d.tracking=chosen?.[0]??null;
 if(d.aim&&(d.aim.id!==chosen?.[0]||d.aim.life!==chosen?.[1]?.life)){
  d.aim=null;d.cool=t+350;
 }
 if(!d.aim)return false;
 d.mode='aim';
 const aim=d.aim;
 if(t<aim.at)return true;
 d.aim=null;d.cool=t+spec.cadence;
 const rock=obstruction(d,aim,LAB_SECTOR);
 let end=rock??aim;
 const victim=live.find(([id,p])=>id===aim.id&&p.life===aim.life)?.[1];
 if(victim&&!rock&&distance(victim,aim)<=HIT_RADIUS&&!obstruction(d,victim,LAB_SECTOR)){
  const damage=enemyDamage(spec,victim);
  if(victim.fit?.shield>=damage)end=shieldContact(victim,d);
  impactShip(victim,damage,t,d);
  if(!victim.hp)Object.assign(victim,{back:t+2500,x2:null,y2:null,route:null,routeGoal:null,steerUntil:0});
 }
 onBeam(base,d,end,t,'drone',Boolean(rock),spec.kind);
 return true;
}

export function attack(ctx,[id,p],onClose){
 const {d,base,spec,dt,t,mates}=ctx;
 d.mode='chase';
 const gap=distance(d,p),cover=obstruction(d,p,LAB_SECTOR);
 if(gap<=spec.range&&!cover&&t>=d.cool){
  const ahead=spec.leads?leadPoint(p,spec.wind/1000):copyPoint(p);
  const mark=obstruction(d,ahead,LAB_SECTOR)?copyPoint(p):ahead;
  d.a=Math.atan2(mark.y-d.y,mark.x-d.x);
  d.mode='aim';d.aim={...mark,id,life:p.life,at:t+spec.wind};
 }else if(gap>spec.stand||cover)walk(d,p,base,spec.speed,dt,t,mates);
 else onClose?.(ctx,p,gap);
}

export function sidestep({d,base,spec,dt,t,mates},p,gap){
 if(gap>=150)return;
 const a=Math.atan2(d.y-p.y,d.x-p.x)+(d.life%2?.55:-.55);
 walk(d,{x:d.x+Math.cos(a)*80,y:d.y+Math.sin(a)*80},base,spec.speed*.75,dt,t,mates);
}
