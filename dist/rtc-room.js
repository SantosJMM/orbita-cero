import {newWorld,joinWorld,leaveWorld,actWorld,tickWorld,pilotFor,allPilots,worldSnapshot} from './world.js?v=4-v40';
import {validInput} from './room.js?v=waypoint1-v40';
import {makeCheckpoint,restoreCheckpoint,SAVE_EVERY,arrivalFrom,reconcileArrival,recordProgress} from './match-save.js?v=7-v40';
import {isPilotId} from './rtc-peer.js?v=3';
import {MAP_REVISION} from './lab-geometry.js?v=2-v40';
const updateMessage='Los mapas no coinciden. Recarguen el juego en ambos dispositivos y vuelvan a entrar.';
const FRAME=50, TIMEOUT=21000, MAX_BUFFER=65536;
const timers={every:(fn,ms)=>setInterval(fn,ms),clear:id=>clearInterval(id)};
function snapshotShape(s,id){
 if(s?.mapRevision!==MAP_REVISION||!worldSnapshot(s)||!pilotFor(s,id))return false;
 const pilots=allPilots(s),ids=Object.keys(pilots);
 return ids.length===2&&ids.every(key=>isPilotId(key)&&['a','b'].includes(pilots[key]?.slot)&&
  ['x','y','a','hp','life'].every(k=>Number.isFinite(pilots[key][k])))&&
  Object.values(s.sectors).every(z=>['x','y','a','hp','life'].every(k=>Number.isFinite(z.drone[k])));
}
// One node simulates the world under a temporary lease. The second node
// reports only its saved flight position during hello, then sends input.
export function connectRtcRoom({id,host,channel,onState,onEnd,checkpoint=null,onSave=null,handoff=null,isAuthority=()=>true,clock=Date.now,scheduler=timers}){
 let state=newWorld(),peerId=null,seq=0,seenSeq=0,closed=false,clockOffset=0,ready=false;
 let frame=null,beat=null,previous=clock(),seen=previous,rateAt=previous,rate=0;
 let transfer=null;
 const hostSlot=checkpoint?.hostSlot??'a';
 let saveAt=0,savedEvents=[],savedTransits=-1,remoteAt=0,remoteSaveAt=0,remoteMarker=null,remoteDirty=false;
 function save(t=clock(),force=true){
  if(closed||!onSave)return null;
  if(!host){
   if(!handoff||!ready||!remoteDirty||(!force&&t<remoteSaveAt))return null;
   const next=makeCheckpoint(state,remoteAt);
   if(!next)return null;
   const ok=onSave({...next,hostSlot:pilotFor(state,id).slot,managed:true});
   if(ok){remoteDirty=false;remoteSaveAt=t+SAVE_EVERY;}
   return ok;
  }
  if(!peerId||!isAuthority())return null;
  const events=[state.sectors[1].lastEvent,state.sectors[2].lastEvent];
  const meaningful=state.transits!==savedTransits||events.some((e,i)=>e!==savedEvents[i]);
  if(!force&&!meaningful&&t<saveAt)return null;
  saveAt=t+SAVE_EVERY;savedEvents=events;savedTransits=state.transits;
  if(handoff){recordProgress(pilotFor(state,id));recordProgress(pilotFor(state,peerId));}
  const next=makeCheckpoint(state,t);
  return next?onSave({...next,hostSlot,managed:!!handoff||!!checkpoint?.managed}):null;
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
  if(m.type==='bye'&&m.mapUpdate===true){end(updateMessage);return;}
  if(m.type==='bye'){end(host?'El invitado salió de la partida.':'El anfitrión cerró la partida.');return;}
  if(host){
   if(m.type==='handoff-ready'&&transfer?.lease===m.lease&&!transfer.submitted){
    if(m.ok!==true){transfer.done(false);transfer=null;previous=t;return;}
    transfer.submitted=true;
    const chosen=transfer;
    Promise.resolve().then(()=>handoff.transfer(chosen.lease)).then(ok=>{
     if(!ok)throw Error('Relevo sin confirmar.');
     send({type:'handoff-committed',lease:chosen.lease},{ephemeral:true});
     chosen.done(true);
    }).catch(()=>{
     // The lobby may have committed before the response was lost. Only
     // the successor may recover its receipt; never restart the old host.
     chosen.done(null);
    });
    return;
   }
   if(transfer||!isAuthority())return;
   if(m.type==='hello'&&!peerId&&isPilotId(m.id)&&m.id!==id){
    if(m.mapRevision!==MAP_REVISION){
     send({type:'bye',mapUpdate:true},{ephemeral:true});
     end(updateMessage);return;
    }
    peerId=m.id;seen=t;state=restoreCheckpoint(checkpoint,id,peerId,t)??state;
    joinWorld(state,peerId,t);if(handoff)reconcileArrival(state,peerId,m.arrival,t);save(t);publish(t);return;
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
  }else if(m.type==='handoff-prepare'&&handoff?.prepare&&ready&&isPilotId(m.lease)&&!transfer){
   const proposed=m.checkpoint;
   const next=snapshotShape(proposed?.state,id)?makeCheckpoint(proposed.state,proposed.at):null;
   const ok=next&&handoff.prepare({lease:m.lease,checkpoint:{...next,hostSlot:pilotFor(next.state,id).slot,managed:true}})===true;
   if(ok){remoteDirty=false;transfer={lease:m.lease};}
   send({type:'handoff-ready',lease:m.lease,ok:Boolean(ok)});
  }else if(m.type==='handoff-committed'&&transfer?.lease===m.lease){
   handoff?.confirmed?.(m.lease);
  }else if(m.type==='state'&&Number.isSafeInteger(m.seq)&&m.seq>seenSeq&&Number.isFinite(m.t)){
   if(m.state?.mapRevision!==MAP_REVISION&&worldSnapshot(m.state)){end(updateMessage);return;}
   if(!snapshotShape(m.state,id))return;
   seen=t;seenSeq=m.seq;state=m.state;clockOffset=m.t-t;ready=true;
   remoteAt=m.t;remoteDirty=true;
   const mark=[state.transits,...Object.values(state.sectors).map(s=>s.lastEvent?.t??0)].join(':');
   const changed=mark!==remoteMarker;remoteMarker=mark;save(t,changed);
   onState(state,false);
  }
 }
 function run(){
  if(closed)return;
  const t=clock();
  if(t-seen>TIMEOUT){end('No llegan datos del otro dispositivo. Mantén el juego abierto y vuelve a conectar.');return;}
  if(!host)return;
  if(checkpoint&&!peerId)return;
  if(!transfer&&!isAuthority()){end('La sala quedó sin permiso de simulación. Vuelve a conectar.');return;}
  if(transfer){
   if(!transfer.submitted&&t>=transfer.expires){transfer.done(false);transfer=null;previous=t;}
   return;
  }
  joinWorld(state,id,t);
  if(peerId)joinWorld(state,peerId,t);
  tickWorld(state,Math.max(0,Math.min(.15,(t-previous)/1000)),t);previous=t;save(t,false);publish(t);
 }
 function disconnected(){end(host?'El invitado se desconectó.':'Se perdió la conexión con el anfitrión.');}
 function close(){
  if(closed)return;
  if(!transfer?.submitted)save();closed=true;
  transfer?.done?.(transfer.submitted?null:false);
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
 if(host){
  // Do not paint a fresh sector over a continuing flight before hello
  // supplies the peer identity needed to restore both saved seats.
  if(!checkpoint){joinWorld(state,id,clock());publish(clock());}
 }
 else{
  send({type:'hello',id,mapRevision:MAP_REVISION,arrival:handoff?arrivalFrom(checkpoint):undefined});
  beat=scheduler.every(()=>send({type:'heartbeat'},{ephemeral:true}),1000);
 }
 return {
  now:()=>clock()+clockOffset,
  save,
  transfer(lease){
   if(closed||!host||!isAuthority()||!handoff?.transfer||!peerId||transfer||!isPilotId(lease))return Promise.resolve(false);
   const checkpoint=makeCheckpoint(state,clock());
   if(!checkpoint)return Promise.resolve(false);
   return new Promise(done=>{
    transfer={lease,done,expires:clock()+9000,submitted:false};
    if(!send({type:'handoff-prepare',lease,checkpoint},{ephemeral:true})&&!closed){transfer=null;done(false);}
   });
  },
  input(input){
   if(closed||transfer||(host&&!isAuthority())||!validInput(input))return false;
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
