import {knownHost,lobbyKey} from './lobby-client.js?v=96';
export const hangarKey=id=>lobbyKey(knownHost(id)?'host':'guest',id);
export async function signalHangar(op,room,data={},key=null){
 const response=await fetch('/api/hangar',{method:'POST',keepalive:op==='leave-flight',credentials:'same-origin',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify({op,room,key:key??hangarKey(room),...data})});
 let body;
 try{body=await response.json();}catch{throw Error('El hangar no responde. Inténtalo de nuevo.');}
 if(!response.ok){
  const e=Error({
   'unknown-room':'No se encontró el servidor.', 'room-deleted':'El servidor fue eliminado.',
   'room-paused':'Este servidor no admite más pilotos por ahora.', full:'El servidor está lleno.',
   pending:'Ya enviaste una solicitud hace poco. Espera un momento.',
   forbidden:'No tienes permiso para hacer eso.',
   'request-ended':'Esta solicitud ya se respondió o caducó.',
   auth:'Inicia sesión en el sitio para ver este servidor.',
  }[body.error]??'El hangar no responde. Inténtalo de nuevo.');
  e.code=body.error;throw e;
 }
 return body;
}
