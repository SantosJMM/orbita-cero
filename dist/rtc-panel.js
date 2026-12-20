import {CHANNEL,decodeCode,localCode} from './rtc-peer.js?v=4';

import {invitationLink,matchStore,matchLock,scanMatchSaves,deleteMatchSaves} from './match-save.js?v=4';

import {matchLink,recentMatches,listenReply,forwardReply,parseMatchLink as parseLink} from './match-links.js?v=3';
import {lobbyCall,lobbyKey,knownGuest,rememberGuest,knownHost,rememberHost} from './lobby-client.js?v=2';
import {sectorFor,allPilots} from './world.js?v=2';

export function pairPanel({onPlay,onLeave,initial={}}){
 const by=id=>document.getElementById(id);
 const dialog=by('pairDialog'),status=by('pairStatus'),output=by('pairOutput'),entry=by('pairEntry');
 const choose=by('pairChoices'),instructions=by('pairInstructions'),out=by('pairCode'),input=by('pairInput');
 const submit=by('pairSubmit'),copy=by('pairCopy'),exit=by('pairExit'),toggle=by('network');
 let session=null,online=null;
 let storage;
 try{storage=localStorage;}catch{}
 const saves=matchStore(storage),recent=recentMatches(storage);
 const stable=by('pairStable'),approve=by('pairApprove'),answerLink=by('pairReplyLink');
 const requestButton=by('pairOnlineGuest'),manualHost=by('pairManualHost');
 const cleanup=by('pairCleanup'),confirm=by('pairCleanupConfirm'),clear=by('pairCleanupCommit');
 let deletionPlan=null,deleting=false,recentPlan=null;
 const recentSection=by('pairRecentSection'),recentList=by('pairRecent');
 const cleanRecent=by('pairRecentCleanup'),recentConfirm=by('pairRecentConfirm');
 function closeRecentConfirm(){
  recentPlan=null;recentConfirm.hidden=true;cleanRecent.hidden=false;
 }
 let linkedMatch=initial.id??null,temporaryCode='',forwardAbort=null;
 const short=id=>id.slice(0,8);
 async function copyText(value,message){
  if(!value)return;
  try{await navigator.clipboard.writeText(value);status.textContent=message;}
  catch{output.hidden=false;out.value=value;out.focus();out.select();status.textContent='Copia el texto seleccionado.';}
 }
 function showLinked(){
  const record=linkedMatch&&saves.read(linkedMatch);
  if(record||knownHost(linkedMatch)){
   draw('idle','Sala '+short(linkedMatch)+(record?' · Puedes retomar el guardado en este navegador.':' · Puedes volver a abrir tu sala desde este navegador.'));
   by('pairResumeLinked').hidden=false;
  }else{
   draw('bookmark','Sala '+short(linkedMatch)+' · Este enlace no indica si el anfitrión está activo.');
  }
 }
 const savedList=by('pairSaved'),savedSection=by('pairSavedSection'),link=by('pairLink');
 const date=new Intl.DateTimeFormat(undefined,{dateStyle:'short',timeStyle:'short'});
 function listMatches(){
  const records=saves.list();
  savedSection.hidden=!records.length;
  savedList.replaceChildren(...records.map((record,index)=>{
   const b=document.createElement('button');
   b.type='button';b.textContent=(index===0?'Retomar última partida':'Retomar partida')+' · '+date.format(record.at)+' · '+Object.keys(allPilots(record.state)).map(id=>'S'+String(sectorFor(record.state,id)).padStart(2,'0')).sort().join(' / ')
    +' · Núcleos: '+Object.values(record.state.sectors).reduce((total,s)=>total+s.deliveries,0);
   b.onclick=()=>hostOnline(record);
   const copy=document.createElement('button');
   copy.type='button';copy.textContent='Copiar enlace de sala '+short(record.id);
   copy.onclick=()=>{linkedMatch=record.id;recent.remember(record.id);return copyText(matchLink(location.href,record.id),'Enlace permanente copiado.');};
   const row=document.createElement('div');row.append(b,copy);return row;
  }));
  const known=new Set(records.map(r=>r.id));
  const history=recent.list(),links=history.filter(r=>!known.has(r.id));
  recentSection.hidden=!history.length;
  by('pairRecentEmpty').hidden=links.length!==0;
  recentList.replaceChildren(...links.map(r=>{
   const a=document.createElement('a');a.href=matchLink(location.href,r.id);
   a.textContent='Sala '+short(r.id)+' · Necesita invitación nueva';
   return a;
  }));
 }
 function saveStatus(ok){
  if(!session?.host||ok===session.saved)return;
  session.saved=ok;
  if(session.playing)status.textContent=ok?'Progreso guardado en este navegador.':'No se pudo guardar en este navegador. Revisa el espacio o el modo privado.';
 }
 function draw(step,message){
  const visible=(element,on)=>{element.hidden=!on;};
  choose.hidden=!['idle','join','bookmark'].includes(step);
  by('pairResumeLinked').hidden=true;
  approve.hidden=step!=='approve';
  cleanup.hidden=step!=='idle'||!scanMatchSaves(storage).length;
  confirm.hidden=step!=='cleanup';
  if(step==='cleanup')exit.hidden=true;else exit.hidden=false;
  requestButton.hidden=step!=='bookmark';
  manualHost.hidden=step!=='idle';
  by('pairHost').hidden=step==='bookmark';
  by('pairGuest').hidden=step==='idle'?false:step==='join';
  stable.hidden=!((['offer','answer','active'].includes(step)&&session?.matchId)||(['bookmark','idle','lobby','guest-wait'].includes(step)&&linkedMatch));
  answerLink.hidden=step!=='answer'||!session?.matchId;
  if(step==='idle'||step==='bookmark')listMatches();else{savedSection.hidden=true;recentSection.hidden=true;closeRecentConfirm();}
  link.hidden=step!=='offer';
  visible(output,['offer','answer','handoff-missing'].includes(step));
  visible(entry,['join','offer'].includes(step));
  submit.disabled=step==='working';
  submit.textContent=step==='offer'?'Conectar al invitado':initial.offer?'Solicitar unirme':'Generar respuesta';
  by('pairInputLabel').textContent=step==='offer'?'Código de respuesta del invitado':'Código de invitación del anfitrión';
  by('pairOutputLabel').textContent=step==='offer'?'Invitación para el invitado':'Respuesta para el anfitrión';
  instructions.textContent=({
   idle:'Cualquier dispositivo puede ser anfitrión. Conecta los dos al mismo Wi-Fi y deja abierta la pestaña que hospeda la partida.',
   join:'Pega la invitación del anfitrión. Si abriste el enlace de invitación, ya está listo para generar la respuesta.',
   working:'Preparando la conexión local…',
   offer:'Comparte el enlace de invitación (o el código). Pega aquí la respuesta del invitado.',
   answer:'Envía el enlace de respuesta al anfitrión. Déjalo abrir en el mismo navegador que tiene la partida. Mantén abierta esta página.',
   approve:online?.host?'Un invitado solicitó entrar. Si aceptas y conecta, ese navegador podrá volver a entrar a esta sala sin otra aprobación.':'Llegó una solicitud para unirse. Acepta solo si reconoces el enlace que acabas de abrir.',
   bookmark:'Este es el enlace permanente de la sala. Si el anfitrión la abrió con reconexión, puedes solicitar unirte aquí.',
   lobby:'La sala está abierta. Comparte el enlace permanente y deja esta pestaña abierta.',
   'guest-wait':'Esperando que el anfitrión prepare la conexión…',
   'handoff':'Entregando la solicitud a la pestaña anfitriona de este navegador…',
   'handoff-ok':'Vuelve a la pestaña anfitriona. Allí puedes aceptar o rechazar al invitado.',
   'handoff-missing':'No se entregó la solicitud. Puedes copiar la respuesta y pegarla en la pestaña anfitriona.',
   waiting:'Conectando los dos dispositivos…',
   active:'La partida está conectada. Mantén abierta la pestaña del anfitrión.',
  })[step]??'';
  status.textContent=message??(step==='active'&&session?.host&&session.saved!==undefined?(session.saved?'Progreso guardado en este navegador.':'No se pudo guardar en este navegador.'):'');
  exit.textContent=step==='active'?(session?.host?'Guardar y salir':'Salir de la partida'):['idle','bookmark','handoff-ok','handoff-missing'].includes(step)?'Cerrar':'Cancelar';
 }
 cleanRecent.onclick=()=>{
  recentPlan=recent.list();
  if(!recentPlan.length){listMatches();return;}
  cleanRecent.hidden=true;recentConfirm.hidden=false;
  const n=recentPlan.length;
  by('pairRecentDetails').textContent='Se olvidarán '+n+(n===1?' sala reciente':' salas recientes')+' de este navegador. Tus partidas guardadas y sus enlaces siguen funcionando.';
  by('pairRecentCancel').focus();
 };
 by('pairRecentCancel').onclick=()=>{closeRecentConfirm();cleanRecent.focus();};
 by('pairRecentForget').onclick=()=>{
  if(!recentPlan)return;
  const result=recent.clearReviewed(recentPlan);
  closeRecentConfirm();listMatches();
  status.textContent=!result.ok?'No se pudo limpiar la lista.':result.cleared===0?'No quedaban salas de la lista anterior.':
    result.cleared===1?'Se olvidó una sala reciente.':'Se olvidaron '+result.cleared+' salas recientes.';
  (recentSection.hidden?exit:cleanRecent).focus();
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
  by('pairCleanupSummary').textContent='Se borrarán '+matches(deletionPlan.length)+' de este navegador ('+localSize(deletionPlan.reduce((n,e)=>n+e.bytes,0))+' aprox.). No podrás recuperarlas.';
  clear.textContent='Borrar '+matches(deletionPlan.length);
  by('pairCleanupCancel').focus();
 };
 by('pairCleanupCancel').onclick=()=>{
  if(deleting)return;
  deletionPlan=null;draw('idle');cleanup.focus();
 };
 clear.onclick=async()=>{
  if(!deletionPlan||deleting||session||online)return;
  deleting=true;clear.disabled=true;by('pairCleanupCancel').disabled=true;
  const outcome=await deleteMatchSaves(storage,deletionPlan,navigator.locks);
  deleting=false;clear.disabled=false;by('pairCleanupCancel').disabled=false;deletionPlan=null;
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
  (cleanup.hidden?exit:cleanup).focus();
 };
 function dispose(){
  const old=session;if(!old)return null;
  old.beforeClose?.();session=null;old.stopListening?.();
  clearTimeout(old.timer);old.abort.abort();old.peer.close();old.release?.();
  out.value='';input.value='';
  return old;
 }
 function finish(message,{open=false,closeOnline=false}={}){
  forwardAbort?.abort();forwardAbort=null;temporaryCode='';
  const old=dispose();
  if(closeOnline)stopOnline(true);
  if(old?.playing)onLeave(message);
  const saved=old?.host&&old.playing?(old.saved?' Partida guardada en este navegador.':' No se pudo confirmar el guardado.'):'';
  if(online?.host){
   if(old?.auto&&!old.playing)void onlineCall(online,'retry',{attempt:old.auto}).catch(()=>{});
   online.pending=null;
   draw('lobby',(message+saved+' Compartiendo la sala para que el invitado pueda volver.').trim());
   toggle.textContent='Sala abierta';
  }else{
   if(online)stopOnline(false);
   if(linkedMatch){showLinked();if(message)status.textContent=(message+saved).trim();}
   else draw('idle',(message+saved).trim());
   toggle.textContent='Jugar en red';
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
 function bind(s,channel){
  if(session!==s||s.channel||channel.label!==CHANNEL){channel.close();return;}
  s.channel=channel;
  const open=()=>{
   if(session!==s||s.playing)return;
   clearTimeout(s.timer);s.playing=true;s.stopListening?.();s.stopListening=null;
   if(s.matchId)recent.remember(s.matchId);
   if(s.auto&&online?.room===s.matchId){
    if(s.host)void onlineCall(online,'complete',{attempt:s.auto}).catch(()=>{});
    else{rememberGuest(s.matchId);stopOnline(false);}
   }
   out.value='';input.value='';draw('active');
   toggle.textContent='Partida en red';
   s.beforeClose=onPlay({host:s.host,channel,checkpoint:s.checkpoint??null,
    onSave:s.host?(data=>{const ok=saves.write(s.matchId,data);saveStatus(ok);return ok;}):null,
    onEnd:message=>{if(session===s)finish(message,{open:true});},
   });
   if(dialog.open)dialog.close();
  };
  channel.addEventListener('open',open,{once:true});
  channel.addEventListener('close',()=>{if(session===s)finish('Se cerró la conexión con el otro dispositivo.',{open:s.playing});},{once:true});
  if(channel.readyState==='open')open();
 }
 function begin(host,room){
  dispose();
  const peer=new RTCPeerConnection({iceServers:[]});
  const s={peer,host,room,abort:new AbortController(),playing:false};
  session=s;
  peer.addEventListener('connectionstatechange',()=>{
   if(session!==s)return;
   if(['failed','closed'].includes(peer.connectionState))finish('No hay conexión directa. Comprueba el Wi-Fi y que la red permita conectar ambos equipos.',{open:s.playing});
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
   s.offerCode=code;out.value=code;draw('offer');link.focus();
   if('BroadcastChannel' in window){
    try{s.stopListening=listenReply(s.room,(reply,id)=>{
     if(session!==s||s.playing||s.applying||(reply.match&&reply.match!==s.matchId))return 'busy';
     if(s.rejected?.has(id))return 'busy';
     if(s.pending)return s.pending.id===id?'received':'busy';
     s.pending={reply,id};
     draw('approve');
     if(!dialog.open)dialog.showModal();
     by('pairAccept').focus();
     return 'received';
    });}catch{}
   }
  }catch(error){if(s)fail(error,s);else finish('No se pudo crear la sala en este navegador.');}
 }
 by('pairHost').onclick=()=>hostOnline();
 manualHost.onclick=()=>{const record=linkedMatch&&saves.read(linkedMatch);const last=saves.list()[0];create(record||last||null);};
 requestButton.onclick=()=>joinOnline(linkedMatch);
 by('pairGuest').onclick=()=>{if(typeof RTCPeerConnection==='function'){draw('join');input.focus();}};
 by('pairResumeLinked').onclick=()=>{const record=saves.read(linkedMatch);if(record||knownHost(linkedMatch))hostOnline(record??{id:linkedMatch});};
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
 by('pairAccept').onclick=()=>{if(online?.pending){void decideOnline(true);return;}if(session?.pending)acceptResponse(session,session.pending.reply);};
 by('pairReject').onclick=()=>{
  if(online?.pending){void decideOnline(false);return;}
  const s=session;if(!s?.pending)return;
  (s.rejected??=new Set()).add(s.pending.id);s.pending=null;
  draw('offer','Solicitud rechazada. La partida sigue esperando una respuesta.');
 };
 by('pairForm').onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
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
  }catch(error){status.textContent=error.message;input.focus();return;}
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
   (s.matchId?answerLink:copy).focus();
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
 exit.onclick=()=>{
  const active=Boolean(session?.playing);
  finish(active?'Saliste de la partida en red.':'',{closeOnline:true});
  if(!active)dialog.close();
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
  online=null;clearTimeout(lobby.timer);lobby.abort.abort();
  if(!close&&lobby.host&&session?.playing&&lobby.release)session.release=lobby.release;
  else lobby.release?.();
  if(close&&lobby.host)void lobbyCall('close',lobby.room,{key:lobby.key,lease:lobby.lease},undefined,{keepalive:true}).catch(()=>{});
 }
 function nextPoll(lobby,fn){
  if(online===lobby)lobby.timer=setTimeout(()=>void fn(lobby),2200);
 }
 function setStanding(id){
  linkedMatch=id;recent.remember(id);
  history.replaceState(null,'',matchLink(location.href,id));
 }
 async function hostOnline(saved=null){
  if(typeof RTCPeerConnection!=='function')return;
  stopOnline(true);dispose();draw('working');
  const room=saved?.id??crypto.randomUUID();
  try{
   const lobby={host:true,managed:true,room,key:lobbyKey('host',room),lease:crypto.randomUUID(),abort:new AbortController(),failures:0};
   online=lobby;
   if(!await lockMatch(lobby)){
    if(online===lobby){stopOnline(false);draw('idle','Esa partida está abierta en otra pestaña.');}
    return;
   }
   if(online!==lobby)return;
   await onlineCall(lobby,'open');
   if(online!==lobby)return;
   rememberHost(room);setStanding(room);draw('lobby');toggle.textContent='Sala abierta';stable.focus();
   await hostPoll(lobby);
  }catch(error){
   stopOnline(false);draw('idle',error.message+' Puedes usar «Conexión manual» como respaldo.');
  }
 }
 async function decideOnline(accept){
  const lobby=online,attempt=lobby?.pending;
  if(!lobby?.host||!attempt)return;
  lobby.pending=null;draw('lobby',accept?'Preparando la invitación…':'Solicitud rechazada.');
  try{await onlineCall(lobby,'decide',{attempt,accept});}
  catch(error){if(online===lobby)status.textContent=error.message;}
 }
 async function hostPoll(lobby){
  if(online!==lobby)return;
  try{
   const {request}=await onlineCall(lobby,'heartbeat');
   if(online!==lobby)return;
   lobby.failures=0;
   if(!session?.playing&&request?.status==='pending'&&lobby.pending!==request.attempt){
    lobby.pending=request.attempt;
    draw('approve');
    if(!dialog.open)dialog.showModal();
    by('pairAccept').focus();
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
       status.textContent='Invitación preparada. Esperando al invitado.';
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
   if(error.code==='lease'||++lobby.failures>=4){stopOnline(false);if(!session?.playing)finish(error.message,{open:true});return;}
  }
  nextPoll(lobby,hostPoll);
 }
 async function joinOnline(room,auto=false){
  if(!room||typeof RTCPeerConnection!=='function')return;
  stopOnline(false);dispose();draw('guest-wait');
  let lobby;
  try{
   lobby={host:false,room,key:lobbyKey('guest',room),attempt:crypto.randomUUID(),abort:new AbortController(),until:Date.now()+90000,failures:0};
   online=lobby;
   await onlineCall(lobby,'request');
   if(online===lobby){setStanding(room);await guestPoll(lobby);}
  }catch(error){
   if(online!==lobby&&lobby)return;
   stopOnline(false);showLinked();status.textContent=error.code==='offline'&&auto?'El anfitrión todavía no abrió la sala.':error.message;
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
   if(online===lobby)status.textContent=data.status==='pending'?'Solicitud enviada. El anfitrión debe aceptarla.':'Conectando directamente con el anfitrión…';
  }catch(error){
   if(online!==lobby)return;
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
  catch(error){status.textContent=error.message;}
  dialog.showModal();
 }else if(linkedMatch){
  recent.remember(linkedMatch);showLinked();dialog.showModal();
  if(!saves.read(linkedMatch)&&!knownHost(linkedMatch)&&knownGuest(linkedMatch))void joinOnline(linkedMatch,true);
 }
 return {close(){forwardAbort?.abort();dispose();stopOnline(true);}};
}
