import {DRONE} from './sim.js?v=waypoint1-v40';
import {newWorld,joinWorld,leaveWorld,actWorld,tickWorld,pilotFor,worldSnapshot} from './world.js?v=4-v40';

import {MAP_REVISION} from './lab-geometry.js?v=2-v40';

const VERSION=13;
const FRAME_MS=50;
const HEARTBEAT_MS=1000;
const RETIRE_MS=20000;
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const isId=id=>typeof id==='string'&&ID.test(id);
const counter=n=>Number.isSafeInteger(n)&&n>0;
const sched={every:(fn,ms)=>setInterval(fn,ms),clear:id=>clearInterval(id)};

export function validInput(input){
 if(!input||typeof input!=='object')return false;
 if(input.sector!==undefined&&(![1,2].includes(input.sector)||!Number.isSafeInteger(input.visit)||input.visit<0))return false;
 switch(input.kind){
 case 'move':case 'steer':case 'waypoint':return Number.isFinite(input.x)&&Number.isFinite(input.y);
 case 'target':case 'clear-target':case 'fire':return (input.target===DRONE||isId(input.target))&&Number.isSafeInteger(input.life)&&input.life>=0;
 case 'stop':case 'dock':case 'respawn':case 'gate':case 'jump':return true;
 default:return false;
 }
}
function validSnapshot(m){
 return counter(m.term)&&counter(m.revision)&&m.state?.mapRevision===MAP_REVISION&&worldSnapshot(m.state);
}

// Only the holder of the room's exclusive Web Lock advances the simulation.
// A surviving replica starts at its last accepted snapshot, never from fresh().
export function connectRoom({id,roomKey,channel,locks,clock=Date.now,scheduler=sched,onState=()=>{},onError=()=>{}}){
 if(!isId(id))throw TypeError('Invalid pilot id');
 let state=newWorld(),host=false,closed=false,leader=null,term=0,revision=0,inputSerial=0;
 let frame=null,beat=null,release=null,previous=clock();
 const abort=new AbortController();
 const retired=new Map(),receivedInput=new Map();
 const send=m=>channel.postMessage({v:VERSION,from:id,...m});
 function publish(){
  revision++;
  send({type:'snapshot',term,revision,state});
  onState(state,true);
 }
 function heartbeat(){if(!host&&!closed)send({type:'hello'});}
 function expire(t){
  for(const [peer,until] of retired)if(t>=until)retired.delete(peer);
  for(const peer of receivedInput.keys())if(!Boolean(pilotFor(state,peer)))receivedInput.delete(peer);
 }
 function advance(){
  if(!host||closed)return;
  const t=clock();
  joinWorld(state,id,t);
  tickWorld(state,Math.max(0,Math.min(.15,(t-previous)/1000)),t);
  previous=t;
  expire(t);
  publish();
 }
 function acceptSnapshot(m){
  if(host||retired.has(m.from)||!validSnapshot(m))return;
  if(m.term<term||(m.term===term&&(m.from!==leader||m.revision<=revision)))return;
  state=m.state;leader=m.from;term=m.term;revision=m.revision;
  expire(clock());
  onState(state,false);
 }
 function receive({data:m}){
  if(closed||!m||m.v!==VERSION||!isId(m.from)||m.from===id)return;
  if(m.type==='snapshot'){acceptSnapshot(m);return;}
  const t=clock();
  if(m.type==='bye'){
   retired.set(m.from,t+RETIRE_MS);
   if(host&&Boolean(pilotFor(state,m.from))){leaveWorld(state,m.from,t);receivedInput.delete(m.from);publish();}
   return;
  }
  if(!host||retired.has(m.from))return;
  if(m.type==='hello'){
   const hadSeat=Boolean(pilotFor(state,m.from));
   joinWorld(state,m.from,t);
   if(!hadSeat&&Boolean(pilotFor(state,m.from)))publish();
   return;
  }
  if(m.type!=='input'||m.to!==id||m.term!==term||!Boolean(pilotFor(state,m.from))||
     !counter(m.serial)||m.serial<=(receivedInput.get(m.from)??0)||!validInput(m.input))return;
  receivedInput.set(m.from,m.serial);
  actWorld(state,m.from,m.input,t);
 }
 channel.addEventListener('message',receive);
 beat=scheduler.every(heartbeat,HEARTBEAT_MS);
 heartbeat();
 const lock=locks.request(roomKey,{mode:'exclusive',signal:abort.signal},()=>{
  if(closed)return;
  const t=clock();
  // A prior holder can only release on leaving the page. It may not have
  // managed to send a final snapshot, so remove its seat during promotion.
  if(leader&&leader!==id)leaveWorld(state,leader,t);
  for(const peer of retired.keys())leaveWorld(state,peer,t);
  joinWorld(state,id,t);
  host=true;leader=id;term=Math.max(term+1,Math.trunc(t),1);revision=0;previous=t;
  return new Promise(resolve=>{
   release=resolve;
   frame=scheduler.every(advance,FRAME_MS);
   publish();
  });
 });
 lock.catch(e=>{
  if(closed)return;
  close();
  onError(e);
 });
 function input(input){
  if(closed||!validInput(input))return false;
  if(host){actWorld(state,id,input,clock());return true;}
  if(!leader||retired.has(leader))return false;
  send({type:'input',to:leader,term,serial:++inputSerial,input});
  return true;
 }
 function close(){
  if(closed)return;
  if(host){
   leaveWorld(state,id,clock());
   publish();
  }
  send({type:'bye'});
  closed=true;host=false;
  if(frame!==null)scheduler.clear(frame);
  if(beat!==null)scheduler.clear(beat);
  channel.removeEventListener('message',receive);channel.close();
  if(release)release();else abort.abort();
 }
 return {input,close};
}
