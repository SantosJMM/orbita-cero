import {mountCellsView} from '../ui/cells-view.mjs?v=1';
import {DEFAULT_SHIP,DEFAULT_WEAPON,SHIP_PROFILES,WEAPONS,isWeapon} from './ships/loadout.mjs?v=82';
import {flightRecovery,recoveryRef,recoveryURL} from './recovery.mjs?v=2-v64';
import {cellInvite,cellRelay} from './cells-relay.mjs?v=84';
import {cellPeer} from './cells-peer.mjs?v=2-v45';
import {createCellNode,P01,P03} from './cells-node.mjs?v=84';
import {fresh} from '../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../lab-geometry.js?v=2-v40';

export {P01};
export function connectNativeCells({by,onState,playable=false,callsign=null,onPilot=()=>{}}){
 const dialog=by('cellDialog'),input=by('cellCodeIn'),output=by('cellCodeOut');
 const {model:ui}=mountCellsView(document);
 const preview=fresh(LAB_SECTOR);
 Object.assign(preview.drone,{hp:0,back:Infinity});
 preview.pilots[P01]={slot:'a',x:1365,y:582,a:0,hp:100,life:1,x2:null,y2:null};
 let node=null,side=null,session=null,busy=false,closed=false,wasReady=false,wasFlying=false,leaving=false;
 const invite=playable?cellInvite(location.href):null,recovery=playable?recoveryRef(location.href):null;
 let store;try{store=flightRecovery(localStorage);}catch{store=flightRecovery(null);}
 const recovered=recovery?store.get(recovery.id,recovery.role):null;
 let instance=recovered?.instance??crypto.randomUUID();
 let lastSaved=0,request=null;

 let notice='',path='internet';
 const text=(id,value)=>{ui.text[id]=value;};
 if(playable){
  ui.text.cellLiveTitle='Vuelo por Celdas';
  ui.text.cellPairTitle='Invitación a Celdas';
  ui.hidden.cellStart=true;
  ui.text.cellPairOpen='Invitación';
  ui.hidden.cellOnlineSetup=false;ui.hidden.cellManualSetup=true;
  const home=by('cellHome'),exit=by('cellLeaveFlight');
  ui.hidden.cellHome=true;ui.hidden.cellLeaveFlight=false;
  exit.onclick=async()=>{
   if(leaving)return;
   leaving=true;ui.disabled.cellLeaveFlight=true;ui.text.cellLeaveFlight='Volviendo al hangar…';
   text('cellLabStatus','Guardando tu plaza y cediendo el mando…');
   let timer;
   try{
    await Promise.race([close(),new Promise(resolve=>{timer=setTimeout(resolve,900);})]);
   }finally{
    clearTimeout(timer);
    location.assign(home.href);
   }
  };
  home.href='./';
  for(const key of ['cellDropAtCommit','cellDisconnect','cellResend','cellRetries'])ui.hidden[key]=true;
  if(invite){
   ui.hidden.cellCreateLink=true;ui.hidden.cellJoinArmed=false;
   ui.text.cellOnlineHelp='Elige tu arma antes de entrar al vuelo invitado.';
  }
  if(recovery)ui.hidden.cellFitting=true;
  const select=by('cellWeapon'),pilot=SHIP_PROFILES[DEFAULT_SHIP];
  for(const [id,weapon] of Object.entries(WEAPONS))select.append(new Option(weapon.name,id));
  let previous;try{previous=localStorage.getItem('orbita.cells.weapon');}catch{}
  select.value=isWeapon(previous)?previous:DEFAULT_WEAPON;
  text('cellHullInfo',pilot.name+' · '+pilot.role+' · Casco '+pilot.hull+' · Escudo azul '+pilot.shield+' · '+pilot.weaponSlots+' ranura de arma');
  function updateWeapon(){
   const w=WEAPONS[select.value];
   text('cellWeaponInfo',w.damage+' de daño · '+(w.cycle/1000).toLocaleString('es')+' s entre disparos');
  }
  select.onchange=()=>{try{localStorage.setItem('orbita.cells.weapon',select.value);}catch{}updateWeapon();};
  updateWeapon();
  ui.text.cellLabStatus='Sin conexión';
  ui.hidden.cellFlightHint=false;
  ui.text.cellFlightHint='Elige tu equipamiento e inicia el vuelo. La invitación es opcional.';
 }
 const hooks={
  checkpoint(seat){
   if(!node)return true;
   const ok=store.save({v:1,instance,node:node.save(),seat,savedAt:Date.now()});
   if(ok){
    lastSaved=Date.now();
    const address=recoveryURL(location.href,seat.id,seat.role);
    if(address!==location.href)history.replaceState(null,'',address);
   }
   return ok;
  },
  onAdmission(pending){
   if(request?.id===pending?.id)return;
   request=pending;ui.hidden.cellAdmission=!pending;
   if(pending)text('cellAdmissionText','Una cuenta autorizada por el sitio solicita entrar (…'+pending.accountHint+').');
  },
  onOpen(send){node?.attach(send);ui.text.cellPairStatus='Canal abierto. Esperando al otro piloto…';},
  onMessage(m){
   node?.receive(m);
   // Data-channel callbacks still arrive between timer ticks. Let them
   // advance the simulation when the other window is not being rendered.
   if(playable&&node)pulse();
  },
  onClose(){node?.detach();if(!busy)ui.text.cellPairStatus='Canal cerrado. Reintentando conexión…';},
  onPath(next){path=next;},
  onStatus(message){notice=message;ui.text.cellPairStatus=message;},
  onExpired({id,role,message}){
   store.remove(id,role);
   node=null;session=null;side=null;wasReady=false;wasFlying=false;path='internet';request=null;
   instance=crypto.randomUUID();notice=message;
   history.replaceState(null,'',location.pathname+location.search);
   ui.hidden.cellCreateLink=false;ui.disabled.cellCreateLink=false;
   ui.hidden.cellInviteBox=true;by('cellInviteLink').value='';
   ui.hidden.cellFitting=false;ui.hidden.cellJoinArmed=true;
   ui.hidden.cellAdmission=true;
   text('cellLabStatus','Vuelo vencido');text('cellLabNode','Sin vuelo activo');
   text('cellAuthority','');text('cellEvents','');
   text('cellFlightHint','Crea un vuelo nuevo para volver a la cabina.');
   text('cellOnlineHelp','Inicia un vuelo y comparte su enlace cuando quieras.');
   ui.text.cellPairStatus=message;
   renderRecovery();
   onPilot(P01);onState({sectors:{1:preview,2:fresh(2)},transits:0},false);
   if(!dialog.open)dialog.showModal();
  },
 };
 const peer=playable?cellRelay({...hooks,authority:{startSolo:true,canContinue:()=>node?.canContinue()??false,receive:v=>node?.authority(v)}}):cellPeer(hooks);
 function newNode(role,match,saved=null){
  if(node){
   if(side!==role||session!==match)throw Error('Esta pestaña ya pertenece a otra prueba. Recarga ambos vuelos para una nueva.');
   return;
  }
  side=role;session=match;
  if(playable)onPilot(side==='A'?P01:P03);
  const weapon=by('cellWeapon').value;
  const loadout=playable?{profile:DEFAULT_SHIP,weapon:isWeapon(weapon)?weapon:DEFAULT_WEAPON}:null;
  if(playable){ui.hidden.cellFitting=true;ui.hidden.cellJoinArmed=true;}
  node=createCellNode({side,session,instance,playable,managed:playable,combat:playable,callsign,loadout,restore:saved,onCut:()=>playable?peer.pause():peer.close()});
 }
 function sync(){
  const s=node?.inspect();
  if(!s)return;
  text('cellLabNode',playable?s.roles[s.side==='A'?P01:P03].label:(s.side==='A'?'P02 · Simulador A':'P03 · Simulador B'));
  const connected=playable?(path==='rtc'?'WebRTC directo':path==='local'?'Conexión local entre pestañas':'Respaldo por Internet'):'WebRTC conectado';
  text('cellLabStatus',s.solo?.side===s.side&&s.leaseOK&&s.peerPresent===false?'Vuelo en solitario · mantienes el control':!s.compatible?'Versiones distintas. Recarga ambos navegadores.':s.ready?(s.latency===null?connected:connected+' · ida y vuelta '+s.latency+' ms'):
   s.connected?'Identificando al otro nodo…':playable?(notice||'Esperando al otro piloto…'):'Sin enlace WebRTC');
  if(playable&&s.ready&&s.side==='A'&&!s.run)node.begin();
  const ownCell=s.solo?.side??(playable&&s.side==='B'?s.guest.owner:s.current);
  const ownership=ownCell?'Mando: '+ownCell:'Mando en tránsito';
  text('cellAuthority',playable?ownership:ownership+' · '+s.hits+(s.hits===1?' impacto':' impactos'));
  if(playable)text('cellFlightHint',!s.leaseOK&&s.run?'Simulación en pausa. Esperando al sitio.':s.solo?
   (s.solo.side===s.side?'Tu navegador simula ambas celdas.':'El otro navegador simula ambas celdas; tú sigues pilotando.'):
   !s.ready?'Preparando el vuelo. Podrás invitar a otro piloto después.':!s.run
   ?(s.side==='A'?'Abriendo el vuelo…':'Esperando que A inicie el vuelo.')
   :!ownCell||(s.side==='A'&&['transit','preparing'].includes(s.stage))?'Cambiando de celda. Se conserva tu rumbo.'
   :ownCell==='A'?'Celda A · Cruza el borde hacia la derecha para entrar en B.':'Celda B · Cruza el borde hacia la izquierda para entrar en A.');
  text('cellRetries','Reenvíos descartados aquí: '+s.duplicates);
  text('cellEvents',s.events.join('\n'));
  ui.disabled.cellStart=s.side!=='A'||!s.ready||s.run;
  ui.disabled.cellDropAtCommit=s.side!=='A'||['transit','remote'].includes(s.stage);
  by('cellDropAtCommit').setAttribute('aria-pressed',String(s.cut));
  ui.disabled.cellDisconnect=!s.connected;
  ui.disabled.cellResend=!s.canRetry;
  ui.disabled.cellOffer=busy||side==='B';
  ui.disabled.cellAnswer=busy||side==='A';
  ui.disabled.cellAccept=busy||side!=='A';
  const flying=playable&&s.run&&s.leaseOK;
  if(playable&&flying&&!wasFlying&&dialog.open){
   dialog.close();
   ui.text.cellPairStatus=s.solo?.side===s.side?'Vuelo listo. La invitación sigue disponible.':'Vuelo listo.';
  }else if(!playable&&s.ready&&!wasReady&&dialog.open){dialog.close();ui.text.cellPairStatus='Enlace verificado.';}
  wasReady=s.ready;wasFlying=wasFlying||flying;
 }
 async function run(message,operation){
  if(busy||closed)return;
  busy=true;ui.text.cellPairStatus=message;sync();
  for(const id of ['cellOffer','cellAnswer','cellAccept','cellCreateLink','cellJoinArmed','cellWeapon'])ui.disabled[id]=true;
  try{await operation();}
  catch(error){ui.text.cellPairStatus=error.message;}
  finally{busy=false;sync();ui.disabled.cellJoinArmed=!!node;ui.disabled.cellWeapon=!!node;ui.disabled.cellCreateLink=!!node;if(!node)for(const id of ['cellOffer','cellAnswer','cellAccept'])ui.disabled[id]=false;}
 }
 by('cellPairOpen').onclick=()=>{if(!dialog.open)dialog.showModal();};
 by('cellPairBack').onclick=()=>dialog.close();
 by('cellOffer').onclick=()=>run('Preparando invitación local…',async()=>{
  if(side==='B')throw Error('En esta pestaña ya eres la celda B.');
  newNode('A',session??crypto.randomUUID());
  output.value='';output.value=await peer.offer(session);
  ui.text.cellPairStatus='Copia la oferta en el navegador de la celda B.';
 });
 by('cellAnswer').onclick=()=>run('Preparando respuesta local…',async()=>{
  const code=peer.inspectOffer(input.value);
  newNode('B',code.match);
  output.value='';output.value=await peer.answer(input.value);
  ui.text.cellPairStatus='Copia la respuesta de vuelta a la celda A.';
 });
 by('cellAccept').onclick=()=>run('Abriendo el canal…',async()=>{
  if(side!=='A')throw Error('Solo la celda A aplica la respuesta.');
  await peer.accept(input.value);
  ui.text.cellPairStatus='Esperando conexión directa…';
 });
 by('cellCopy').onclick=async()=>{
  if(!output.value)return;
  try{await navigator.clipboard.writeText(output.value);ui.text.cellPairStatus='Código copiado.';}
  catch{output.focus();output.select();ui.text.cellPairStatus='Código seleccionado. Cópialo y pégalo en el otro navegador.';}
 };
 function renderRecovery(){
   by('cellResumeList').replaceChildren();
   for(const r of store.list()){
    const row=document.createElement('li'),link=document.createElement('a');
    link.href=recoveryURL(location.href,r.seat.id,r.seat.role);
    link.textContent='Reanudar · '+r.seat.id.slice(0,6)+(r.seat.role==='A'?' · plaza A':' · plaza B');
    row.append(link);by('cellResumeList').append(row);
   }
   ui.hidden.cellResumeFlights=!by('cellResumeList').children.length;
 }
 if(playable){
  if(!invite&&!recovery)renderRecovery();
  for(const [id,approve] of [['cellApprove',true],['cellDeny',false]])by(id).onclick=()=>run('Procesando solicitud…',async()=>{
   if(request)await peer.decide(request.id,approve);
  });
  by('cellCreateLink').onclick=()=>run('Iniciando vuelo…',async()=>{
   const entry=await peer.create(location.href);
   newNode('A',entry.id);by('cellInviteLink').value=entry.href;ui.hidden.cellInviteBox=false;
   ui.text.cellPairStatus='Preparando tu vuelo. Puedes compartir el enlace después.';entry.begin();
  });
  by('cellShareLink').onclick=async()=>{
   const link=by('cellInviteLink');
   try{await navigator.clipboard.writeText(link.value);ui.text.cellPairStatus='Enlace copiado.';}
   catch{link.focus();link.select();ui.text.cellPairStatus='Enlace seleccionado. Cópialo y compártelo.';}
  };
 }
 by('cellStart').onclick=()=>{node?.begin();sync();};
 by('cellDropAtCommit').onclick=()=>{node?.armCut();sync();};
 by('cellDisconnect').onclick=()=>{peer.close();sync();};
 by('cellResend').onclick=()=>{node?.resend();sync();};
 function pulse(){
  if(closed)return;
  node?.step();sync();
  if(playable&&node&&Date.now()-lastSaved>=500){lastSaved=Date.now();peer.save();}
  if(node)onState(node.visibleWorld(),false);
 }
 const timer=setInterval(pulse,50);
 onState({sectors:{1:preview,2:fresh(2)},transits:0},false);
 dialog.showModal();
 if(invite)by('cellJoinArmed').onclick=()=>run('Conectando al vuelo…',async()=>{
  const begin=await peer.join(invite.id,invite.invite);
  newNode('B',invite.id);
  begin();
 });
 if(recovery&&!invite)void run('Reanudando tu vuelo…',async()=>{
  if(!recovered){
   const message='No hay una copia vigente en este navegador. Puedes crear un vuelo nuevo.';
   hooks.onExpired({id:recovery.id,role:recovery.role,message});
   return;
  }
  const begin=await peer.resumeSaved(recovered.seat);
  newNode(recovered.seat.role,recovered.seat.id,recovered.node);
  if(recovered.seat.role==='A'){
   const link=new URL(location.href);
   link.hash=new URLSearchParams({vuelo:recovered.seat.id,acceso:recovered.seat.invite}).toString();
   by('cellInviteLink').value=link.href;ui.hidden.cellInviteBox=false;
  }
  begin();
 });
 function close(){
  if(closed)return;
  closed=true;clearInterval(timer);
  return peer.close({notify:false,leave:playable});
 }
 return {
  now:Date.now,input:command=>!closed&&(node?.input(command)??false),
  snapshot:()=>({demo:node?{...node.inspect(),preset:'native-cells'}:{preset:'native-cells',border:1600}}),
  close
 };
}
