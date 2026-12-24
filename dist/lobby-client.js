import {isPilotId} from './rtc-peer.js?v=96';
const PREFIX='orbita-cero:lobby:v1:';
const asKey=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
export function lobbyKey(role,id){
 if(!['host','guest'].includes(role)||!isPilotId(id))throw Error('Este enlace no es válido.');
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
 try{payload=await response.json();}catch{throw Error('El servidor no responde. Inténtalo de nuevo.');}
 if(!response.ok){
  const error=Error({
   offline:'El otro piloto todavía no abrió esta partida.',
   auth:'Inicia sesión en el sitio y abre el juego en una pestaña normal.',
   'room-deleted':'Este servidor fue eliminado. El enlace anterior ya no funciona.',
   'room-paused':'Este servidor no admite más pilotos por ahora.',
   busy:'Ya hay otro piloto en esta partida.',
   'owner-or-busy':'Esta partida está abierta en otra pestaña o la continuó el otro piloto.',
   lease:'La partida se cerró. Vuelve a abrirla.',
   transfer:'No se pudo continuar la partida desde aquí. Inténtalo de nuevo.',
   attempt:'La solicitud caducó. Vuelve a intentarlo.',
  }[payload.error]??'El servidor no responde. Inténtalo de nuevo.');
  error.code=payload.error;throw error;
 }
 return payload;
}
