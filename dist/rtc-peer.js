const PREFIX='OC2.';
export const CHANNEL='orbita-cero-play-v2';
const ROOM_ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isPilotId=value=>typeof value==='string'&&ROOM_ID.test(value);
export function encodeCode(type,room,sdp,match=null){
 return PREFIX+btoa(JSON.stringify(match?{type,room,sdp,match}:{type,room,sdp})).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function decodeCode(value,type,room){
 const code=value.replace(/\s/g,'');
 let result;
 if(code.length>32000||!/^OC2\.[A-Za-z0-9_-]+$/.test(code))throw Error('El código no es de esta versión. Recarga el juego en ambos dispositivos y genera una invitación nueva.');
 try{result=JSON.parse(atob(code.slice(PREFIX.length).replace(/-/g,'+').replace(/_/g,'/')));}
 catch{throw Error('El código no se pudo leer. Copia el texto completo.');}
 if(result?.type!==type)throw Error(type==='offer'?'Pega el código de invitación del anfitrión.':'Pega el código de respuesta del invitado.');
 if(!isPilotId(result.room)||typeof result.sdp!=='string'||!result.sdp.startsWith('v=0')||
    !/(^|\n)m=application .*webrtc-datachannel\r?\n/i.test(result.sdp)||
    /(^|\n)m=(?!application )/i.test(result.sdp)||
    !/(^|\n)a=candidate:[^\r\n]+ typ host(?: |\r?\n)/.test(result.sdp))throw Error('El código no contiene una conexión local válida.');
 if(result.match!==undefined&&!isPilotId(result.match))throw Error('El identificador de partida no es válido.');
 if(room&&room!==result.room)throw Error('Esa respuesta pertenece a otra invitación.');
 return result;
}
export function waitForGathering(peer,signal,ms=12000){
 return new Promise((resolve,reject)=>{
  function cleanup(){
   clearTimeout(timer);
   peer.removeEventListener('icegatheringstatechange',check);
   signal.removeEventListener('abort',cancel);
  }
  function cancel(){cleanup();reject(new DOMException('Operación cancelada','AbortError'));}
  function check(){if(peer.iceGatheringState==='complete'){cleanup();resolve();}}
  const timer=setTimeout(()=>{cleanup();reject(Error('No se pudo preparar la conexión local. Inténtalo de nuevo.'));},ms);
  peer.addEventListener('icegatheringstatechange',check);
  signal.addEventListener('abort',cancel,{once:true});
  if(signal.aborted)cancel();else check();
 });
}
export async function localCode(peer,type,room,signal,match=null){
 await peer.setLocalDescription(type==='offer'?await peer.createOffer():await peer.createAnswer());
 await waitForGathering(peer,signal);
 if(signal.aborted)throw new DOMException('Operación cancelada','AbortError');
 const description=peer.localDescription.sdp;
 if(!/(^|\n)a=candidate:/i.test(description))throw Error('El navegador no ofreció ninguna ruta de red. Abre el juego en una pestaña normal y revisa el Wi-Fi.');
 const code=encodeCode(type,room,description,match);
 decodeCode(code,type,room);
 return code;
}
