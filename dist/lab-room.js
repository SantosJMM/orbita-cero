import {newWorld,joinWorld,pilotFor,actWorld,tickWorld,sectorFor} from './world.js?v=4-v40';
import {sectorOf} from './sectors.js?v=3-v40';
import {validInput} from './room.js?v=waypoint1-v40';
import {createFlightDemo,DEMO_PILOT,isFlightDemo} from './lab-flight-demo.js?v=5-v40';
import {fresh} from './sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from './lab-geometry.js?v=2-v40';
const presets=['combat','rescue','extract','world','crossing'];
const defaultTimers={every:(fn,ms)=>setInterval(fn,ms),clear:id=>clearInterval(id)};
export function connectLab({id,onState,onCredits,clock=Date.now,timers=defaultTimers}){
 let state,credits=0,selected='combat',previous=clock(),time=previous,closed=false,paused=false,deliveries=0,demo=null;
 function reset(preset=selected){
  if(closed||!presets.includes(preset))return false;
  selected=preset;const t=clock();previous=time=t;paused=false;
  state=newWorld();
  if(isFlightDemo(preset))state.sectors[1]=fresh(LAB_SECTOR);
  joinWorld(state,id,t);
  const arena=state.sectors[1],pilot=pilotFor(state,id),dock=sectorOf(1).dock;
  credits=0;deliveries=0;demo=null;
  if(preset==='combat'){
   Object.assign(pilot,{x:470,y:530});
   Object.assign(arena.drone,{x:740,y:510,cool:t+2400});
  }else if(preset==='rescue'){
   Object.assign(pilot,{x:dock.x-178,y:dock.y,hp:18});
   Object.assign(arena.drone,{hp:0,back:t+45000});
  }else if(preset==='extract'){
   Object.assign(pilot,{x:dock.x-165,y:dock.y});
   Object.assign(arena.drone,{hp:0,back:t+60000});
   arena.core={x:pilot.x,y:pilot.y,carrier:id,dropped:t,expires:t+60000};
  }else if(isFlightDemo(preset)){
   joinWorld(state,DEMO_PILOT,t);
   demo=createFlightDemo(preset,{id,world:state,now:t,act:actWorld});
  }
  onCredits(credits);onState(state,true);return true;
 }
 reset();
 const timer=timers.every(()=>{
  if(closed)return;
  const wall=clock(),delta=Math.max(0,Math.min(150,wall-previous));
  previous=wall;
  if(paused)return;
  const t=demo?time+delta:wall;time=t;
  joinWorld(state,id,t);
  if(demo)joinWorld(state,DEMO_PILOT,t);
  demo?.keepAlive(t);
  if(demo)demo.frame(t,delta/1000,tickWorld);else tickWorld(state,delta/1000,t);
  const total=Object.values(state.sectors).reduce((n,s)=>n+s.deliveries,0);
  if(total>deliveries){credits+=(total-deliveries)*50;deliveries=total;onCredits(credits);}
  onState(state,true);
 },50);
 return {
  now:()=>demo?time:clock(),reset,
  network:(kind,value)=>!closed&&demo?.network(kind,value),
  togglePause(){if(!demo||closed)return false;paused=!paused;previous=clock();return paused;},
  addCredits(){if(closed||demo)return false;credits=Math.min(credits+500,10000);onCredits(credits);return true;},
  input(input){return !closed&&!demo&&validInput(input)&&actWorld(state,id,input,clock());},
  snapshot(){return {sector:sectorFor(state,id),credits,preset:selected,demo:demo?{...demo.inspect(),paused}:null};},
  close(){if(closed)return;closed=true;timers.clear(timer);},
 };
}
