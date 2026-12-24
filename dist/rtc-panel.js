import {mountPairingView} from './ui/pairing-view.mjs?v=1';
import {CHANNEL,decodeCode,localCode} from './rtc-peer.js?v=92';

import {invitationLink,matchStore,replicaStore,seedCheckpoint,matchLock,scanMatchSaves,deleteMatchSaves} from './match-save.js?v=92';

import {matchLink,recentMatches,listenReply,forwardReply,parseMatchLink as parseLink} from './match-links.js?v=92';
import {lobbyCall,lobbyKey,knownGuest,rememberGuest,knownHost,rememberHost,adoptHostKey,retireHost} from './lobby-client.js?v=92';
import {rememberRemoved,isRemoved} from './removed-rooms.js?v=92';
import {isMuxFlight} from './flight-mux.js?v=92';
import {signalHangar} from './hangar-client.js?v=92';
import {sectorFor,allPilots} from './world.js?v=4-v40';

export function pairPanel({onPlay,onSolo,onLeave,onTransition=()=>{},onInitial=()=>{},initial={},callsign='Piloto',bridge=null}){
 const by=id=>document.getElementById(id);
 const {model:ui}=mountPairingView(document);
 const dialog=by('pairDialog');
 const out=by('pairCode'),input=by('pairInput');
 const copy=by('pairCopy'),exit=by('pairExit'),toggle=by('network');
 const isManaged=s=>Boolean(s?.auto||s?.via);
 const onWire=room=>bridge?.room===room;
 let session=null,online=null,soloSave=null,checking=false,probeTimer=null,recoveryTimer=null,recoveryEpoch=0,background=null;
 let storage;
 try{storage=localStorage;}catch{}
 const saves=matchStore(storage),replicas=replicaStore(storage),recent=recentMatches(storage);
 const nodeKey=id=>lobbyKey(knownHost(id)?'host':'guest',id);
 const owns=lobby=>online===lobby&&performance.now()<lobby.deadline;
 const stable=by('pairStable'),answerLink=by('pairReplyLink');
 const requestButton=by('pairOnlineGuest'),manualHost=by('pairManualHost');
 const cleanup=by('pairCleanup'),clear=by('pairCleanupCommit');
 let deletionPlan=null,deleting=false,recentPlan=null;
 const recentList=by('pairRecent');
 const cleanRecent=by('pairRecentCleanup');
 function closeRecentConfirm(){
  recentPlan=null;ui.hidden.pairRecentConfirm=true;ui.hidden.pairRecentCleanup=false;
 }
 let linkedMatch=initial.id??null,temporaryCode='',forwardAbort=null;
 const short=id=>id.slice(0,8);
 async function copyText(value,message){
  if(!value)return;
  try{await navigator.clipboard.writeText(value);ui.text.pairStatus=message;}
  catch{ui.hidden.pairOutput=false;out.value=value;queueMicrotask(()=>{out.focus();out.select();});ui.text.pairStatus='Copia el texto seleccionado.';}
 }
 function deleted(room){
  rememberRemoved(storage,[room]);showLinked();
 }
 function showLinked(){
  if(isRemoved(storage,linkedMatch)){
   draw('idle','Este servidor fue eliminado. El enlace anterior ya no funciona.');return;
  }
  const record=linkedMatch&&saves.read(linkedMatch);
  if(record){
   draw('bookmark','Servidor '+short(linkedMatch)+' · Este dispositivo puede retomar su copia o entrar si el otro piloto ya está jugando.');
   ui.hidden.pairOnlineGuest=true;
   ui.hidden.pairResumeLinked=false;
  }else{
   draw('bookmark','Servidor '+short(linkedMatch)+' · Abre la partida desde cualquier dispositivo que ya tenga una copia.');
  }
 }
 const savedList=by('pairSaved'),link=by('pairLink');
 const date=new Intl.DateTimeFormat(undefined,{dateStyle:'short',timeStyle:'short'});
 function listMatches(){
  const records=saves.list().filter(r=>!isRemoved(storage,r.id));
  ui.hidden.pairSavedSection=!records.length;
  savedList.replaceChildren(...records.map((record,index)=>{
   const b=document.createElement('button');
   b.type='button';b.textContent=(index===0?'Retomar última partida':'Retomar partida')+' · '+date.format(record.at)+' · '+Object.keys(allPilots(record.state)).map(id=>'S'+String(sectorFor(record.state,id)).padStart(2,'0')).sort().join(' / ')
    +' · Núcleos: '+Object.values(record.state.sectors).reduce((total,s)=>total+s.deliveries,0);
   b.onclick=()=>record.managed?enterRoom(record.id):hostOnline(record);
   const copy=document.createElement('button');
   copy.type='button';copy.textContent='Copiar enlace de sala '+short(record.id);
   copy.onclick=()=>{linkedMatch=record.id;recent.remember(record.id);return copyText(matchLink(location.href,record.id),'Enlace permanente copiado.');};
   const row=document.createElement('div');row.append(b,copy);return row;
  }));
  const known=new Set(records.map(r=>r.id));
  const history=recent.list().filter(r=>!isRemoved(storage,r.id)),links=history.filter(r=>!known.has(r.id));
  ui.hidden.pairRecentSection=!history.length;
  ui.hidden.pairRecentEmpty=links.length!==0;
  recentList.replaceChildren(...links.map(r=>{
   const a=document.createElement('a');a.href=matchLink(location.href,r.id);
   a.textContent='Sala '+short(r.id)+' · Abrir servidor';
   return a;
  }));
 }
 function saveStatus(ok){
  if(!session||ok===session.saved)return;
  session.saved=ok;
  if(session.playing)ui.text.pairStatus=ok?'Progreso guardado en este navegador.':'No se pudo guardar en este navegador. Revisa el espacio o el modo privado.';
 }
 function draw(step,message){
  ui.hidden.pairChoices=!['idle','join','bookmark'].includes(step);
  ui.hidden.pairResumeLinked=true;
  ui.hidden.pairApprove=step!=='approve';
  ui.hidden.pairCleanup=step!=='idle'||!scanMatchSaves(storage).length;
  ui.hidden.pairCleanupConfirm=step!=='cleanup';
  ui.hidden.pairExit=step==='cleanup'||Boolean(session?.transferring);
  ui.hidden.pairOnlineGuest=step!=='bookmark';
  ui.hidden.pairManualHost=step!=='idle';
  ui.hidden.pairHost=step==='bookmark';
  ui.hidden.pairGuest=step==='idle'?false:step==='join';
  ui.hidden.pairStable=!((['offer','answer','active'].includes(step)&&session?.matchId)||(['bookmark','idle','lobby','guest-wait'].includes(step)&&linkedMatch));
  ui.hidden.pairReplyLink=step!=='answer'||!session?.matchId;
  if(step==='idle'||step==='bookmark')listMatches();else{ui.hidden.pairSavedSection=true;ui.hidden.pairRecentSection=true;closeRecentConfirm();}
  ui.hidden.pairLink=step!=='offer';
  ui.hidden.pairOutput=!['offer','answer','handoff-missing'].includes(step);
  ui.hidden.pairEntry=!['join','offer'].includes(step);
  ui.disabled.pairSubmit=step==='working';
  ui.text.pairSubmit=step==='offer'?'Conectar al invitado':initial.offer?'Solicitar unirme':'Generar respuesta';
  ui.text.pairInputLabel=step==='offer'?'Código de respuesta del invitado':'Código de invitación del anfitrión';
  ui.text.pairOutputLabel=step==='offer'?'Invitación para el invitado':'Respuesta para el anfitrión';
  ui.text.pairInstructions=({
   idle:'El creador no es dueño. Cualquiera de los dos pilotos puede continuar el servidor desde su copia. Conecta ambos al mismo Wi-Fi.',
   join:'Pega la invitación del anfitrión. Si abriste el enlace de invitación, ya está listo para generar la respuesta.',
   working:'Preparando la conexión local…',
   offer:'Comparte el enlace de invitación (o el código). Pega aquí la respuesta del invitado.',
   answer:'Envía el enlace de respuesta al anfitrión. Déjalo abrir en el mismo navegador que tiene la partida. Mantén abierta esta página.',
   approve:online?.admission?online.admission.name+' solicitó entrada desde el hangar. Autorizarlo no inicia el vuelo en su navegador.':online?.host?'Un invitado solicitó entrar. Si aceptas y conecta, ese navegador podrá volver a entrar a esta sala sin otra aprobación.':'Llegó una solicitud para unirse. Acepta solo si reconoces el enlace que acabas de abrir.',
   bookmark:'El mismo enlace sirve para entrar al servidor o retomarlo desde este navegador.',
   lobby:'El servidor está en marcha. Comparte el enlace permanente con el otro piloto.',
   'guest-wait':'Esperando que el anfitrión prepare la conexión…',
   'handoff':'Entregando la solicitud a la pestaña anfitriona de este navegador…',
   'handoff-ok':'Vuelve a la pestaña anfitriona. Allí puedes aceptar o rechazar al invitado.',
   'handoff-missing':'No se entregó la solicitud. Puedes copiar la respuesta y pegarla en la pestaña anfitriona.',
   waiting:'Conectando los dos dispositivos…',
   recovering:'El vuelo sigue abierto. El juego está comprobando quién puede continuar la simulación.',
   active:'Si un piloto sale, el otro puede seguir en el mismo servidor.',
  })[step]??'';
  ui.text.pairStatus=message??(step==='active'&&session?.host&&session.saved!==undefined?(session.saved?'Progreso guardado en este navegador.':'No se pudo guardar en este navegador.'):'');
  ui.text.pairExit=step==='recovering'?'Salir del servidor':soloSave?'Guardar y salir':step==='active'?(session?.matchId?'Guardar y salir':'Salir de la partida'):['idle','bookmark','handoff-ok','handoff-missing'].includes(step)?'Cerrar':'Cancelar';
 }
 cleanRecent.onclick=()=>{
  recentPlan=recent.list();
  if(!recentPlan.length){listMatches();return;}
  ui.hidden.pairRecentCleanup=true;ui.hidden.pairRecentConfirm=false;
  const n=recentPlan.length;
  ui.text.pairRecentDetails='Se olvidarán '+n+(n===1?' sala reciente':' salas recientes')+' de este navegador. Tus partidas guardadas y sus enlaces siguen funcionando.';
  queueMicrotask(()=>{by('pairRecentCancel').focus();});
 };
 by('pairRecentCancel').onclick=()=>{closeRecentConfirm();queueMicrotask(()=>{cleanRecent.focus();});};
 by('pairRecentForget').onclick=()=>{
  if(!recentPlan)return;
  const result=recent.clearReviewed(recentPlan);
  closeRecentConfirm();listMatches();
  ui.text.pairStatus=!result.ok?'No se pudo limpiar la lista.':result.cleared===0?'No quedaban salas de la lista anterior.':
    result.cleared===1?'Se olvidó una sala reciente.':'Se olvidaron '+result.cleared+' salas recientes.';
  queueMicrotask(()=>{(ui.hidden.pairRecentSection?exit:cleanRecent).focus();});
 };
 function localSize(bytes){
  return bytes<1024?bytes+' B':new Intl.NumberFormat('es',{maximumFractionDigits:1}).format(bytes/1024)+' KB';
 }
 function matches(n){return n+(n===1?' partida guardada':' partidas guardadas');}
 cleanup.onclick=()=>{
  if(session||online)return;
  deletionPlan=scanMatchSaves(storage);
  if(!deletionPlan.length){draw('idle','No hay partidas guardadas en este navegador.');return;}
  draw('cleanup');
  ui.text.pairCleanupSummary='Se borrarán '+matches(deletionPlan.length)+' de este navegador ('+localSize(deletionPlan.reduce((n,e)=>n+e.bytes,0))+' aprox.). No podrás recuperarlas.';
  ui.text.pairCleanupCommit='Borrar '+matches(deletionPlan.length);
  queueMicrotask(()=>{by('pairCleanupCancel').focus();});
 };
 by('pairCleanupCancel').onclick=()=>{
  if(deleting)return;
  deletionPlan=null;draw('idle');queueMicrotask(()=>{cleanup.focus();});
 };
 clear.onclick=async()=>{
  if(!deletionPlan||deleting||session||online)return;
  deleting=true;ui.disabled.pairCleanupCommit=true;ui.disabled.pairCleanupCancel=true;
  const outcome=await deleteMatchSaves(storage,deletionPlan,navigator.locks);
  deleting=false;ui.disabled.pairCleanupCommit=false;ui.disabled.pairCleanupCancel=false;deletionPlan=null;
  if(outcome.removed.includes(linkedMatch)){
   linkedMatch=null;
   const url=new URL(location.href);url.searchParams.delete('sala');history.replaceState(null,'',url);
  }
  const summary=outcome.removed.length?'Se borraron '+matches(outcome.removed.length)+' ('+localSize(outcome.bytes)+' aprox.).':'';
  const failure={
   busy:'Hay una partida abierta en otra pestaña. Ciérrala antes de borrar.',
   changed:'Los guardados cambiaron. Revisa la lista y vuelve a confirmar.',
   'no-locks':'Este navegador no puede comprobar si hay otras pestañas guardando partidas.',
   storage:'El navegador no permitió completar el borrado.',
  }[outcome.status]??'';
  draw('idle',[summary,failure].filter(Boolean).join(' '));
  queueMicrotask(()=>{(ui.hidden.pairCleanup?exit:cleanup).focus();});
 };
 function stopSolo(message){
  if(!soloSave)return;
  soloSave();soloSave=null;onLeave(message);
 }
 function dispose({preservePresence=false}={}){
  const old=session;if(!old)return null;
  old.beforeClose?.();session=null;old.stopListening?.();
  clearTimeout(old.timer);clearInterval(old.presenceTimer);
  if(old.presenceTimer&&!preservePresence)void signalHangar('leave-flight',old.matchId).catch(()=>{});
  old.abort.abort();old.unregister?.();old.peer.close();old.release?.();
  out.value='';input.value='';
  return old;
 }
 function cancelRecovery(){
  clearTimeout(recoveryTimer);recoveryEpoch++;
  const previous=background;background=null;
  previous?.abort.abort();previous?.release?.();
  if(previous)void signalHangar('leave-flight',previous.room,{},previous.key).catch(()=>{});
 }
 function finish(message,{open=false,closeOnline=false}={}){
  forwardAbort?.abort();forwardAbort=null;temporaryCode='';
  const old=dispose();
  if(closeOnline){cancelRecovery();stopSolo(message);}
  if(closeOnline)stopOnline(true);
  if(old?.playing&&!soloSave)onLeave(message);
  const saved=old?.host&&old.playing?(old.saved?' Partida guardada en este navegador.':' No se pudo confirmar el guardado.'):'';
  if(online?.host){
   if(old?.auto&&!old.playing)void onlineCall(online,'retry',{attempt:old.auto}).catch(()=>{});
   online.pending=null;
   draw('lobby',(message+saved+' Compartiendo la sala para que el invitado pueda volver.').trim());
   ui.text.network='Sala abierta';
  }else{
   if(online)stopOnline(false);
   if(linkedMatch){showLinked();if(message)ui.text.pairStatus=(message+saved).trim();}
   else draw('idle',(message+saved).trim());
   ui.text.network='Jugar en red';
  }
  if(open&&!dialog.open)dialog.showModal();
 }
 function fail(error,s){
  if(session!==s)return;
  const known=error instanceof Error&&error.constructor===Error;
  finish(known?error.message:'No se pudo conectar. Genera nuevos códigos y verifica que ambos estén en el mismo Wi-Fi.');
 }
 function wait(s,ms){
  clearTimeout(s.timer);
  s.timer=setTimeout(()=>{if(session===s)finish('No se completó la conexión. Revisa que estén en el mismo Wi-Fi, no en una red de invitados, y genera nuevos códigos.');},ms);
 }
 function resumeSolo(lobby,checkpoint,{preserve=false}={}){
  if(!checkpoint||!onSolo||!owns(lobby))return false;
  soloSave=onSolo({checkpoint,preserve,onSave:next=>saves.write(lobby.room,next),isAuthority:()=>owns(lobby)});
  if(soloSave){if(dialog.open&&!preserve)dialog.close();ui.text.network='Partida en red';}
  return Boolean(soloSave);
 }
 function disconnected(s,message){
  if(session!==s)return;
  if(s.via&&s.playing&&!s.transferring){
   const lobby=online;
   if(s.host&&lobby?.host&&owns(lobby)){
    dispose();
    const saved=saves.read(s.matchId);
    if(saved&&resumeSolo(lobby,saved,{preserve:true})){
     draw('lobby','El otro piloto salió. El servidor sigue activo.');
     return;
    }
   }
   resumeInBackground(s.matchId,s);
   return;
  }
  const linked=isManaged(s)&&s.playing;
  const lobby=online;
  if(s.transferring){stopOnline(false);finish(message,{open:true});return;}
  finish(message,{open:!linked});
  if(!linked)return;
  const saved=saves.read(s.matchId);
  if(s.host&&lobby?.host&&saved&&resumeSolo(lobby,saved)){
   draw('lobby','El otro piloto salió. Puedes seguir en este servidor.');
  }else if(saved){if(online?.host)stopOnline(false);void recover(s.matchId);}
  else if(!dialog.open) dialog.showModal();
 }
 function bind(s,channel){
  if(session!==s||s.channel||(s.via?!isMuxFlight(channel.label):channel.label!==CHANNEL)){channel.close();return;}
  s.channel=channel;
  const open=()=>{
   if(session!==s||s.playing)return;
   clearTimeout(s.timer);s.playing=true;s.stopListening?.();s.stopListening=null;
   if(s.matchId)recent.remember(s.matchId);
   if(isManaged(s)&&online?.room===s.matchId){
    if(s.host){
     const lobby=online;
     if(s.via)s.transferReady=true;
     else void onlineCall(lobby,'complete',{attempt:s.auto}).then(()=>{
      if(session===s&&online===lobby){s.transferReady=true;}
     }).catch(()=>{});
    }
    else{
     rememberGuest(s.matchId);
     if(s.via){s.unregister=online.unregister;online.unregister=null;}
     stopOnline(false);
     const presence=()=>void signalHangar('inspect',s.matchId,{area:'flight',name:callsign}).catch(()=>{});
     presence();s.presenceTimer=setInterval(presence,12000);
    }
   }
   out.value='';input.value='';draw('active');
   ui.text.network='Partida en red';
   const preserve=Boolean(s.via&&(soloSave||s.reconnecting));
   if(s.host&&soloSave){soloSave();soloSave=null;s.checkpoint=saves.read(s.matchId);}
   const lobby=online;
   const active=onPlay({host:s.host,channel,preserve,checkpoint:s.checkpoint??(isManaged(s)?saves.read(s.matchId):null),
    isAuthority:isManaged(s)&&s.host?()=>owns(lobby):undefined,
    handoff:!isManaged(s)?null:s.host?{transfer:lease=>onlineCall(online,'transfer',{nextLease:lease}).then(r=>r.accepted)}:{
     prepare(record){
      const ok=replicas.write(s.matchId,record);
      if(ok&&!s.via)probePromotion(s.matchId,Date.now()+24000);
      return ok;
     },
     confirmed(){if(s.via)disconnected(s,'');else probePromotion(s.matchId,Date.now()+24000);},
    },
    onSave:(s.host||isManaged(s))?(data=>{const ok=saves.write(s.matchId,data);saveStatus(ok);return ok;}):null,
    onEnd:message=>disconnected(s,message),
   });
   s.beforeClose=active.save;s.transfer=active.transfer;
   if(dialog.open&&!preserve)dialog.close();
  };
  channel.addEventListener('open',open,{once:true});
  channel.addEventListener('close',()=>{disconnected(s,'Se cerró la conexión con el otro dispositivo.');},{once:true});
  if(channel.readyState==='open')open();
 }
 function begin(host,room){
  dispose();
  const peer=new RTCPeerConnection({iceServers:[]});
  const s={peer,host,room,abort:new AbortController(),playing:false};
  session=s;
  peer.addEventListener('connectionstatechange',()=>{
   if(session!==s)return;
   if(['failed','closed'].includes(peer.connectionState))disconnected(s,'No hay conexión directa con el otro dispositivo.');
  });
  if(host)bind(s,peer.createDataChannel(CHANNEL,{ordered:true}));
  else peer.addEventListener('datachannel',event=>bind(s,event.channel));
  return s;
 }
 toggle.onclick=()=>{
  if(typeof RTCPeerConnection!=='function')draw('idle','Este navegador no permite WebRTC. Abre el juego en otro navegador.');
  if(!session&&linkedMatch&&!temporaryCode&&!online)showLinked();
  if(!dialog.open)dialog.showModal();
 };
 async function lockMatch(s){
  if(!navigator.locks)return true;
  return new Promise((resolve,reject)=>{
   navigator.locks.request(matchLock(s.matchId??s.room),{ifAvailable:true},lock=>{
    if((s.managed?online!==s:session!==s)||!lock){resolve(false);return;}
    return new Promise(release=>{s.release=release;resolve(true);});
   }).catch(reject);
  });
 }
 async function create(saved=null){
  if(typeof RTCPeerConnection!=='function')return;
  draw('working');
  let s;
  try{
   s=begin(true,crypto.randomUUID());
   s.matchId=saved?.id??crypto.randomUUID();
   if(!await lockMatch(s)){
    if(session===s)finish('Esa partida ya está abierta en otra pestaña.');
    return;
   }
   if(session!==s)return;
   s.checkpoint=saved?saves.read(saved.id):null;
   if(saved&&!s.checkpoint){finish('No se pudo leer esa partida guardada.');return;}
   const code=await localCode(s.peer,'offer',s.room,s.abort.signal,s.matchId);
   if(session!==s)return;
   s.offerCode=code;out.value=code;draw('offer');queueMicrotask(()=>{link.focus();});
   if('BroadcastChannel' in window){
    try{s.stopListening=listenReply(s.room,(reply,id)=>{
     if(session!==s||s.playing||s.applying||(reply.match&&reply.match!==s.matchId))return 'busy';
     if(s.rejected?.has(id))return 'busy';
     if(s.pending)return s.pending.id===id?'received':'busy';
     s.pending={reply,id};
     draw('approve');
     if(!dialog.open)dialog.showModal();
     queueMicrotask(()=>{by('pairAccept').focus();});
     return 'received';
    });}catch{}
   }
  }catch(error){if(s)fail(error,s);else finish('No se pudo crear la sala en este navegador.');}
 }
 by('pairHost').onclick=()=>hostOnline();
 manualHost.onclick=()=>{
  const candidates=saves.list().filter(record=>!record.managed);
  create(candidates.find(record=>record.id===linkedMatch)??candidates[0]??null);
 };
 requestButton.onclick=()=>void enterRoom(linkedMatch);
 by('pairGuest').onclick=()=>{if(typeof RTCPeerConnection==='function'){draw('join');queueMicrotask(()=>{input.focus();});}};
 by('pairResumeLinked').onclick=()=>void enterRoom(linkedMatch);
 async function acceptResponse(s,code){
  if(session!==s||s.applying||s.playing)return;
  s.applying=true;s.pending=null;
  draw('working');
  try{
   await s.peer.setRemoteDescription({type:'answer',sdp:code.sdp});
   if(session!==s||s.playing)return;
   draw('waiting');wait(s,30000);
  }catch(error){fail(error,s);}
 }
 by('pairAccept').onclick=()=>{if(online?.admission){void decideHangarAdmission(true);return;}if(online?.pending){void decideOnline(true);return;}if(session?.pending)acceptResponse(session,session.pending.reply);};
 by('pairReject').onclick=()=>{
  if(online?.admission){void decideHangarAdmission(false);return;}
  if(online?.pending){void decideOnline(false);return;}
  const s=session;if(!s?.pending)return;
  (s.rejected??=new Set()).add(s.pending.id);s.pending=null;
  draw('offer','Solicitud rechazada. La partida sigue esperando una respuesta.');
 };
 by('pairForm').onsubmit=async e=>{
  e.preventDefault();
  if(ui.disabled.pairSubmit)return;
  const pending=session;
  const raw=input.value.trim();
  let code;
  try{
   let payload=raw;
   if(/^https?:\/\//i.test(raw)){
    const u=new URL(raw);
    if(u.origin!==location.origin)throw Error('Usa un enlace de este mismo sitio.');
    const parsed=parseLink(u.href);
    payload=(pending?.host?parsed.answer:parsed.offer)??'';
   }
   code=decodeCode(payload,pending?.host?'answer':'offer',pending?.host?pending.room:null);
   if(pending?.host&&code.match&&pending.matchId!==code.match)throw Error('Esa respuesta pertenece a otra partida.');
  }catch(error){ui.text.pairStatus=error.message;queueMicrotask(()=>{input.focus();});return;}
  if(pending?.host){acceptResponse(pending,code);return;}
  draw('working');
  let s;
  try{
   s=begin(false,code.room);s.matchId=code.match??null;
   await s.peer.setRemoteDescription({type:'offer',sdp:code.sdp});
   if(session!==s)return;
   const answer=await localCode(s.peer,'answer',s.room,s.abort.signal,s.matchId);
   if(session!==s||s.playing)return;
   s.answerCode=answer;out.value=answer;draw('answer');wait(s,180000);
   queueMicrotask(()=>{(s.matchId?answerLink:copy).focus();});
  }catch(error){if(s)fail(error,s);else finish('No se pudo preparar la respuesta para el anfitrión.');}
 };
 copy.onclick=()=>copyText(session?.offerCode||session?.answerCode||temporaryCode||out.value,'Código copiado.');
 link.onclick=()=>{
  if(!session?.offerCode)return;
  const url=session.matchId?matchLink(location.href,session.matchId,'invitacion',session.offerCode):invitationLink(location.href,session.offerCode);
  return copyText(url,'Invitación copiada. Envíala al invitado.');
 };
 answerLink.onclick=()=>{
  if(session?.answerCode&&session.matchId)return copyText(matchLink(location.href,session.matchId,'respuesta',session.answerCode),'Enlace de respuesta copiado. Envíalo al anfitrión.');
 };
 stable.onclick=()=>{
  const id=session?.matchId??linkedMatch;
  if(id){recent.remember(id);return copyText(matchLink(location.href,id),'Enlace permanente copiado. No muestra si la sala está abierta.');}
 };
 async function forward(code){
  temporaryCode=code;out.value=code;draw('handoff');
  dialog.showModal();
  const abort=new AbortController();forwardAbort=abort;
  let result;
  try{result=await forwardReply(code,{signal:abort.signal});}catch{}
  if(abort.signal.aborted)return;
  if(result==='received')draw('handoff-ok','Solicitud entregada a la pestaña anfitriona. Aún no se ha aceptado.');
  else draw('handoff-missing',result==='busy'?'La pestaña anfitriona no puede recibir otra solicitud.':'No encontré la pestaña que generó esta invitación en este navegador.');
 }
 exit.onclick=async()=>{
  if(session?.transferring)return;
  const active=Boolean(session?.playing||soloSave||background||online?.reconnecting),s=session;
  let message=active?'Saliste del servidor.':'';
  if(bridge&&active)bridge.depart?.();
  if(s?.playing&&s.transferReady&&s.transfer&&online?.host){
   s.transferring=true;ui.hidden.pairExit=true;
   ui.text.pairStatus='Guardando y dejando el servidor al otro piloto…';
   const result=await s.transfer(crypto.randomUUID());
   if(session!==s)return;
   if(result!==false){
    const key=online?.key;
    if(result===true)retireHost(s.matchId);
    // The former lease may already belong to the other pilot. Clear only
    // our flight presence, not the room or the new coordinator's lease.
    stopOnline(false);
    if(key)void signalHangar('leave-flight',s.matchId,{},key).catch(()=>{});
    message=result===true?'El otro piloto recibió el mando. El enlace sigue siendo el mismo.':
     'El otro piloto comprobará quién tiene el mando antes de continuar.';
   }
   else message='Saliste del servidor. El otro piloto puede continuar con su última copia.';
  }
  finish(message,{closeOnline:true});
  if(bridge&&active)bridge.back(message);
  else if(!active&&dialog.open)dialog.close();
 };
 function hideMenu(){
  if(!dialog.open||deleting)return;
  // Closing a view is not leaving a room or interrupting a connection.
  // Drop any unconfirmed destructive action before hiding the menu.
  if(deletionPlan)by('pairCleanupCancel').click();
  if(recentPlan)by('pairRecentCancel').click();
  dialog.close();
  toggle.focus({preventScroll:true});
 }
 by('pairBack').onclick=hideMenu;
 dialog.addEventListener('cancel',e=>{e.preventDefault();hideMenu();});
 function onlineCall(lobby,op,fields={}){
  return lobbyCall(op,lobby.room,{key:lobby.key,...(lobby.host?{lease:lobby.lease}:{attempt:lobby.attempt}),...fields},lobby.abort.signal);
 }
 function stopOnline(close){
  const lobby=online;if(!lobby)return;
  online=null;clearTimeout(lobby.timer);clearTimeout(lobby.connectTimer);lobby.abort.abort();lobby.unregister?.();
  if(!close&&session?.playing&&lobby.release)session.release=lobby.release;
  else lobby.release?.();
  if(close&&lobby.host){
   void lobbyCall('close',lobby.room,{key:lobby.key,lease:lobby.lease},undefined,{keepalive:true}).catch(()=>{});
   void signalHangar('leave-flight',lobby.room,{},lobby.key).catch(()=>{});
  }
 }
 function nextPoll(lobby,fn){
  if(online===lobby)lobby.timer=setTimeout(()=>void fn(lobby),2200);
 }
 function setStanding(id){
  linkedMatch=id;recent.remember(id);
  if(!bridge)history.replaceState(null,'',matchLink(location.href,id));
 }
 async function hostOnline(saved=null,existingLease=null,key=null,{quiet=false,resolveEntry=false,resuming=false}={}){
  if(typeof RTCPeerConnection!=='function')return false;
  stopSolo('');stopOnline(true);dispose();draw('working');
  const room=saved?.id??crypto.randomUUID();
  const lobby={host:true,managed:true,room,key:key??lobbyKey('host',room),lease:existingLease??crypto.randomUUID(),abort:new AbortController(),failures:0,deadline:0};
  online=lobby;
  try{
   if(!await lockMatch(lobby))throw Error('Esa partida está abierta en otra pestaña.');
   if(online!==lobby)return false;
   const started=performance.now();
   if(resolveEntry){
    let decision,attemptStarted=started;
    do{
     attemptStarted=performance.now();
     decision=await onlineCall(lobby,'enter',{hasCopy:!!saved?.state});
     if(online!==lobby)return false;
     if(!resuming||decision.mode!=='busy'||performance.now()-started>=26000)break;
     // The previous tab's keepalive close can arrive after this request.
     // Retry through the normal lease gate, keeping the local room lock.
     bridge?.note?.('Esperando que el servidor confirme la sesión anterior…');
     await new Promise(resolve=>setTimeout(resolve,800));
    }while(online===lobby);
    if(online!==lobby)return false;
    if(decision.mode==='join'){
     lobby.host=false;lobby.shared=true;lobby.reconnecting=resuming;
     await connectGuest(room,lobby);
     return true;
    }
    if(decision.mode!=='host'){
     stopOnline(false);
     return decision.mode;
    }
    lobby.deadline=attemptStarted+Math.min(22000,Math.max(0,decision.validForMs-2000));
   }else{
    try{await onlineCall(lobby,'open');}
    catch(error){
     if(error.code!=='owner-or-busy'||!saved?.state||existingLease)throw error;
     await onlineCall(lobby,'claim');
    }
    if(online!==lobby)return false;
    lobby.deadline=started+22000;
   }
   if(!owns(lobby))throw Error('La red tardó demasiado en confirmar el mando.');
   if(lobby.key!==lobbyKey('host',room))adoptHostKey(room);
   rememberHost(room);setStanding(room);
   const checkpoint=saved?.state?{...saved,hostSlot:saved.hostSlot??'a',managed:true}:seedCheckpoint(crypto.randomUUID());
   if(!saves.write(room,checkpoint)||!resumeSolo(lobby,checkpoint))throw Error('No se pudo guardar la copia del servidor en este navegador.');
   draw('lobby','Servidor activo. Puedes jugar mientras se conecta el otro piloto.');
   ui.text.network='Partida en red';
   if(onWire(room))lobby.unregister=bridge.register('host',channel=>viaFlight(lobby,channel));
   void hostPoll(lobby);
   return true;
  }catch(error){
   if(online===lobby){stopOnline(lobby.deadline>0);if(!quiet){showLinked();ui.text.pairStatus=error.message;}}
   if(quiet)throw error;
   return false;
  }
 }
 async function enterRoom(room,{quiet=false}={}){
  if(!room)return false;
  if(isRemoved(storage,room)){deleted(room);return false;}
  const saved=saves.read(room);
  try{
   if(onWire(room)){
    const outcome=await hostOnline(saved??{id:room},null,nodeKey(room),{quiet:true,resolveEntry:true,resuming:bridge?.resuming===true});
    if(outcome===true||outcome===false)return outcome;
    if(outcome==='join'){await connectGuest(room);return true;}
    const messages={
     wait:'El servidor está en espera. Para tu primer vuelo, espera a que el otro piloto pulse Jugar.',
     paused:'Las nuevas entradas a este servidor están pausadas.',
     busy:'Este navegador ya tiene el servidor abierto en otra pestaña.',
    };
    showLinked();
    ui.text.pairStatus=messages[outcome]??'No se pudo determinar el estado del servidor.';
    return false;
   }
   if(saved?.managed)
    return await hostOnline(saved,null,nodeKey(room),{quiet:true});
   await connectGuest(room);return true;
  }catch(error){
   if(error.code==='room-deleted'){deleted(room);return false;}
   if(error.code==='owner-or-busy'&&!onWire(room)){await connectGuest(room);return true;}
   if(quiet)throw error;
   showLinked();ui.text.pairStatus=error.message;return false;
  }
 }
 function viaFlight(lobby,channel){
  if(online!==lobby||session||(!lobby.host&&!lobby.shared)||!isMuxFlight(channel.label)){channel.close();return;}
  const s={via:true,host:lobby.host,room:lobby.room,matchId:lobby.room,checkpoint:saves.read(lobby.room),
   abort:new AbortController(),peer:{close:()=>channel.close()},playing:false,reconnecting:lobby.reconnecting};
  session=s;bind(s,channel);
 }
 async function connectGuest(room,held=null){
  if(!onWire(room))return joinOnline(room);
  if(held&&online!==held)return;
  if(!held){stopOnline(false);dispose();}
  if(!held?.reconnecting)draw('guest-wait','Esperando el canal directo de vuelo dentro de esta misma conexión.');
  const lobby=held??{shared:true,host:false,managed:true,room,key:nodeKey(room),abort:new AbortController()};
  online=lobby;
  try{
   if(!held&&!await lockMatch(lobby))throw Error('Esa partida está abierta en otra pestaña.');
   if(online!==lobby)return;
   setStanding(room);
   lobby.unregister=bridge.register('guest',channel=>viaFlight(lobby,channel));
   if(lobby.reconnecting&&online===lobby){
    // The old lease can outlive a closed browser. A 'join' decision is
    // not proof that there is still a peer to answer on the data channel.
    lobby.connectTimer=setTimeout(()=>{
     if(online===lobby&&!session?.playing)resumeInBackground(room,session,lobby);
    },2800);
   }
   bridge.watch(state=>{
    if(online!==lobby||!dialog.open)return;
    ui.text.pairStatus=state==='connected'?'Canal del hangar conectado. Esperando el canal de vuelo.':
     state==='other-tab'?'El canal de este dispositivo está en otra pestaña del hangar.':
     'Buscando la conexión directa con quien está jugando. Mantengan el mismo Wi-Fi.';
   });
  }catch(error){
   if(online!==lobby)return;
   if(lobby.reconnecting)resumeInBackground(room,session,lobby);
   else{stopOnline(false);finish(error.message,{open:true});}
  }
 }
 // A flight transport can end without ending the pilot's flight view.
 // Keep the per-browser lock through the rotation; only the lobby can
 // grant authority. A prepared snapshot alone is never permission to tick.
 function resumeInBackground(room,s=null,lostLobby=online){
  if(background?.room===room)return;
  cancelRecovery();
  const key=lostLobby?.key??nodeKey(room);
  const recovery={room,key,lease:lostLobby?.lease??crypto.randomUUID(),
   abort:new AbortController(),release:lostLobby?.release??s?.release,started:Date.now()};
  if(lostLobby)lostLobby.release=null;
  if(s)s.release=null;
  stopOnline(false);dispose({preservePresence:true});
  if(soloSave){soloSave();soloSave=null;}
  background=recovery;
  onTransition('Recuperando el vuelo…');
  draw('recovering','El relevo se está comprobando en segundo plano.');
  const current=()=>background===recovery;
  async function attempt(){
   if(!current())return;
   if(Date.now()>=(recovery.nextPresence??0)){
    recovery.nextPresence=Date.now()+12000;
    void signalHangar('inspect',room,{area:'flight',name:callsign},key).catch(()=>{});
   }
   const saved=saves.read(room),pending=replicas.read(room);
   try{
    const signal=()=>AbortSignal.any([recovery.abort.signal,AbortSignal.timeout(4500)]);
    let checkpoint=saved,lease=recovery.lease;
    if(pending&&(await lobbyCall('transfer-status',room,{key,lease:pending.lease},signal())).accepted){
     checkpoint=pending.checkpoint;lease=pending.lease;
    }
    if(!current())return;
    const started=performance.now();
    const decision=await lobbyCall('enter',room,{key,lease,hasCopy:!!checkpoint},signal());
    if(!current())return;
    if(decision.mode==='host'||decision.mode==='join'){
     const lobby={room,key,lease,abort:new AbortController(),host:decision.mode==='host',
      managed:true,shared:decision.mode==='join',reconnecting:decision.mode==='join',release:recovery.release,failures:0,
      deadline:started+Math.min(22000,Math.max(0,(decision.validForMs??0)-2000))};
     if(!lobby.host||performance.now()<lobby.deadline){
      online=lobby;background=null;
      if(!lobby.host){void connectGuest(room,lobby);return;}
      if(saves.write(room,checkpoint)&&resumeSolo(lobby,checkpoint,{preserve:true})){
       if(key!==lobbyKey('host',room))adoptHostKey(room);
       rememberHost(room);setStanding(room);replicas.remove(room);
       lobby.unregister=bridge.register('host',channel=>viaFlight(lobby,channel));
       draw('lobby','Sigues en el mismo servidor.');
       void hostPoll(lobby);return;
      }
      // Keep the lock and retry the exact same lease if local storage failed.
      lobby.release=null;stopOnline(false);background=recovery;
     }
    }
    if(decision.mode==='paused')onTransition('Entradas pausadas · esperando al otro piloto');
    if(decision.mode==='wait'&&!checkpoint)onTransition('Sin copia sincronizada · esperando al otro piloto');
   }catch(error){
    if(!current())return;
    if(error.code==='room-deleted'||error.code==='forbidden'){
     cancelRecovery();
     if(error.code==='room-deleted')deleted(room);
     draw('idle',error.message);ui.text.network='Jugar en red';onLeave(error.message);
     return;
    }
   }
   if(current())recoveryTimer=setTimeout(attempt,Date.now()-recovery.started<30000?1200:5000);
  }
  void attempt();
 }
 async function recover(room){
  cancelRecovery();
  const ticket=recoveryEpoch,end=Date.now()+38000;
  if(!dialog.open)dialog.showModal();
  draw('bookmark','Se perdió la conexión. Buscando una forma de continuar con tu copia…');
  async function attempt(){
   if(ticket!==recoveryEpoch||session||online)return;
   // A graceful handoff may already have committed. Verify its receipt
   // before claiming an expired lease with an older periodic copy.
   if(replicas.read(room)){
    await probePromotion(room,0);
    if(soloSave||ticket!==recoveryEpoch)return;
   }
   try{
    const {active,deleted:removed}=await lobbyCall('presence',room);
    if(ticket!==recoveryEpoch||session||online)return;
    if(removed){deleted(room);return;}
    if(!active&&await enterRoom(room,{quiet:true}))return;
   }catch{}
   if(ticket!==recoveryEpoch)return;
   if(Date.now()<end)recoveryTimer=setTimeout(()=>void attempt(),1800);
   else{
    showLinked();ui.text.pairStatus='El servidor aún no está disponible. Usa «Entrar o retomar» para intentarlo de nuevo.';
   }
  }
  void attempt();
 }
 async function decideOnline(accept){
  const lobby=online,attempt=lobby?.pending;
  if(!lobby?.host||!attempt)return;
  lobby.pending=null;draw('lobby',accept?'Preparando la invitación…':'Solicitud rechazada.');
  try{await onlineCall(lobby,'decide',{attempt,accept});}
  catch(error){if(online===lobby)ui.text.pairStatus=error.message;}
 }
 async function decideHangarAdmission(accept){
  const lobby=online,current=lobby?.admission;
  if(!lobby?.host||!current||lobby.admissionBusy)return;
  lobby.admissionBusy=true;
  ui.disabled.pairAccept=true;ui.disabled.pairReject=true;
  try{
   await signalHangar('decide',lobby.room,{request:current.id,accept},lobby.key);
   if(online===lobby){
    lobby.admission=null;draw('lobby',accept?'Piloto autorizado. Puede entrar desde su hangar.':'Solicitud rechazada.');
   }
  }catch(error){
   if(online===lobby){
    lobby.admission=null;draw('lobby',error.message);
   }
  }finally{lobby.admissionBusy=false;ui.disabled.pairAccept=false;ui.disabled.pairReject=false;}
 }
 function observeHangar(lobby){
  if(lobby.hangarBusy||Date.now()<(lobby.nextHangar??0))return;
  lobby.hangarBusy=true;lobby.nextHangar=Date.now()+5500;
  void signalHangar('inspect',lobby.room,{area:'flight',name:callsign},lobby.key).then(({incoming})=>{
   if(online!==lobby||session?.playing||lobby.admissionBusy)return;
   if(incoming&&lobby.admission?.id!==incoming.id&&!lobby.pending){
    lobby.admission=incoming;draw('approve');
    if(!dialog.open)dialog.showModal();
    queueMicrotask(()=>{by('pairAccept').focus();});
   }else if(!incoming&&lobby.admission){
    lobby.admission=null;if(!lobby.pending)draw('lobby','La solicitud ya se resolvió o venció.');
   }
  }).catch(()=>{}).finally(()=>{lobby.hangarBusy=false;});
 }
 async function hostPoll(lobby){
  if(online!==lobby)return;
  try{
   const started=performance.now();
   if(!owns(lobby))throw Object.assign(Error('Venció el permiso temporal.'),{code:'lease'});
   const {request}=await onlineCall(lobby,'heartbeat');
   if(online!==lobby)return;
   lobby.deadline=started+22000;
   lobby.failures=0;observeHangar(lobby);
   if(onWire(lobby.room)){nextPoll(lobby,hostPoll);return;}
   if(!session?.playing&&request?.status==='pending'&&!lobby.admission&&lobby.pending!==request.attempt){
    lobby.pending=request.attempt;
    draw('approve');
    if(!dialog.open)dialog.showModal();
    queueMicrotask(()=>{by('pairAccept').focus();});
   }
   if(!session&&request?.status==='approved'){
    const s=begin(true,crypto.randomUUID());
    s.auto=request.attempt;s.matchId=lobby.room;s.checkpoint=saves.read(lobby.room);
    draw('lobby','Preparando una invitación nueva…');
    try{
     const offer=await localCode(s.peer,'offer',s.room,s.abort.signal,s.matchId);
     if(online===lobby&&session===s){
      await onlineCall(lobby,'offer',{attempt:s.auto,code:offer});
      if(online===lobby&&session===s){
       ui.text.pairStatus='Invitación preparada. Esperando al invitado.';
       wait(s,40000);
      }
     }
    }catch(error){
     if(online===lobby&&session===s){
      finish(error.message,{open:true});
     }
    }
   }else if(session?.auto===request?.attempt&&request?.status==='answered'&&request.answer){
    if(!session.applying)await acceptResponse(session,decodeCode(request.answer,'answer',session.room));
   }else if(session?.auto&&!session.playing&&request?.attempt!==session.auto){
    dispose();draw('lobby','Llegó una solicitud nueva.');
   }
  }catch(error){
   if(online!==lobby)return;
   if(error.code==='room-deleted'){
    deleted(lobby.room);
    finish(error.message,{open:true,closeOnline:true});return;
   }
   if(error.code==='lease'||!owns(lobby)){
    if(onWire(lobby.room)){resumeInBackground(lobby.room,session,lobby);return;}
    const s=session;stopOnline(false);
    if(s)disconnected(s,error.message);
    else{stopSolo(error.message);if(saves.read(lobby.room))void recover(lobby.room);else finish(error.message,{open:true});}
    return;
   }
  }
  nextPoll(lobby,hostPoll);
 }
 async function probePromotion(room,until,fallback=false){
  if(!room||checking)return;
  clearTimeout(probeTimer);checking=true;
  let promoted=false,hasReceipt=false;
  try{
   const staged=replicas.read(room);
   if(staged){
    const key=nodeKey(room);
    const {accepted}=await lobbyCall('transfer-status',room,{key,lease:staged.lease});
    if(accepted){
     hasReceipt=true;
     if(!saves.write(room,staged.checkpoint))throw Error('No se pudo guardar el relevo.');
     await hostOnline({id:room,...staged.checkpoint},staged.lease,key);
     promoted=Boolean(soloSave);
     if(promoted)replicas.remove(room);
    }
   }
  }catch{if(dialog.open)ui.text.pairStatus='No se pudo confirmar el mando. Puedes reabrir el enlace y volver a intentar.';}
  finally{checking=false;}
  if(promoted)return;
  if(Date.now()<until)probeTimer=setTimeout(()=>void probePromotion(room,until),1200);
  else if(fallback&&!hasReceipt)await enterRoom(room);
 }
 async function joinOnline(room,auto=false){
  if(!room||typeof RTCPeerConnection!=='function')return;
  stopOnline(false);dispose();draw('guest-wait');
  let lobby;
  try{
   lobby={host:false,managed:true,matchId:room,room,key:nodeKey(room),attempt:crypto.randomUUID(),abort:new AbortController(),until:Date.now()+90000,failures:0};
   online=lobby;
   if(!await lockMatch(lobby))throw Error('Ese servidor está abierto en otra pestaña.');
   if(online!==lobby)return;
   await onlineCall(lobby,'request');
   if(online===lobby){setStanding(room);await guestPoll(lobby);}
  }catch(error){
   if(online!==lobby&&lobby)return;
   stopOnline(false);if(error.code==='room-deleted')deleted(room);else showLinked();ui.text.pairStatus=error.code==='offline'&&auto?'El anfitrión todavía no abrió la sala.':error.message;
  }
 }
 async function guestPoll(lobby){
  if(online!==lobby)return;
  try{
   const data=await onlineCall(lobby,'guest-status');
   if(online!==lobby)return;
   lobby.failures=0;
   if(Date.now()>=lobby.until||data.status==='rejected'){finish(data.status==='rejected'?'No se aceptó esta solicitud.':'No se completó la conexión. Vuelve a intentarlo.',{open:true});return;}
   if(data.status==='offered'&&!session){
    const code=decodeCode(data.offer,'offer');
    if(code.match!==lobby.room)throw Error('La invitación pertenece a otra sala.');
    const s=begin(false,code.room);s.auto=lobby.attempt;s.matchId=lobby.room;
    await s.peer.setRemoteDescription({type:'offer',sdp:code.sdp});
    if(online!==lobby||session!==s)return;
    const answer=await localCode(s.peer,'answer',s.room,s.abort.signal,s.matchId);
    if(online!==lobby||session!==s)return;
    await onlineCall(lobby,'answer',{code:answer});
   }
   if(online===lobby)ui.text.pairStatus=data.status==='pending'?'Solicitud enviada. El anfitrión debe aceptarla.':'Conectando directamente con el anfitrión…';
  }catch(error){
   if(online!==lobby)return;
   if(error.code==='room-deleted'){deleted(lobby.room);finish(error.message,{open:true});return;}
   if(error.code==='offline'||error.code==='attempt'||session||++lobby.failures>=3){
    finish(error.message,{open:true});return;
   }
  }
  nextPoll(lobby,guestPoll);
 }
 draw('idle');
 if(initial.answer){void forward(initial.answer);}
 else if(initial.offer){
  draw('join');input.value=initial.offer;
  try{decodeCode(initial.offer,'offer');}
  catch(error){ui.text.pairStatus=error.message;}
  dialog.showModal();
 }else if(linkedMatch){
  recent.remember(linkedMatch);showLinked();
  if(bridge&&initial.autoJoin){
   const enter=replicas.read(linkedMatch)?probePromotion(linkedMatch,0,true):enterRoom(linkedMatch);
   void enter.finally(()=>{
    // No intermediate bookmark dialog for a successful embedded launch.
    // Keep it available for genuine admission/connection errors.
    const blocked=!online&&!soloSave&&!background;
    if(blocked&&!dialog.open)dialog.showModal();
    if(!blocked&&!soloSave&&!session?.playing)bridge.note?.('Sincronizando tu nave con el servidor…');
    onInitial({blocked});
   });
  }else{
   dialog.showModal();
   if(replicas.read(linkedMatch))void probePromotion(linkedMatch,0,true);
   else if(initial.autoJoin||saves.read(linkedMatch)?.managed||knownHost(linkedMatch)||knownGuest(linkedMatch))void enterRoom(linkedMatch);
  }
 }
 else if(initial.create){dialog.showModal();void hostOnline();}
 return {leave:()=>exit.onclick(),close(){cancelRecovery();clearTimeout(probeTimer);forwardAbort?.abort();soloSave?.();dispose();stopOnline(true);}};
}
