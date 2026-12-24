import {HANGAR_CHANNEL,wireFlightMux,isMuxFlight} from './flight-mux.js?v=96';
import {decodeCode,localCode,isPilotId} from './rtc-peer.js?v=96';
import {signalHangar} from './hangar-client.js?v=96';

export function openHangarWire(room,{onStatus,onDebug=()=>{},call=signalHangar,locks=navigator.locks,
 newPeer=()=>new RTCPeerConnection({iceServers:[]}),clock=Date.now}={}){
 let closed=false,timer=null,attempt=null,desired=null,release=null;
 const publish=state=>{if(!closed)onStatus(state);};
 const send=(op,data)=>call(op,room,data);
 function closeAttempt(a=attempt){
  if(!a||attempt!==a)return;
  attempt=null;a.abort.abort();a.mux?.close();a.peer.close();
 }
 function schedule(ms=1600){clearTimeout(timer);if(!closed)timer=setTimeout(()=>void poll(),ms);}
 function active(a){return !closed&&attempt===a&&!a.abort.signal.aborted;}
 function retry(a){
  if(!active(a))return;
  closeAttempt(a);publish('waiting');schedule(700);
 }
 function watchChannel(a,channel){
  if(!active(a)||channel.label!==HANGAR_CHANNEL||a.control){channel.close();return;}
  a.control=channel;
  a.mux=wireFlightMux(a.peer,channel,{onLost:()=>retry(a)});
  function opened(){
   if(!active(a))return;
   a.open=true;clearTimeout(timer);publish('connected');
   if(desired)desired.clear=a.mux.set(desired.role,desired.receive,desired.id);
   if(a.role==='offer')void send('wire-receipt',{attempt:a.id}).catch(()=>{});
  }
  channel.addEventListener('open',opened,{once:true});
  if(channel.readyState==='open')opened();
 }
 function begin(id,role){
  closeAttempt();
  const a={id,role,peer:newPeer(),abort:new AbortController(),start:clock()};
  attempt=a;onDebug('intent '+role);
  a.peer.addEventListener('iceconnectionstatechange',()=>onDebug('ICE '+a.peer.iceConnectionState));
  a.peer.addEventListener('icegatheringstatechange',()=>onDebug('gather '+a.peer.iceGatheringState));
  a.peer.addEventListener('icecandidate',({candidate})=>onDebug(candidate?'candidate '+(candidate.type??'unknown'):'end candidates'));
  a.peer.addEventListener('connectionstatechange',()=>{
   if(['failed','closed'].includes(a.peer.connectionState))retry(a);
  });
  a.peer.addEventListener('datachannel',e=>{
   if(e.channel.label===HANGAR_CHANNEL)watchChannel(a,e.channel);
   else if(!isMuxFlight(e.channel.label)||!a.mux)e.channel.close();
  });
  if(role==='offer')watchChannel(a,a.peer.createDataChannel(HANGAR_CHANNEL,{ordered:true}));
  return a;
 }
 async function poll(){
  if(closed||attempt?.open)return;
  try{
   const r=await send('wire-read');
   if(closed||attempt?.open)return;
   if(r.role==='offer'){
    if(!attempt||attempt.role!=='offer'||clock()-attempt.start>=28000){
     const a=begin(crypto.randomUUID(),'offer');
     const offer=await localCode(a.peer,'offer',a.id,a.abort.signal,room);
     if(!active(a))return;
     await send('wire-offer',{attempt:a.id,code:offer});onDebug('offer stored');
    }else if(r.attempt===attempt.id&&r.answer&&!attempt.answer){
     const a=attempt,code=decodeCode(r.answer,'answer',a.id);
     if(code.match!==room)throw Error('La respuesta no corresponde al servidor.');
     a.answer=true;await a.peer.setRemoteDescription({type:'answer',sdp:code.sdp});onDebug('answer applied');
    }
   }else if(r.role==='answer'&&r.offer&&isPilotId(r.attempt)&&r.attempt!==attempt?.id){
    const code=decodeCode(r.offer,'offer',r.attempt);
    if(code.match!==room)throw Error('La oferta no corresponde al servidor.');
    const a=begin(r.attempt,'answer');
    await a.peer.setRemoteDescription({type:'offer',sdp:code.sdp});
    if(!active(a))return;
    const answer=await localCode(a.peer,'answer',a.id,a.abort.signal,room);
    if(!active(a))return;
    await send('wire-answer',{attempt:a.id,code:answer});onDebug('answer stored');
   }
   if(!attempt?.open)publish('waiting');
  }catch(e){
   if(closed||attempt?.open)return;
   onDebug((e.code??e.name)+': '+e.message);
   if(e.code==='room-deleted'){close();onStatus('removed');return;}
   if(e.code==='wire-member'){closeAttempt();publish('awaiting');}
   else{
    // Do not keep re-answering one stale offer. A proposer will rotate it.
    if(attempt?.role==='offer')closeAttempt();
    publish(/ninguna ruta|conexión local válida/i.test(e.message)?'no-route':'waiting');
   }
  }
  if(!attempt?.open)schedule();
 }
 function beginPolling(){publish('waiting');schedule(0);}
 function acquire(){
  if(closed)return;
  if(!locks){beginPolling();return;}
  void locks.request('orbita-cero:control:'+room,{ifAvailable:true},lock=>{
   if(closed)return;
   if(!lock){publish('other-tab');timer=setTimeout(acquire,2600);return;}
   return new Promise(done=>{release=done;beginPolling();});
  }).catch(()=>{publish('unavailable');});
 }
 function close(){
  if(closed)return;
  closed=true;clearTimeout(timer);
  closeAttempt();release?.();release=null;desired=null;
 }
 acquire();
 return {
  close,
  register(role,receive){
   if(closed)return ()=>{};
   desired?.clear?.();
   const view={role,receive,id:crypto.randomUUID(),clear:null};
   desired=view;
   if(attempt?.open)view.clear=attempt.mux.set(role,receive,view.id);
   return ()=>{
    if(desired!==view)return;
    view.clear?.();desired=null;
   };
  },
 };
}
