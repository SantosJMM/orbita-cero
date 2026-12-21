import {openHangarWire} from '/hangar-wire.js?v=3';
import {signalHangar} from '/hangar-client.js?v=2';
import {connectRtcRoom} from '/rtc-room.js?v=6';
import {connectSoloRoom} from '/solo-room.js?v=2';
import {pilotFor} from '/world.js?v=2';
const b=document.querySelector('#run'),status=document.querySelector('#status'),records=document.querySelector('#wireEvidence');
const report=s=>{records.textContent+=s+'\n';};
const expect=(condition,why)=>{if(!condition)throw Error(why);};
async function until(predicate,description,ms=15000){
 const untilAt=Date.now()+ms;
 while(!predicate()){if(Date.now()>=untilAt)throw Error(description);await new Promise(r=>setTimeout(r,60));}
}
b.onclick=async()=>{
 b.disabled=true;records.textContent='';status.textContent='Negociando WebRTC…';
 let left,right,hostPilot,guestPilot,solo;
 try{
  const room=crypto.randomUUID(),hostKey='1'.repeat(64),guestKey='2'.repeat(64),lease=crypto.randomUUID(),next=crypto.randomUUID();
  const hostId=crypto.randomUUID(),guestId=crypto.randomUUID();
  const local=(key)=>(op,id=room,data={})=>signalHangar(op,id,data,key);
  const A=local(hostKey),B=local(guestKey);
  async function lobby(op,key,extras={}){
   const r=await fetch('/api/lobby',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,room,key,...extras})});
   const data=await r.json();if(!r.ok)throw Error(op+': '+data.error);return data;
  }
  await A('create');report('Servidor QA creado.');await B('request',room,{name:'Nodo QA'});
  const request=(await A('inspect')).incoming.id;await A('decide',room,{request,accept:true});report('Nodos autorizados.');
  let phaseA,phaseB,peers=0,flightA,flightB,remote,checkpoint;
  const newPeer=()=>{peers++;report('Nativo '+peers);return new RTCPeerConnection({iceServers:[]});};
  left=openHangarWire(room,{call:A,locks:null,newPeer,onStatus:s=>phaseA=s,onDebug:s=>report('A: '+s)});
  right=openHangarWire(room,{call:B,locks:null,newPeer,onStatus:s=>phaseB=s,onDebug:s=>report('B: '+s)});
  await until(()=>phaseA==='connected'&&phaseB==='connected','No se abrió el control WebRTC real',22000);
  expect(peers===2,'La conexión de control no fue única por nodo');
  expect(!(await lobby('presence',hostKey)).active,'El hangar no debe activar la simulación');
  report('Control abierto, una conexión nativa por piloto, servidor en espera.');
  expect((await lobby('enter',hostKey,{lease,hasCopy:true})).mode==='host','El primer nodo no obtuvo el mando');
  expect((await lobby('enter',guestKey,{lease:crypto.randomUUID(),hasCopy:true})).mode==='join','El segundo nodo intentó tomar el mando');
  report('El invitado con copia entra con HTTP 200 sin competir por el mando.');
  const clearA=left.register('host',channel=>{
   flightA=channel;
   const start=()=>{hostPilot=connectRtcRoom({id:hostId,host:true,channel,onState(){},onEnd(){},
    onSave:()=>true,handoff:{transfer:newLease=>lobby('transfer',hostKey,{lease,nextLease:newLease}).then(x=>x.accepted)}});};
   if(channel.readyState==='open')start();else channel.addEventListener('open',start,{once:true});
  });
  await new Promise(r=>setTimeout(r,250));expect(!flightA,'No se debe abrir vuelo si un piloto sigue en el hangar');
  const clearB=right.register('guest',channel=>{
   flightB=channel;
   const start=()=>{
    guestPilot=connectRtcRoom({id:guestId,host:false,channel,onState:s=>remote=s,onEnd(){},onSave:()=>true,
     handoff:{prepare(record){checkpoint=record.checkpoint;return true;}}});
   };
   if(channel.readyState==='open')start();else channel.addEventListener('open',start,{once:true});
  });
  await until(()=>remote||false,'El segundo canal no transportó el mundo');
  expect(peers===2&&flightA.label===flightB.label,'Entrar a volar abrió otro emparejamiento');
  expect(Boolean(pilotFor(remote,guestId)),'La nave invitada no llegó al mundo');
  report('Ambos entraron: el canal de vuelo usa las mismas conexiones WebRTC.');
  expect(await hostPilot.transfer(next),'El relevo por el canal de vuelo no confirmó');
  expect((await lobby('transfer-status',guestKey,{lease:next})).accepted,'El invitado no recibió el mando');
  clearA();clearB();hostPilot.close();guestPilot.close();
  await until(()=>flightA.readyState==='closed'&&flightB.readyState==='closed','Vuelo no cerró');
  expect(phaseA==='connected'&&phaseB==='connected','Cerrar vuelo cortó el canal del hangar');
  let state;
  solo=connectSoloRoom({id:guestId,checkpoint,onSave:()=>true,onState:s=>state=s});
  expect(Boolean(pilotFor(state,guestId))&&solo.input({kind:'move',x:800,y:540}),'El invitado no pudo seguir solo');
  expect((await lobby('heartbeat',guestKey,{lease:next})).active,'La sala no siguió activa con el invitado');
  report('Relevo confirmado. El invitado sigue volando en el servidor original y el control sigue abierto.');
  status.textContent='Prueba completada';
 }catch(e){status.textContent=e.message;report(e.stack);}
 finally{solo?.close();hostPilot?.close();guestPilot?.close();left?.close();right?.close();b.disabled=false;}
};
