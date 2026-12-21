import {readPilot,savePilot,normalizedName,parseFlight,flightURL,roomFlightURL,roomHangarURL,previewURL,safeInvitation,homeURL} from './pilot.js?v=5-v45';
import {matchLink,recentMatches} from './match-links.js?v=4';
import {matchStore,seedCheckpoint} from './match-save.js?v=7-v40';
import {rememberRemoved,isRemoved} from './removed-rooms.js?v=1';
import {lobbyKey,rememberHost} from './lobby-client.js?v=6';
import {signalHangar} from './hangar-client.js?v=2';

import {settleOpacity} from './scene-motion.js?v=1';
import {openHangarWire} from './hangar-wire.js?v=3';
import {flightResumeDecision} from './flight-resume.js?v=1';
import {flightRecovery,recoveryURL} from './cells/recovery.mjs?v=1-v55';
const here=location.href,intent=parseFlight(here),by=id=>document.getElementById(id);
const headline=by('headline'),intro=by('deckIntro'),profile=by('profilePanel'),hangar=by('hangar');
const nameInput=by('pilotName'),nameError=by('nameError'),invite=by('inviteURL'),inviteError=by('inviteError');
const arrivalRoom=!intent.invalid&&intent.id&&!intent.offer&&!intent.answer?intent.id:null;
const invited=!intent.invalid&&Boolean(arrivalRoom||intent.offer||intent.answer);
const target=!arrivalRoom&&intent.requested&&!intent.invalid?flightURL(here):null;
let storage,pilot,editing=false,pulsing=false,refreshTimer,creating=null,arrivalStatus=null,admissionBusy=false;
let rooms=[],crewStamp=null,rosterStamp='',wire=null,wireRoom=null,flight=null,desiredFlight=null;
let resumePending=Boolean(arrivalRoom&&intent.autoJoin),resumeTimeout=null;
const directory=new Map();
const statusByRoom=new Map(),messages=new Map(),rosters=new Map();
try{storage=localStorage;pilot=readPilot(storage);}catch{}
const saves=matchStore(storage),recent=recentMatches(storage);
if(resumePending&&!pilot){resumePending=false;setFlightURL(false);}
if(pilot&&target)location.replace(target);
else{
 if(invited&&!pilot){
  headline.textContent='Invitación de vuelo';
  intro.textContent='Crea un piloto para ver el servidor antes de decidir si quieres pedir entrada.';
  by('savePilotButton').textContent='Crear piloto y continuar';
  by('abortInvite').hidden=false;
 }else if(intent.invalid)intro.textContent='El enlace no es válido o está incompleto. Puedes abrir tu hangar y pegar otro.';
 if(pilot&&arrivalRoom&&!isRemoved(storage,arrivalRoom))recent.remember(arrivalRoom);
 render();
}
function render(){
 hangar.hidden=!pilot||editing;profile.hidden=Boolean(pilot)&&!editing;
 if(!pilot||editing)return;
 headline.textContent='Tu hangar privado';by('abortInvite').hidden=true;
 by('activePilot').textContent=pilot.name;
 by('activeId').textContent='ID · '+pilot.id.slice(0,8).toUpperCase();
 intro.textContent='Mira quién está en línea y elige cuándo entrar a volar.';
 const lastCells=flightRecovery(storage).list()[0],resumeCells=by('returnToCells');
 resumeCells.hidden=!lastCells;
 if(lastCells)resumeCells.href=recoveryURL(resumeCells.href,lastCells.seat.id,lastCells.seat.role);
 by('arrival').hidden=!arrivalRoom;
 if(arrivalRoom){
  by('arrivalTitle').textContent='Servidor '+arrivalRoom.slice(0,8).toUpperCase();
  paintArrival(arrivalStatus??(isRemoved(storage,arrivalRoom)?{state:'deleted'}:null));
 }
 recentServers();
 schedule(0);
}
function recentServers(){
 const saved=saves.list().filter(x=>x.managed),linked=recent.list(),sorted=new Map();
 for(const entry of [...linked,...saved].sort((a,b)=>b.at-a.at))if(!sorted.has(entry.id)&&!isRemoved(storage,entry.id))sorted.set(entry.id,entry);
 rooms=[...sorted.values()].slice(0,8);
 if(arrivalRoom&&!rooms.some(x=>x.id===arrivalRoom)&&!isRemoved(storage,arrivalRoom))rooms.push({id:arrivalRoom,at:Date.now()});
 const display=rooms.filter(x=>x.id!==arrivalRoom);
 by('recentSection').hidden=!display.length;
 const savedIds=new Set(saved.map(r=>r.id));statusByRoom.clear();
 by('recentServers').replaceChildren(...display.map(room=>{
  const li=document.createElement('li'),a=document.createElement('a'),note=document.createElement('small');
  a.href=matchLink(homeURL(here),room.id);a.textContent='Servidor '+room.id.slice(0,8).toUpperCase();
  note.textContent=savedIds.has(room.id)?'Con copia local · Consultando…':'Consultando…';
  statusByRoom.set(room.id,note);a.append(note);li.append(a);return li;
 }));
}
const words=s=>[
 s.active?'Servidor activo':'Servidor en espera',
 s.peerOnline?'Otro piloto en línea':'Otro piloto no disponible',
];
function nodeText(n){return n===1?'1 nodo conectado':n+' nodos conectados';}
function addText(tag,value,className=''){
 const el=document.createElement(tag);el.textContent=value;if(className)el.className=className;return el;
}
function renderRosters(){
 const selection=arrivalRoom?[arrivalRoom]:rooms.map(r=>r.id);
 const list=selection.filter(id=>rosters.has(id)).map(id=>[id,rosters.get(id)]);
 const next=JSON.stringify(list);
 if(next===rosterStamp)return;
 rosterStamp=next;
 by('rosterEmpty').hidden=!!list.length;
 by('rosterPrivacy').hidden=!list.length;
 by('rosterRooms').replaceChildren(...list.map(([id,status])=>{
  const block=document.createElement('div');block.className='roster-room';
  const line=document.createElement('div');line.className='roster-head';
  const link=addText('a','Servidor '+id.slice(0,8).toUpperCase());
  link.href=matchLink(homeURL(here),id);
  line.append(link,addText('span',status.unknown?'Presencia sin confirmar':nodeText(status.nodes.length),'roster-count'));
  block.append(line);
  const ul=document.createElement('ul');ul.className='node-list';
  if(!status.unknown&&!status.nodes.length)ul.append(addText('li','Ningún nodo anunció presencia.','roster-note'));
  for(const n of status.nodes??[]){
   const row=document.createElement('li'),name=addText('strong',n.self?pilot.name:n.name),mode=addText('span',n.area==='flight'?'En vuelo':'En hangar','node-mode');
   mode.dataset.area=n.area;
   if(n.self)name.append(addText('small',' · Tú'));
   row.append(name,mode);
   if(n.coordinator)row.append(addText('small','Anfitrión temporal','node-host'));
   ul.append(row);
  }
  block.append(ul);return block;
 }));
}
function paintArrival(s){
 arrivalStatus=s;if(!arrivalRoom)return;
 const request=by('requestAdmission'),play=by('enterFlight'),copy=by('copyServerLink');
 const text=by('arrivalText');
 request.hidden=true;play.hidden=true;copy.hidden=true;
 by('arrivalGame').textContent=s?.state==='known'?words(s)[0]:s?'Servidor no disponible':'Comprobando servidor…';
 by('arrivalPeer').textContent=s?.state==='known'?words(s)[1]:'';
 if(!s){text.textContent='Este enlace no envía una solicitud por sí solo.';return;}
 if(s.state==='deleted'){
  text.textContent='Este servidor fue eliminado. El enlace anterior ya no funciona.';return;
 }
 if(s.state==='missing'){text.textContent='No se encontró el servidor para esta cuenta.';return;}
 if(s.state==='unknown'){text.textContent='No se pudo comprobar el servidor. Reintentando…';return;}
 if(s.member){
  copy.hidden=false;
  const hasCopy=saves.read(arrivalRoom)?.managed===true;
  if((s.active||hasCopy)&&(!s.paused||hasCopy)){
   play.href=roomFlightURL(here).href;play.hidden=false;
   play.textContent=s.active?'Entrar a jugar':'Jugar';
  }
  text.textContent=s.paused?'Las nuevas entradas están pausadas.':
   hasCopy?'Estás autorizado. El mundo no arranca hasta que alguien pulse Jugar.':
   'Estás autorizado. Para tu primer vuelo espera a que se abra el servidor; al jugar recibirás una copia.';
  return;
 }
 if(s.requested==='pending'){text.textContent='Solicitud enviada. Puedes esperar aquí o volver al hangar.';return;}
 if(s.requested==='rejected'){text.textContent='No se aceptó la solicitud. Puedes volver a intentarlo más tarde.';return;}
 if(s.full){text.textContent='Ya están ocupadas las dos plazas del servidor.';return;}
 if(s.paused){text.textContent='Las nuevas entradas a este servidor están pausadas.';return;}
 request.hidden=false;text.textContent='Todavía no tienes acceso. Solo se enviará tu nombre de piloto si pulsas Solicitar entrada.';
}
function renderCrew(incoming){
 const fingerprint=JSON.stringify(incoming);
 if(fingerprint===crewStamp)return;
 crewStamp=fingerprint;by('crew').hidden=!incoming.length&&!by('crewStatus').textContent;
 by('crewList').replaceChildren(...incoming.map(({id,value})=>{
  const li=document.createElement('li'),heading=document.createElement('strong'),actions=document.createElement('div');
  heading.textContent=value.name+' · Servidor '+id.slice(0,8).toUpperCase();
  actions.className='inline';
  function control(accept){
   const b=document.createElement('button');b.type='button';b.className=accept?'primary':'quiet';b.textContent=accept?'Aceptar solicitud':'Rechazar';
   b.onclick=async()=>{
    if(admissionBusy)return;
    admissionBusy=true;for(const x of actions.children)x.disabled=true;
    try{
     await signalHangar('decide',id,{request:value.id,accept});
     by('crewStatus').textContent=accept?'Piloto autorizado. Aún no arrancó la partida.':'Solicitud rechazada.';
     messages.delete(id);li.remove();schedule(0);
    }catch(e){by('crewStatus').textContent=e.message;schedule(0);}
    finally{admissionBusy=false;for(const x of actions.children)x.disabled=false;}
   };return b;
  }
  actions.append(control(true),control(false));li.append(heading,actions);return li;
 }));
}
function schedule(ms=6000){
 clearTimeout(refreshTimer);
 refreshTimer=setTimeout(refresh,ms);
}
async function refresh(){
 if(pulsing){schedule(750);return;}
 if(!pilot||editing||document.hidden)return;
 if(!rooms.length)return;
 pulsing=true;
 try{
  await Promise.all(rooms.map(async ({id})=>{
   let result;
   try{
    const alreadyKnown=rosters.has(id);
    result=await signalHangar('inspect',id,{area:'hangar',...(alreadyKnown?{name:pilot.name}:{})});
    if(result.member&&!alreadyKnown)result=await signalHangar('inspect',id,{area:'hangar',name:pilot.name});
   }catch{result={state:'unknown'};}
   directory.set(id,result);
   if(result.member&&Array.isArray(result.nodes))rosters.set(id,{nodes:result.nodes});
   else if(result.state==='unknown'&&rosters.has(id))rosters.set(id,{nodes:[],unknown:true});
   else rosters.delete(id);
   if(result.state==='deleted')rememberRemoved(storage,[id]);
   const badge=statusByRoom.get(id);
   if(badge){
    badge.textContent=result.state==='known'?[...words(result),...(Number.isInteger(result.nodeCount)?[nodeText(result.nodeCount)]:[])].join(' · '):result.state==='unknown'?'No se pudo consultar':'Servidor no disponible';
    if(result.state==='deleted')badge.closest('li').hidden=true;
   }
   if(id===arrivalRoom){paintArrival(result);continueSavedFlight(result);}
   if(result.incoming)messages.set(id,result.incoming);else messages.delete(id);
  }));
  syncWire();
  renderRosters();
  renderCrew([...messages].map(([id,value])=>({id,value})));
 }finally{pulsing=false;if(!document.hidden&&!editing)schedule(resumePending?1000:6000);}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pilot&&!editing)schedule(0);else clearTimeout(refreshTimer);});
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
by('pilotForm').addEventListener('submit',e=>{
 e.preventDefault();nameError.textContent='';
 if(!normalizedName(nameInput.value)){
  nameError.textContent='Escribe de 2 a 24 caracteres, incluyendo una letra o un número.';nameInput.focus();return;
 }
 const record=savePilot(storage,nameInput.value);
 if(!record){
  nameError.textContent='Este navegador no permitió guardar el piloto. Habilita el almacenamiento del sitio e inténtalo de nuevo.';return;
 }
 pilot=record;
 if(target){location.replace(target);return;}
 if(arrivalRoom&&!isRemoved(storage,arrivalRoom))recent.remember(arrivalRoom);
 editing=false;render();(arrivalRoom?by('arrivalTitle'):by('renamePilot')).focus();
});
by('renamePilot').onclick=()=>{
 editing=true;clearTimeout(refreshTimer);by('profileTitle').textContent='Editar nombre del piloto';by('savePilotButton').textContent='Guardar nombre';
 by('cancelProfile').hidden=false;nameInput.value=pilot.name;render();nameInput.select();
};
by('cancelProfile').onclick=()=>{editing=false;nameError.textContent='';render();by('renamePilot').focus();};
function joinOpen(open){
 by('joinForm').hidden=!open;by('openJoin').setAttribute('aria-expanded',String(open));
 if(open)invite.focus();else{inviteError.textContent='';by('openJoin').focus();}
}
by('openJoin').onclick=()=>joinOpen(by('joinForm').hidden);
by('cancelJoin').onclick=()=>joinOpen(false);
by('joinForm').addEventListener('submit',e=>{
 e.preventDefault();const u=safeInvitation(invite.value,here);
 if(!u){inviteError.textContent='Usa un enlace de invitación o un enlace permanente de este juego.';invite.focus();return;}
 location.assign(previewURL(u.href));
});
by('requestAdmission').onclick=async e=>{
 const b=e.currentTarget;if(!arrivalRoom||!pilot||b.disabled)return;
 b.disabled=true;
 try{
  await signalHangar('request',arrivalRoom,{name:pilot.name});
  // Re-read authoritative status: the owner may already have approved it.
  paintArrival(await signalHangar('inspect',arrivalRoom,{area:'hangar'}));
 }catch(e){by('arrivalText').textContent=e.message;}
 finally{b.disabled=false;}
};
const wireLabels={
 connected:'Canal directo del hangar conectado.',
 waiting:'Buscando una conexión directa con el otro piloto…',
 awaiting:'El canal se abre cuando ambos navegadores estén autorizados.',
 'other-tab':'El canal de este navegador está en otra pestaña del hangar.',
 'no-route':'No hay ruta directa. Comprueben que estén en la misma red.',
 unavailable:'Este navegador no pudo abrir el canal directo.',
 removed:'El servidor se retiró.',
};
function wireStatus(state){
 const element=by('wireStatus');
 const text=wireLabels[state]??'';
 element.hidden=!text||!arrivalRoom;
 if(element.textContent!==text)element.textContent=text;
 flight?.notify?.(state);
}
function syncWire(){
 const selected=flight?.room??arrivalRoom??rooms.find(({id})=>directory.get(id)?.member&&directory.get(id)?.full)?.id??null;
 const info=directory.get(selected);
 if(info?.state==='unknown'&&wireRoom===selected)return;
 if(!selected||!info?.member||!info.full){
  if(wire){wire.close();wire=null;wireRoom=null;}
  wireStatus(selected&&info?.member?'awaiting':'');return;
 }
 if(wireRoom===selected&&wire)return;
 wire?.close();wireRoom=selected;
 if(typeof RTCPeerConnection!=='function'){wire=null;wireStatus('unavailable');return;}
 wire=openHangarWire(selected,{onStatus:wireStatus});
 if(desiredFlight)desiredFlight.unbind=wire.register(desiredFlight.role,desiredFlight.open);
}
const frameHost=by('flightFrameHost'),curtain=by('flightCurtain'),transferStatus=by('flightTransferStatus'),transferCancel=by('flightTransferCancel');
const homeLayers=[...document.querySelectorAll('body > header, body > main, body > footer')];
function showTransfer(stage,message,{cancel=false}={}){
 if(message)transferStatus.textContent=message;
 curtain.inert=stage==='flight'||stage==='hangar';
 transferCancel.disabled=!cancel;
 transferCancel.classList.toggle('transfer-inactive',!cancel);
 frameHost.dataset.phase=stage;
}
function setFlightURL(playing){
 if(!arrivalRoom)return;
 const url=roomHangarURL(location.href,playing);
 if(url.href!==location.href)history.replaceState(history.state,'',url);
}
function endResume(message){
 if(!resumePending)return;
 resumePending=false;clearTimeout(resumeTimeout);
 setFlightURL(false);
 showTransfer('hangar','');frameHost.hidden=true;
 for(const el of homeLayers)el.inert=false;
 document.body.classList.remove('frame-flight');
 by('flightNotice').textContent=message;
 if(!by('enterFlight').hidden)by('enterFlight').focus({preventScroll:true});
 else by('arrivalTitle').focus({preventScroll:true});
}
function continueSavedFlight(s){
 if(!resumePending)return;
 const decision=flightResumeDecision(s,saves.read(arrivalRoom)?.managed===true);
 if(decision==='flight'){
  resumePending=false;clearTimeout(resumeTimeout);
  openFlight({resuming:true});
 }else if(decision==='hangar')endResume('No se pudo retomar el vuelo. Revisa el estado del servidor.');
}
function beginDock(view){
 if(flight!==view||view.docking)return;
 clearTimeout(view.slow);clearTimeout(view.timeout);
 setFlightURL(false);
 view.docking=true;
 view.frame.inert=true;
 showTransfer('docking','Guardando el vuelo…');
 // Begin the fade while the iframe finishes any multiplayer handoff.
 view.covered=settleOpacity(curtain);
}
async function leaveFlight(view,message){
 if(flight!==view||view.closing)return;
 view.closing=true;
 if(!view.docking)beginDock(view);
 await view.covered;
 if(flight!==view)return;
 desiredFlight?.unbind?.();desiredFlight=null;
 delete window.orbitaRoomBridge;view.frame.remove();
 by('flightNotice').textContent=message??'';
 showTransfer('hangar','');
 await settleOpacity(curtain);
 if(flight!==view)return;
 flight=null;frameHost.hidden=true;
 for(const el of homeLayers)el.inert=false;
 document.body.classList.remove('frame-flight');
 const button=by('enterFlight');
 if(!button.hidden)button.focus({preventScroll:true});
 else by('arrivalTitle').focus({preventScroll:true});
 schedule(0);
}
function openFlight({resuming=false}={}){
 if(flight||!arrivalRoom||!arrivalStatus?.member||by('enterFlight').hidden)return;
 const frame=document.createElement('iframe');frame.title='Órbita Cero, vista de vuelo';frame.inert=true;
 const view={room:arrivalRoom,frame,notify:null,shown:false,docking:false,closing:false};
 by('flightNotice').textContent='';
 flight=view;
 window.orbitaRoomBridge=Object.freeze({
  room:view.room,resuming,
  register(role,open){
   if(flight!==view||view.closing)return ()=>{};
   desiredFlight?.unbind?.();
   const next={role,open,unbind:wire?.register(role,open)??null};desiredFlight=next;
   return ()=>{if(desiredFlight===next){next.unbind?.();desiredFlight=null;}};
  },
  watch(callback){if(flight===view&&typeof callback==='function')view.notify=callback;},
  note(message){
   if(flight===view&&!view.shown&&!view.docking&&transferStatus.textContent!==message)transferStatus.textContent=message;
  },
  async ready({blocked=false}={}){
   if(flight!==view||view.shown||view.docking||view.closing)return;
   if(blocked&&resuming){void leaveFlight(view,'No se pudo retomar el vuelo. Puedes intentarlo de nuevo desde aquí.');return;}
   view.shown=true;frameHost.dataset.shown='true';clearTimeout(view.slow);clearTimeout(view.timeout);
   if(!blocked)setFlightURL(true);
   showTransfer('flight','');
   await settleOpacity(curtain,{deadline:630});
   if(flight===view&&!view.docking){frame.inert=false;frame.focus({preventScroll:true});}
  },
  depart(){beginDock(view);},
  back(message){void leaveFlight(view,message);},
 });
 for(const el of homeLayers)el.inert=true;
 document.body.classList.add('frame-flight');
 frameHost.hidden=false;frameHost.dataset.shown='false';showTransfer('launch',resuming?'Recuperando tu vuelo…':'Preparando el despegue…',{cancel:true});
 frameHost.append(frame);
 transferCancel.focus({preventScroll:true});
 view.slow=setTimeout(()=>{
  if(flight===view&&!view.shown&&!view.docking)transferStatus.textContent='El vuelo está tardando en cargar…';
 },7500);
 if(resuming)view.timeout=setTimeout(()=>{
  if(flight===view&&!view.shown&&!view.docking)void leaveFlight(view,'No se pudo sincronizar el vuelo. Intenta entrar otra vez.');
 },42000);
 frame.src=roomFlightURL(location.href).href;syncWire();
}
transferCancel.onclick=()=>{
 const view=flight;
 if(view&&!view.shown&&!view.docking)void leaveFlight(view,'Despegue cancelado.');
 else if(resumePending)endResume('Reanudación cancelada.');
};
frameHost.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&(resumePending||flight&&!flight.shown&&!flight.docking)){e.preventDefault();transferCancel.click();}
});
by('enterFlight').addEventListener('click',e=>{
 if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 e.preventDefault();openFlight();
});
if(resumePending){
 for(const el of homeLayers)el.inert=true;
 document.body.classList.add('frame-flight');frameHost.hidden=false;frameHost.dataset.shown='false';
 showTransfer('launch','Comprobando el servidor para volver al vuelo…',{cancel:true});
 transferCancel.focus({preventScroll:true});
 resumeTimeout=setTimeout(()=>endResume('El servidor no respondió a tiempo. Puedes volver a intentarlo.'),15000);
}
addEventListener('pagehide',()=>wire?.close());
by('copyServerLink').onclick=async()=>{
 const url=matchLink(homeURL(here),arrivalRoom);
 try{await navigator.clipboard.writeText(url);by('copyNotice').textContent='Enlace copiado.';}
 catch{by('manualCopyLabel').hidden=false;const f=by('manualCopy');f.hidden=false;f.value=url;f.focus();f.select();}
};
by('createServer').onclick=async e=>{
 const b=e.currentTarget,status=by('creationStatus');if(!pilot||b.disabled)return;
 b.disabled=true;status.textContent='Preparando el servidor en el hangar…';
 try{
  creating??=crypto.randomUUID();
  let copy=saves.read(creating);
  if(!copy){
   if(!saves.write(creating,seedCheckpoint(crypto.randomUUID())))throw Error('No se pudo guardar la copia inicial en este navegador.');
  }
  await signalHangar('create',creating,{},lobbyKey('host',creating));
  rememberHost(creating);recent.remember(creating);
  location.assign(matchLink(homeURL(here),creating));
 }catch(e){status.textContent=e.message;b.disabled=false;}
};
