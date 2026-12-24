import {isPilotId} from './rtc-peer.js?v=92';
const PREFIX='orbita-cero:lobby:v1:';
const asKey=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
export function lobbyKey(role,id){
 if(!['host','guest'].includes(role)||!isPilotId(id))throw Error('Sala no válida.');
 const k=PREFIX+role+':'+id;
 let value=localStorage.getItem(k);
 if(!/^[a-f0-9]{64}$/.test(value??'')){value=asKey();localStorage.setItem(k,value);}
 return value;
}
export function adoptHostKey(id){
 const key=lobbyKey('guest',id);
 localStorage.setItem(PREFIX+'host:'+id,key);
 rememberHost(id);
 return key;
}
export function retireHost(id){
 try{
  const previous=lobbyKey('host',id);
  localStorage.setItem(PREFIX+'guest:'+id,previous);
  localStorage.removeItem(PREFIX+'owned:'+id);
  localStorage.setItem(PREFIX+'retired:'+id,'yes');
  rememberGuest(id);
 }catch{}
}
export function rememberHost(id){
 try{localStorage.setItem(PREFIX+'owned:'+id,'yes');localStorage.removeItem(PREFIX+'retired:'+id);}catch{}
}
export function retiredHost(id){
 try{return localStorage.getItem(PREFIX+'retired:'+id)==='yes';}catch{return false;}
}
export function knownHost(id){
 try{return localStorage.getItem(PREFIX+'owned:'+id)==='yes';}catch{return false;}
}
export function rememberGuest(id){
 try{localStorage.setItem(PREFIX+'joined:'+id,'yes');}catch{}
}
export function knownGuest(id){
 try{return localStorage.getItem(PREFIX+'joined:'+id)==='yes';}catch{return false;}
}
export async function lobbyCall(op,room,data={},signal,{keepalive=false}={}){
 const response=await fetch('/api/lobby',{
  method:'POST',credentials:'same-origin',cache:'no-store',signal,keepalive,
  headers:{'content-type':'application/json'},body:JSON.stringify({op,room,...data}),
 });
 let payload;
 try{payload=await response.json();}catch{throw Error('El servicio de conexión no respondió.');}
 if(!response.ok){
  const error=Error({
   offline:'El anfitrión no tiene esta sala abierta.',
   auth:'Abre el juego e inicia sesión en una pestaña normal.',
   'room-deleted':'Este servidor fue eliminado. El enlace anterior ya no funciona.',
   'room-paused':'Las nuevas entradas a este servidor están pausadas.',
   busy:'Ya hay otro invitado en esta sala.',
   'owner-or-busy':'La sala ya está abierta en otra pestaña o este navegador ya no tiene el mando.',
   lease:'Se cerró la sala. Vuelve a abrirla como anfitrión.',
   transfer:'No se confirmó el relevo. No se iniciará una segunda copia de la partida.',
   attempt:'La solicitud cambió o venció. Vuelve a intentarlo.',
  }[payload.error]??'El servicio de conexión no respondió.');
  error.code=payload.error;throw error;
 }
 return payload;
}
