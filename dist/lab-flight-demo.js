import {DRONE,distance,docked,obstruction,join} from './sim.js?v=107';
import {createFlightCrossingWire} from './flight-crossing-wire.js?v=107';
import {LAB_CELL,LAB_OFFSET,labPoint} from './lab-geometry.js?v=2-v40';

export const DEMO_PILOT='6ae48f70-b964-4c79-9c20-77dc05357dd0';
export const CELL_PILOTS=Object.freeze({A:'bc42a527-d295-474f-a7ae-940cf994b4a1',B:'bc42a527-d295-474f-a7ae-940cf994b4a2'});
export const isFlightDemo=preset=>preset==='world'||preset==='crossing';
const border=LAB_CELL.w;
const patrol=[{x:1000,y:265},{x:880,y:160},{x:675,y:220},{x:660,y:420}];

export function createFlightDemo(preset,{id,world,now,act}){
 const arena=world.sectors[1],own=arena.pilots[id],wing=arena.pilots[DEMO_PILOT];
 let wingDocking=false,focus=null,lastPlan=-Infinity,wingIndex=0,phase='approach',lastDrone=null,waves=0,crossingWire=null,lastAuthority='A';
 const send=(pilot,kind,extras,t)=>act(world,pilot,{kind,...extras},t);
 const route=(pilot,point,t)=>send(pilot,'waypoint',labPoint(point),t);
 const fire=(pilot,target,life,t)=>{
  send(pilot,'target',{target,life},t);
  send(pilot,'fire',{target,life},t);
 };
 const roles=preset==='crossing'?{
  [id]:{label:'P01 · CRUZA'},
  [CELL_PILOTS.A]:{label:'P02 · SIM A',cell:'A'},
  [CELL_PILOTS.B]:{label:'P03 · SIM B',cell:'B'},
  [DEMO_PILOT]:{label:'P04 · ATACA'},
 }:null;
 if(preset==='crossing'){
  // These two slots belong to the local lab only, never a network roster.
  join(arena,CELL_PILOTS.A,now,'labA');
  join(arena,CELL_PILOTS.B,now,'labB');
  Object.assign(arena.pilots[CELL_PILOTS.A],labPoint({x:697,y:116,a:0}));
  Object.assign(arena.pilots[CELL_PILOTS.B],labPoint({x:889,y:111,a:Math.PI}));
  Object.assign(own,labPoint({x:585,y:222}));
  Object.assign(wing,labPoint({x:655,y:322,a:0}));
  Object.assign(arena.drone,{hp:0,back:Infinity});
  send(id,'waypoint',{x:border+8,y:222+LAB_OFFSET.y},now);
  crossingWire=createFlightCrossingWire({id,attackerId:DEMO_PILOT,initial:own,border});
  route(DEMO_PILOT,{x:753,y:322},now);
  route(CELL_PILOTS.A,{x:738,y:163},now);
  route(CELL_PILOTS.B,{x:897,y:152},now);
 }else{
  Object.assign(own,labPoint({x:285,y:520}));
  Object.assign(wing,labPoint({x:1000,y:260,a:0}));
  Object.assign(arena.drone,labPoint({x:680,y:310,life:now,cool:now+1500}));
  route(DEMO_PILOT,patrol[1],now);
  wingIndex=1;
 }
 function crossFrame(t,dt,tickWorld){
  // The display copy must never be stepped by the arena while a peer owns it.
  delete arena.pilots[id];
  tickWorld(world,dt,t);
  crossingWire.frame(t,dt,wing);
  Object.assign(own,crossingWire.project());
  arena.pilots[id]=own;
  const shot=crossingWire.drainShot();
  if(shot)arena.shots.push({...shot,seq:++arena.soundSeq});
  const current=crossingWire.inspect().cell;
  if(current==='B'&&lastAuthority!=='B'){
   route(CELL_PILOTS.A,{x:690,y:116},t);
   route(CELL_PILOTS.B,{x:910,y:186},t);
  }
  lastAuthority=current;
 }
 function living(t){
  const wingCarrying=arena.cores.some(c=>c.carrier===DEMO_PILOT);
  if(!wing.hp){send(DEMO_PILOT,'respawn',{},t);wingDocking=false;}
  else if(wingCarrying){
   if(!wingDocking||wing.dockStatus==='blocked')send(DEMO_PILOT,'dock',{},t);
   wingDocking=true;
  }else if(wingDocking||wing.dockStatus==='arrived'||wing.dockStatus==='blocked'||wing.x2===null){
   wingDocking=false;
   wingIndex=(wingIndex+1)%patrol.length;
   route(DEMO_PILOT,patrol[wingIndex],t);
  }
  if(!own.hp){
   phase='respawn';
   send(id,'respawn',{},t);
   return;
  }
  const {drone,cores}=arena;
  const core=cores.find(c=>c.carrier===id)??cores.find(c=>!c.carrier)??cores[0];
  if(drone.hp&&lastDrone!==drone.life){lastDrone=drone.life;waves++;}
  let key,kind,point;
  if(core?.carrier===id){
   phase='dock';key='dock';kind='dock';
  }else if(core&&!core.carrier){
   phase='collect';key='collect';kind='waypoint';point=core;
  }else if(core?.carrier===DEMO_PILOT){
   phase='escort';key='escort';kind='waypoint';point=labPoint({x:645,y:560});
  }else if(drone.hp){
   const clear=!docked(own,arena.sector)&&distance(own,drone)<365&&!obstruction(own,drone,arena.sector);
   if(clear){
    phase='combat';key='fire';kind='stop';
    fire(id,DRONE,drone.life,t);
   }else{
    phase='approach';key='approach';kind='waypoint';
    point=docked(own,arena.sector)?labPoint({x:605,y:475}):drone;
   }
  }else{
   phase='wait';key='wait';kind='waypoint';point=labPoint({x:605,y:475});
  }
  const movingTarget=key==='approach'&&t-lastPlan>=450;
  if(key!==focus||movingTarget){send(id,kind,point,t);focus=key;lastPlan=t;}
 }
 return {
  keepAlive(t){if(roles)for(const pilot of Object.values(CELL_PILOTS))arena.pilots[pilot].seen=t;},
  frame(t,dt,tickWorld){if(crossingWire)crossFrame(t,dt,tickWorld);else{tickWorld(world,dt,t);living(t);}},
  network:(kind,value)=>kind==='delay'?crossingWire?.setDelay(value):kind==='link'?crossingWire?.toggleLink():kind==='retry'?crossingWire?.resend():false,
  inspect(){
   const net=crossingWire?.inspect();
   return {preset,phase:net?.phase??phase,cell:net?.cell??null,handoffs:net?.handoffs??0,hits:net?.hits??0,
    waves,roles,authority:net?.cell?CELL_PILOTS[net.cell]:null,border:crossingWire?border:null,deliveries:arena.deliveries,net};
  }
 };
}
