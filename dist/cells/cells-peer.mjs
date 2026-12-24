import {decodeCode,localCode,isPilotId} from '../rtc-peer.js?v=92';

const LIMIT=10000;
function decode(value,type,attempt,prefix){
 const s=String(value).trim();
 if(!s.startsWith(prefix))throw Error('Pega un código de Celdas, no una invitación de partida.');
 const code=decodeCode(s.slice(prefix.length),type,attempt);
 if(!isPilotId(code.match))throw Error('El código no pertenece a una prueba de Celdas.');
 return code;
}
export function cellPeer({onOpen,onMessage,onClose,playable=false,newPeer=()=>new RTCPeerConnection({iceServers:[]})}){
 const LABEL=playable?'oc-cells-flight-v1':'oc-cells-lab-v1',PREFIX=playable?'OC-FLIGHT.':'OC-LAB.';
 let current=null;
 function close({notify=true}={}){
  const old=current;current=null;
  if(!old)return;
  old.abort.abort();old.channel?.close();old.peer.close();
  if(notify)onClose();
 }
 function create(session,attempt,offer){
  close();const peer=newPeer(),state={session,attempt,peer,abort:new AbortController(),channel:null};
  current=state;
  function wire(channel){
   if(current!==state||channel.label!==LABEL||state.channel){channel.close();return;}
   state.channel=channel;
   const opened=()=>{
    if(current!==state)return;
    onOpen((message,quiet)=>{
     if(current!==state||channel.readyState!=='open'||channel.bufferedAmount>65536||(quiet&&channel.bufferedAmount>8192))return false;
     const data=JSON.stringify(message);
     if(data.length>LIMIT)return false;
     try{channel.send(data);return true;}catch{return false;}
    });
   };
   channel.addEventListener('open',opened,{once:true});
   channel.addEventListener('close',()=>{if(current===state)close();},{once:true});
   channel.addEventListener('message',e=>{
    if(current!==state||typeof e.data!=='string'||e.data.length>LIMIT)return;
    let msg;try{msg=JSON.parse(e.data);}catch{return;}
    onMessage(msg);
   });
   if(channel.readyState==='open')opened();
  }
  if(offer)wire(peer.createDataChannel(LABEL,{ordered:true}));
  else peer.addEventListener('datachannel',e=>wire(e.channel));
  peer.addEventListener('connectionstatechange',()=>{
   if(current===state&&['closed','failed'].includes(peer.connectionState))close();
  });
  return state;
 }
 return {
  inspectOffer(value){return decode(value,'offer',undefined,PREFIX);},
  async offer(session){
   const a=create(session,crypto.randomUUID(),true);
   return PREFIX+await localCode(a.peer,'offer',a.attempt,a.abort.signal,session);
  },
  async answer(value){
   const code=decode(value,'offer',undefined,PREFIX),a=create(code.match,code.room,false);
   await a.peer.setRemoteDescription({type:'offer',sdp:code.sdp});
   return PREFIX+await localCode(a.peer,'answer',a.attempt,a.abort.signal,a.session);
  },
  async accept(value){
   const a=current;if(!a)throw Error('Genera una oferta nueva en la celda A.');
   const code=decode(value,'answer',a.attempt,PREFIX);
   if(code.match!==a.session)throw Error('La respuesta es de otra prueba.');
   await a.peer.setRemoteDescription({type:'answer',sdp:code.sdp});
  },
  close,
 };
}
