import {knownHost,lobbyKey} from './lobby-client.js?v=92';
export const hangarKey=id=>lobbyKey(knownHost(id)?'host':'guest',id);
export async function signalHangar(op,room,data={},key=null){
 const response=await fetch('/api/hangar',{method:'POST',keepalive:op==='leave-flight',credentials:'same-origin',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify({op,room,key:key??hangarKey(room),...data})});
 let body;
 try{body=await response.json();}catch{throw Error('No respondió el servicio del hangar.');}
 if(!response.ok){
  const e=Error({
   'unknown-room':'No se encontró el servidor.', 'room-deleted':'El servidor fue eliminado.',
   'room-paused':'Las nuevas entradas están pausadas.', full:'El servidor ya tiene sus dos plazas.',
   pending:'Hay una solicitud pendiente o el rechazo aún no ha vencido.',
   forbidden:'Este navegador no tiene permiso para esa acción.',
   'request-ended':'La solicitud ya se resolvió o venció.',
   auth:'Inicia sesión en el sitio para ver este servidor.',
  }[body.error]??'No respondió el servicio del hangar.');
  e.code=body.error;throw e;
 }
 return body;
}
