// Browser-independent geometry, navigation and safe spawn locations for Celdas.
import {docked,distance,obstruction,cruiseSpeed} from '../../../sim.js?v=101';
import {LAB_CELL,LAB_SECTOR} from '../../../lab-geometry.js?v=2-v40';
import {sectorOf} from '../../../sectors.js?v=3-v40';
import {routeTo,clearLeg} from '../../../nav.js?v=7';
import {cell} from './profiles.mjs?v=101';

export const bounds=k=>cell(k)==='A'?[36,LAB_CELL.w-16]:[LAB_CELL.w+16,3164];
export const positions={
 A:[{x:1010,y:520},{x:1230,y:870},{x:950,y:1040},{x:710,y:1200}],
 A2:[{x:1080,y:820},{x:1270,y:1080},{x:800,y:1030},{x:590,y:690}],
 B:[{x:1970,y:495},{x:2020,y:950},{x:2300,y:810},{x:2620,y:980}],
 B2:[{x:2050,y:720},{x:2200,y:1090},{x:2410,y:620},{x:2620,y:1120}],
 A3:[{x:350,y:330},{x:510,y:1530},{x:1190,y:1580},{x:1310,y:340}],
 B3:[{x:2890,y:1450},{x:2810,y:350},{x:1940,y:1460},{x:2030,y:290}],
 A4:[{x:1310,y:340},{x:510,y:1530},{x:350,y:330},{x:1190,y:1580}],
 B4:[{x:2030,y:290},{x:2810,y:350},{x:2890,y:1450},{x:1940,y:1460}],
};
export const pilotReturn={A:[{x:1150,y:740},{x:895,y:740},{x:532,y:435}],B:[{x:2070,y:450},{x:2490,y:750},{x:2770,y:650}]};
const sector=sectorOf(LAB_SECTOR);
export const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
export const near=(x,y)=>sector.rocks.every(r=>Math.hypot(r.x-x,r.y-y)>r.r+17);
export const rangeCell=(p,k)=>p&&((p.x<LAB_CELL.w)===(cell(k)==='A'));
export const copyPoint=({x,y})=>({x,y});
export function pickSpawn(k,life,pilots,army){
 const spots=positions[k];
 for(let i=0;i<spots.length;i++){
  const q=spots[((life-1)*2+i)%spots.length];
  if(!near(q.x,q.y)||distance(q,sector.dock)<=sector.dock.r+85||
    Object.values(pilots).some(p=>p.hp&&distance(p,q)<185)||
    Object.entries(army).some(([other,p])=>other!==k&&p.hp&&distance(p,q)<130))continue;
  return q;
 }
 return null;
}
export function walk(d,q,k,speed,dt,t,spacing,xBounds=bounds(k)){
 if(distance(d,q)<5)return;
 const clear=clearLeg(d,q,sector.rocks);
 if(clear)d.route=null;
 else if(!d.route||d.routeAt<=t){
  d.route=routeTo(d,q,sector.rocks,sector.w,sector.h)??[];
  d.routeAt=t+400;
 }
 while(d.route?.length&&distance(d,d.route[0])<7)d.route.shift();
 const via=d.route?.[0]??q,angle=Math.atan2(via.y-d.y,via.x-d.x);
 const advance=Math.min(distance(d,via),speed*dt);
 for(const skew of [0,.65,-.65,1.2,-1.2,1.8,-1.8]){
  const x=clamp(d.x+Math.cos(angle+skew)*advance,...xBounds);
  const y=clamp(d.y+Math.sin(angle+skew)*advance,36,1964);
  if(near(x,y)&&!docked({x,y},LAB_SECTOR)&&spacing.every(p=>
     Math.hypot(p.x-x,p.y-y)>=Math.min(58,distance(d,p)))){
   d.x=x;d.y=y;d.a=angle;break;
  }
 }
}
// Where the pilot will be at cruise speed if the course does not change.
// Turning, stopping or boosting while the shot charges makes it miss.
export function leadPoint(p,seconds){
 const at=copyPoint(p);
 const legs=p.route?.length?p.route:p.x2!=null?[{x:p.x2,y:p.y2}]:[];
 let left=cruiseSpeed(p)*seconds;
 for(const leg of legs){
  const gap=distance(at,leg);
  if(!gap)continue;
  const share=Math.min(1,left/gap);
  const next={x:at.x+(leg.x-at.x)*share,y:at.y+(leg.y-at.y)*share};
  const rock=obstruction(at,next,LAB_SECTOR);
  if(rock)return {x:rock.x-(leg.x-at.x)/gap*12,y:rock.y-(leg.y-at.y)/gap*12};
  Object.assign(at,next);
  if(left<=gap)break;
  left-=gap;
 }
 return at;
}
// Retreat stays inside the same simulation cell and avoids the station and rocks.
export function escapePoint(k,d,attacker){
 if(!attacker)return d.escape??d.home;
 const away=Math.atan2(d.y-attacker.y,d.x-attacker.x);
 const options=[0,.6,-.6,1.25,-1.25,1.9,-1.9].map(turn=>({
  x:clamp(d.x+Math.cos(away+turn)*240,...bounds(k)),
  y:clamp(d.y+Math.sin(away+turn)*240,36,1964),
 })).concat(positions[k]);
 const score=q=>distance(q,attacker)-distance(q,d)*.30-(clearLeg(d,q,sector.rocks)?0:90);
 return options.filter(q=>distance(d,q)>30&&near(q.x,q.y)&&!docked(q,LAB_SECTOR))
  .sort((a,b)=>score(b)-score(a))[0]??d.home;
}
