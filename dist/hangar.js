import {mountHangarRoster,nodeCountLabel} from './ui/hangar-roster.mjs?v=96';
import {mountHangarView} from './ui/hangar-view.mjs?v=108';
import {readPilot,savePilot,normalizedName,parseFlight,flightURL,roomFlightURL,roomHangarURL,previewURL,safeInvitation,homeURL} from './pilot.js?v=108';
import {matchLink,recentMatches} from './match-links.js?v=96';
import {matchStore,seedCheckpoint} from './match-save.js?v=108';
import {rememberRemoved,isRemoved} from './removed-rooms.js?v=96';
import {lobbyKey,rememberHost} from './lobby-client.js?v=96';
import {signalHangar} from './hangar-client.js?v=96';

import {settleOpacity} from './scene-motion.js?v=1';
import {openHangarWire} from './hangar-wire.js?v=96';
import {flightResumeDecision} from './flight-resume.js?v=1';
import {flightAdmission} from './cells/multi/admissions.mjs?v=96';
import {careerLine,loadRanking,paintRanking} from './ui/ranking-view.mjs?v=108';
import {mountHangarBay} from './ui/hangar-bay.mjs?v=108';
import {mountTransfer} from './ui/transfer-view.mjs?v=108';
import {forgetRetiredFlights,multiRecovery,multiURL,readCareer,replaceCareer} from './cells/multi/identity.mjs?v=108';
const here=location.href,intent=parseFlight(here),by=id=>document.getElementById(id);
const {model:ui}=mountHangarView(document);
const bay=mountHangarBay(by);
const updateRoster=mountHangarRoster(by('rosterRooms'),id=>matchLink(homeURL(here),id));
const nameInput=by('pilotName'),invite=by('inviteURL');
const arrivalRoom=!intent.invalid&&intent.id&&!intent.offer&&!intent.answer?intent.id:null;
const invited=!intent.invalid&&Boolean(arrivalRoom||intent.offer||intent.answer);
const target=!arrivalRoom&&intent.requested&&!intent.invalid?flightURL(here):null;
let storage,pilot,editing=false,pulsing=false,refreshTimer,creating=null,arrivalStatus=null,admissionBusy=false;
let rooms=[],requestStamp=null,wire=null,wireRoom=null,flight=null,desiredFlight=null;
let resumePending=Boolean(arrivalRoom&&intent.autoJoin),resumeTimeout=null;
const directory=new Map();
const cellRequests=new Map();
const statusByRoom=new Map(),messages=new Map(),rosters=new Map();
try{storage=localStorage;pilot=readPilot(storage);}catch{}
forgetRetiredFlights(storage);
const saves=matchStore(storage),recent=recentMatches(storage);
if(resumePending&&!pilot){resumePending=false;setFlightURL(false);}
if(pilot&&target)location.replace(target);
else{
 if(invited&&!pilot){
  ui.text.headline='Invitación de vuelo';
  ui.text.deckIntro='Crea tu piloto para ver el servidor. Después decides si quieres entrar.';
  ui.text.savePilotButton='Crear piloto y continuar';
  ui.hidden.abortInvite=false;
 }else if(intent.invalid)ui.text.deckIntro='El enlace no es válido o está incompleto. Puedes abrir tu hangar y pegar otro.';
 if(pilot&&arrivalRoom&&!isRemoved(storage,arrivalRoom))recent.remember(arrivalRoom);
 render();
}
function render(){
 ui.hidden.hangar=!pilot||editing;ui.hidden.pilotDock=ui.hidden.hangar;ui.hidden.deckIntro=Boolean(pilot);ui.hidden.profilePanel=Boolean(pilot)&&!editing;
 if(!pilot||editing)return;
 ui.text.headline='Tu hangar';ui.hidden.abortInvite=true;
 ui.text.activePilot=pilot.name;
 ui.text.activeId='ID · '+pilot.id.slice(0,8).toUpperCase();
 const lastMulti=multiRecovery(storage).list()[0],resumeCells=by('returnToCells');
 ui.hidden.returnToCells=!lastMulti;
 if(lastMulti)resumeCells.href=multiURL(here,{id:lastMulti.id,pilot:lastMulti.pilot});
 ui.hidden.arrival=!arrivalRoom;
 if(arrivalRoom){
  ui.text.arrivalTitle='Servidor '+arrivalRoom.slice(0,8).toUpperCase();
  paintArrival(arrivalStatus??(isRemoved(storage,arrivalRoom)?{state:'deleted'}:null));
 }
 recentServers();
 schedule(0);
 void ranking();
}
async function ranking(){
 try{const data=await loadRanking(readCareer(storage));paintRanking(by,data);bay.show(data.me);}
 catch{bay.fail();by('rankingNote').textContent='No se pudo cargar el ranking. Vuelve a intentarlo más tarde.';}
}
mountTransfer(by,{
 credential:()=>readCareer(storage),
 async progress(){const own=readCareer(storage);return own?careerLine((await loadRanking(own)).me):'';},
 onCareer(career,name){
  if(!replaceCareer(storage,career))return false;
  pilot=savePilot(storage,name)??pilot;render();return true;
 },
});
function recentServers(){
 const saved=saves.list().filter(x=>x.managed),linked=recent.list(),sorted=new Map();
 for(const entry of [...linked,...saved].sort((a,b)=>b.at-a.at))if(!sorted.has(entry.id)&&!isRemoved(storage,entry.id))sorted.set(entry.id,entry);
 rooms=[...sorted.values()].slice(0,8);
 if(arrivalRoom&&!rooms.some(x=>x.id===arrivalRoom)&&!isRemoved(storage,arrivalRoom))rooms.push({id:arrivalRoom,at:Date.now()});
 const display=rooms.filter(x=>x.id!==arrivalRoom);
 const multi=multiRecovery(storage).list();
 ui.hidden.recentSection=!display.length&&!multi.length;
 const savedIds=new Set(saved.map(r=>r.id));statusByRoom.clear();
 by('recentServers').replaceChildren(...multi.map(room=>{
  const li=document.createElement('li'),a=document.createElement('a'),note=document.createElement('small');
  a.href=multiURL(here,{id:room.id,pilot:room.pilot});a.textContent='Vuelo '+room.id.slice(0,8).toUpperCase();
  note.textContent=room.name+' · Continuar vuelo';a.append(note);li.append(a);return li;
 }),...display.map(room=>{
  const li=document.createElement('li'),a=document.createElement('a'),note=document.createElement('small');
  a.href=matchLink(homeURL(here),room.id);a.textContent='Servidor '+room.id.slice(0,8).toUpperCase();
  note.textContent=savedIds.has(room.id)?'Partida guardada · Consultando…':'Consultando…';
  statusByRoom.set(room.id,note);a.append(note);li.append(a);return li;
 }));
}
const words=s=>[
 s.active?'Partida en curso':'Nadie está jugando',
 s.peerOnline?'Hay otro piloto conectado':'No hay otro piloto conectado',
];
function renderRosters(){
 const selection=arrivalRoom?[arrivalRoom]:rooms.map(r=>r.id);
 const list=selection.filter(id=>rosters.has(id)).map(id=>[id,rosters.get(id)]);
 ui.hidden.rosterEmpty=!!list.length;
 ui.hidden.rosterPrivacy=!list.length;
 updateRoster(list,pilot.name);
}
function paintArrival(s){
 arrivalStatus=s;if(!arrivalRoom)return;
 const play=by('enterFlight');
 ui.hidden.requestAdmission=true;ui.hidden.enterFlight=true;ui.hidden.copyServerLink=true;
 ui.text.arrivalGame=s?.state==='known'?words(s)[0]:s?'Servidor no disponible':'Comprobando servidor…';
 ui.text.arrivalPeer=s?.state==='known'?words(s)[1]:'';
 if(!s){ui.text.arrivalText='Abrir este enlace no te une todavía.';return;}
 if(s.state==='deleted'){
  ui.text.arrivalText='Este servidor fue eliminado. El enlace anterior ya no funciona.';return;
 }
 if(s.state==='missing'){ui.text.arrivalText='No se encontró este servidor.';return;}
 if(s.state==='unknown'){ui.text.arrivalText='No se pudo comprobar el servidor. Reintentando…';return;}
 if(s.member){
  ui.hidden.copyServerLink=false;
  const hasCopy=saves.read(arrivalRoom)?.managed===true;
  if((s.active||hasCopy)&&(!s.paused||hasCopy)){
   play.href=roomFlightURL(here).href;ui.hidden.enterFlight=false;
   ui.text.enterFlight=s.active?'Entrar a jugar':'Jugar';
  }
  ui.text.arrivalText=s.paused?'Este servidor no admite entradas por ahora.':
   hasCopy?'Ya puedes entrar. Pulsa Jugar para empezar.':
   'Ya te aceptaron. Podrás entrar cuando el otro piloto empiece a jugar.';
  return;
 }
 if(s.requested==='pending'){ui.text.arrivalText='Solicitud enviada. Puedes esperar aquí o volver al hangar.';return;}
 if(s.requested==='rejected'){ui.text.arrivalText='No se aceptó la solicitud. Puedes volver a intentarlo más tarde.';return;}
 if(s.full){ui.text.arrivalText='El servidor está lleno.';return;}
 if(s.paused){ui.text.arrivalText='Este servidor no admite más pilotos por ahora.';return;}
 ui.hidden.requestAdmission=false;ui.text.arrivalText='Pulsa Solicitar entrada para unirte. El otro piloto verá tu nombre.';
}
function renderCrew(incoming){
 ui.hidden.crew=!incoming.length&&!ui.text.crewStatus;
 const fingerprint=JSON.stringify(incoming.map(({id,value})=>[id,value.id,value.name,value.cells??false,value.entry?.pilot]));
 if(fingerprint===requestStamp)return;
 requestStamp=fingerprint;
 by('crewList').replaceChildren(...incoming.map(({id,value})=>{
  const li=document.createElement('li'),heading=document.createElement('strong'),actions=document.createElement('div');
  heading.textContent=value.name+' · '+(value.cells?'Vuelo ':'Servidor ')+id.slice(0,8).toUpperCase();
  actions.className='inline';
  function control(accept){
   const b=document.createElement('button');b.type='button';b.className=accept?'primary':'quiet';b.textContent=accept?'Aceptar solicitud':'Rechazar';
   b.onclick=async()=>{
    if(admissionBusy)return;
    admissionBusy=true;for(const x of actions.children)x.disabled=true;
    try{
     if(value.cells)await flightAdmission(value.entry,'admission-decision',{target:value.id,approve:accept});
     else await signalHangar('decide',id,{request:value.id,accept});
     ui.text.crewStatus=accept?(value.cells?'Piloto aceptado. Ya puede entrar al vuelo.':'Piloto aceptado. Pulsa Jugar cuando quieras empezar.'):'Solicitud rechazada.';
     if(value.cells)cellRequests.delete(id+':'+value.id);else messages.delete(id);li.remove();requestStamp=null;schedule(0);
    }catch(e){ui.text.crewStatus=e.message;schedule(0);}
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
 const savedFlights=multiRecovery(storage).list();
 // Read-only polling works from the hangar even while the simulator is
 // elsewhere or offline. Keep distinct credentials per saved pilot.
 if(!rooms.length&&!savedFlights.length)return;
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
    badge.textContent=result.state==='known'?[...words(result),...(Number.isInteger(result.nodeCount)?[nodeCountLabel(result.nodeCount)]:[])].join(' · '):result.state==='unknown'?'No se pudo consultar':'Servidor no disponible';
    if(result.state==='deleted')badge.closest('li').hidden=true;
   }
   if(id===arrivalRoom){paintArrival(result);continueSavedFlight(result);}
   if(result.incoming)messages.set(id,result.incoming);else messages.delete(id);
  }));
  const results=await Promise.all(savedFlights.map(async entry=>{
   try{return {entry,result:await flightAdmission(entry)};}catch{return {entry,result:null};}
  }));
  cellRequests.clear();
  for(const {entry,result} of results)if(result?.creator)
   for(const value of result.pending)cellRequests.set(entry.id+':'+value.id,{id:entry.id,value:{...value,cells:true,entry}});
  syncWire();
  renderRosters();
  renderCrew([...messages].map(([id,value])=>({id,value})).concat([...cellRequests.values()]));
 }finally{pulsing=false;if(!document.hidden&&!editing)schedule(resumePending?1000:savedFlights.length?1800:6000);}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pilot&&!editing){schedule(0);void ranking();}else clearTimeout(refreshTimer);});
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
by('pilotForm').addEventListener('submit',e=>{
 e.preventDefault();ui.text.nameError='';
 if(!normalizedName(nameInput.value)){
  ui.text.nameError='Escribe de 2 a 24 caracteres, incluyendo una letra o un número.';nameInput.focus();return;
 }
 const record=savePilot(storage,nameInput.value);
 if(!record){
  ui.text.nameError='No se pudo guardar tu piloto. Permite que el sitio guarde datos en tu navegador e inténtalo de nuevo.';return;
 }
 pilot=record;
 if(target){location.replace(target);return;}
 if(arrivalRoom&&!isRemoved(storage,arrivalRoom))recent.remember(arrivalRoom);
 editing=false;render();queueMicrotask(()=> (arrivalRoom?by('arrivalTitle'):by('renamePilot')).focus());
});
by('renamePilot').onclick=()=>{
 editing=true;clearTimeout(refreshTimer);ui.text.profileTitle='Editar nombre del piloto';ui.text.savePilotButton='Guardar nombre';
 by('cancelProfile').hidden=false;nameInput.value=pilot.name;render();queueMicrotask(()=>nameInput.select());
};
by('cancelProfile').onclick=()=>{editing=false;ui.text.nameError='';render();queueMicrotask(()=>by('renamePilot').focus());};
function joinOpen(open){
 by('joinForm').hidden=!open;by('openJoin').setAttribute('aria-expanded',String(open));
 if(open)invite.focus();else{ui.text.inviteError='';by('openJoin').focus();}
}
by('openJoin').onclick=()=>joinOpen(by('joinForm').hidden);
by('cancelJoin').onclick=()=>joinOpen(false);
by('joinForm').addEventListener('submit',e=>{
 e.preventDefault();const u=safeInvitation(invite.value,here);
 if(!u){ui.text.inviteError='Ese enlace no es de este juego. Pega el enlace de invitación completo.';invite.focus();return;}
 location.assign(previewURL(u.href));
});
by('requestAdmission').onclick=async e=>{
 const b=e.currentTarget;if(!arrivalRoom||!pilot||b.disabled)return;
 b.disabled=true;
 try{
  await signalHangar('request',arrivalRoom,{name:pilot.name});
  // Re-read authoritative status: the owner may already have approved it.
  paintArrival(await signalHangar('inspect',arrivalRoom,{area:'hangar'}));
 }catch(e){ui.text.arrivalText=e.message;}
 finally{b.disabled=false;}
};
const wireLabels={
 connected:'Conectado con el otro piloto.',
 waiting:'Conectando con el otro piloto…',
 awaiting:'Se conectarán cuando los dos pilotos estén aceptados.',
 'other-tab':'Ya tienes el hangar abierto en otra pestaña.',
 'no-route':'No se pudo conectar con el otro piloto. Comprueben que estén en la misma red Wi-Fi.',
 unavailable:'Tu navegador no pudo conectar con el otro piloto.',
 removed:'El servidor fue eliminado.',
};
function wireStatus(state){
 const text=wireLabels[state]??'';
 ui.hidden.wireStatus=!text||!arrivalRoom;
 ui.text.wireStatus=text;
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
const frameHost=by('flightFrameHost'),curtain=by('flightCurtain'),transferCancel=by('flightTransferCancel');
const homeLayers=[...document.querySelectorAll('body > header, body > main, body > footer')];
function showTransfer(stage,message,{cancel=false}={}){
 if(message)ui.text.flightTransferStatus=message;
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
 ui.text.flightNotice=message;
 queueMicrotask(()=>by(ui.hidden.enterFlight?'arrivalTitle':'enterFlight').focus({preventScroll:true}));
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
 ui.text.flightNotice=message??'';
 showTransfer('hangar','');
 await settleOpacity(curtain);
 if(flight!==view)return;
 flight=null;frameHost.hidden=true;
 for(const el of homeLayers)el.inert=false;
 document.body.classList.remove('frame-flight');
 const button=by('enterFlight');
 if(!ui.hidden.enterFlight)button.focus({preventScroll:true});
 else by('arrivalTitle').focus({preventScroll:true});
 schedule(0);
}
function openFlight({resuming=false}={}){
 if(flight||!arrivalRoom||!arrivalStatus?.member||ui.hidden.enterFlight)return;
 const frame=document.createElement('iframe');frame.title='Órbita Cero, vista de vuelo';frame.inert=true;
 const view={room:arrivalRoom,frame,notify:null,shown:false,docking:false,closing:false};
 ui.text.flightNotice='';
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
   if(flight===view&&!view.shown&&!view.docking&&ui.text.flightTransferStatus!==message)ui.text.flightTransferStatus=message;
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
  if(flight===view&&!view.shown&&!view.docking)ui.text.flightTransferStatus='El vuelo está tardando en cargar…';
 },7500);
 if(resuming)view.timeout=setTimeout(()=>{
  if(flight===view&&!view.shown&&!view.docking)void leaveFlight(view,'No se pudo cargar el vuelo. Intenta entrar otra vez.');
 },42000);
 frame.src=roomFlightURL(location.href).href;syncWire();
}
transferCancel.onclick=()=>{
 const view=flight;
 if(view&&!view.shown&&!view.docking)void leaveFlight(view,'Despegue cancelado.');
 else if(resumePending)endResume('Regreso al vuelo cancelado.');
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
 try{await navigator.clipboard.writeText(url);ui.text.copyNotice='Enlace copiado.';}
 catch{by('manualCopyLabel').hidden=false;const f=by('manualCopy');f.hidden=false;f.value=url;f.focus();f.select();}
};
by('createServer').onclick=()=>{
 if(pilot)location.assign(flightURL(here,'celdas'));
};
