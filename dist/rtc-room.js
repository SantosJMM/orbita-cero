import {newWorld,joinWorld,leaveWorld,actWorld,tickWorld,pilotFor,allPilots,worldSnapshot} from './world.js?v=2';
import {validInput} from './room.js?v=waypoint1';
import {makeCheckpoint,restoreCheckpoint,SAVE_EVERY} from './match-save.js?v=4';
import {isPilotId} from './rtc-peer.js?v=3';
const FRAME=50, TIMEOUT=21000, MAX_BUFFER=65536;
const timers={every:(fn,ms)=>setInterval(fn,ms),clear:id=>clearInterval(id)};
function snapshotShape(s,id){
 if(!worldSnapshot(s)||!pilotFor(s,id))return false;
 const pilots=allPilots(s),ids=Object.keys(pilots);
 return ids.length===2&&ids.every(key=>isPilotId(key)&&['a','b'].includes(pilots[key]?.slot)&&
  ['x','y','a','hp','life'].every(k=>Number.isFinite(pilots[key][k])))&&
  Object.values(s.sectors).every(z=>['x','y','a','hp','life'].every(k=>Number.isFinite(z.drone[k])));
}
// The PC owns the simulation. The guest sends only input, never its own state
// or seat account on input packets. The ordered channel preserves target/fire.
export function connectRtcRoom({id,host,channel,onState,onEnd,checkpoint=null,onSave=null,clock=Date.now,scheduler=timers}){
 let state=newWorld(),peerId=null,seq=0,seenSeq=0,closed=false,clockOffset=0,ready=false;
 let frame=null,beat=null,previous=clock(),seen=previous,rateAt=previous,rate=0;
 let saveAt=0,savedEvents=[],savedTransits=-1;
 function save(t=clock(),force=true){
  if(closed||!host||!peerId||!onSave)return null;
  const events=[state.sectors[1].lastEvent,state.sectors[2].lastEvent];
  const meaningful=state.transits!==savedTransits||events.some((e,i)=>e!==savedEvents[i]);
  if(!force&&!meaningful&&t<saveAt)return null;
  saveAt=t+SAVE_EVERY;savedEvents=events;savedTransits=state.transits;
  return onSave(makeCheckpoint(state,t));
 }
 const send=(packet,{ephemeral=false}={})=>{
  if(closed||channel.readyState!=='open')return false;
  if(channel.bufferedAmount>MAX_BUFFER){
   if(!ephemeral)end('Conexión saturada. Crea otra sala.');
   return false;
  }
  try{channel.send(JSON.stringify(packet));return true;}
  catch{end('Se perdió la conexión con el otro dispositivo.');return false;}
 };
 function publish(t){
  if(peerId)send({type:'state',seq:++seq,t,state},{ephemeral:true});
  if(!closed)onState(state,true);
 }
 function receive(e){
  if(closed||typeof e.data!=='string'||e.data.length>MAX_BUFFER)return;
  let m;try{m=JSON.parse(e.data);}catch{return;}
  if(!m||typeof m!=='object')return;
  const t=clock();
  if(m.type==='bye'){end(host?'El invitado salió de la partida.':'El anfitrión cerró la partida.');return;}
  if(host){
   if(m.type==='hello'&&!peerId&&isPilotId(m.id)&&m.id!==id){
    peerId=m.id;seen=t;state=restoreCheckpoint(checkpoint,id,peerId,t)??state;
    joinWorld(state,peerId,t);save(t);publish(t);return;
   }
   if(!peerId)return;
   if(m.type==='heartbeat'){seen=t;return;}
   if(m.type==='input'&&Number.isSafeInteger(m.seq)&&m.seq>seenSeq&&validInput(m.input)){
    seenSeq=m.seq;
    if(t-rateAt>=1000){rateAt=t;rate=0;}
    // A cease command must not be lost to a burst of steer messages.
    if(m.input.kind!=='stop'&&++rate>80)return;
    seen=t;if(actWorld(state,peerId,m.input,t)&&m.input.kind==='jump'){save(t);publish(t);}
   }
  }else if(m.type==='state'&&Number.isSafeInteger(m.seq)&&m.seq>seenSeq&&Number.isFinite(m.t)&&snapshotShape(m.state,id)){
   seen=t;seenSeq=m.seq;state=m.state;clockOffset=m.t-t;ready=true;onState(state,false);
  }
 }
 function run(){
  if(closed)return;
  const t=clock();
  if(t-seen>TIMEOUT){end('No llegan datos del otro dispositivo. Mantén el juego abierto y vuelve a conectar.');return;}
  if(!host)return;
  joinWorld(state,id,t);
  if(peerId)joinWorld(state,peerId,t);
  tickWorld(state,Math.max(0,Math.min(.15,(t-previous)/1000)),t);previous=t;save(t,false);publish(t);
 }
 function disconnected(){end(host?'El invitado se desconectó.':'Se perdió la conexión con el anfitrión.');}
 function close(){
  if(closed)return;
  save();closed=true;
  if(frame!==null)scheduler.clear(frame);
  if(beat!==null)scheduler.clear(beat);
  channel.removeEventListener('message',receive);
  channel.removeEventListener('close',disconnected);
  if(peerId)leaveWorld(state,peerId,clock());
 }
 function end(message){close();onEnd(message);}
 channel.addEventListener('message',receive);
 channel.addEventListener('close',disconnected);
 frame=scheduler.every(run,FRAME);
 if(host){joinWorld(state,id,clock());publish(clock());}
 else{
  send({type:'hello',id});
  beat=scheduler.every(()=>send({type:'heartbeat'},{ephemeral:true}),1000);
 }
 return {
  now:()=>clock()+clockOffset,
  save,
  input(input){
   if(closed||!validInput(input))return false;
   if(host){
    if(!peerId)return false;
    const t=clock(),accepted=actWorld(state,id,input,t);
    if(accepted&&input.kind==='jump'){save(t);publish(t);}
    return accepted;
   }
   return ready&&send({type:'input',seq:++seq,input},{ephemeral:input.kind==='steer'});
  },
  close(){send({type:'bye'},{ephemeral:true});close();},
 };
}
