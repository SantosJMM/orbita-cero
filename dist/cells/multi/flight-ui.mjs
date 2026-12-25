import {mountCellsView} from '../../ui/cells-view.mjs?v=93';
import {DEFAULT_SHIP,DEFAULT_WEAPON,SHIP_PROFILES,WEAPONS,isWeapon} from '../ships/loadout.mjs?v=108';
import {fresh} from '../../sim.js?v=108';
import {LAB_SECTOR} from '../../lab-geometry.js?v=2-v40';
import {forgetRetiredFlights,isRetiredLink,multiLink,multiURL,multiRecovery,openCareer} from './identity.mjs?v=108';
import {multiTransport} from './transport.mjs?v=108';
export function connectNativeCells({by,onState,callsign='Piloto',onPilot=()=>{}}){
 const {model:ui}=mountCellsView(document),dialog=by('cellDialog'),select=by('cellWeapon');
 const intent=multiLink(location.href),retired=isRetiredLink(location.href);
 if(retired)history.replaceState(null,'',location.pathname+location.search);
 let storage;try{storage=localStorage;}catch{}
 forgetRetiredFlights(storage);
 const admissionButton=document.createElement('button');
 admissionButton.type='button';admissionButton.className='cellAdmissionBadge';admissionButton.hidden=true;
 admissionButton.setAttribute('aria-haspopup','dialog');admissionButton.setAttribute('aria-controls','cellDialog');
 admissionButton.setAttribute('aria-live','polite');
 admissionButton.addEventListener('click',()=>{by('hudMenu').open=false;if(!dialog.open)dialog.showModal();});
 by('hudMenu').parentElement.append(admissionButton);
 const recovery=multiRecovery(storage),restored=intent?.pilot?recovery.get(intent.id,intent.pilot):null;
 let seat=null,busy=false,closed=false,request=null,wasReady=false,admissionStatus=null,crewShown='';
 const text=(id,value)=>{ui.text[id]=value;};
 text('cellPairOpen','Invitación');by('cellJoinArmed').textContent='Solicitar entrada';by('cellApprove').textContent='Admitir piloto';
 ui.hidden.cellLeaveFlight=false;ui.hidden.cellFlightHint=false;
 ui.hidden.cellJoinArmed=!intent?.invite;ui.hidden.cellCreateLink=!!intent;ui.hidden.cellFitting=!!restored;
 text('cellOnlineHelp',intent?.invite?'Elige tu arma y pide entrar. Volarás en cuanto te acepten.':'Vuela solo o invita a tus amigos cuando quieras. No necesitan una cuenta.');
 text('cellLabStatus','Sin conexión');
 const pilot=SHIP_PROFILES[DEFAULT_SHIP];
 for(const [id,w] of Object.entries(WEAPONS))select.append(new Option(w.name,id));
 let previous;try{previous=storage.getItem('orbita.cells.weapon');}catch{}
 select.value=isWeapon(previous)?previous:DEFAULT_WEAPON;
 text('cellHullInfo','Despegas con la última nave que usaste. La primera es la '+pilot.name+': casco '+pilot.hull+' y escudo '+pilot.shield+'.');
 function weaponInfo(){const w=WEAPONS[select.value];text('cellWeaponInfo',w.damage+' de daño · '+(w.cycle/1000).toLocaleString('es')+' s entre disparos');}
 select.onchange=()=>{try{storage.setItem('orbita.cells.weapon',select.value);}catch{}weaponInfo();};weaponInfo();
 function save(entry){
  if(!entry?.key)return;
  seat=entry;
  if(recovery.save(entry)){
   const href=multiURL(location.href,{id:entry.id,pilot:entry.pilot});
   if(location.href!==href)history.replaceState(null,'',href);
  }
 }
 const network=multiTransport({
  onView:(world,host)=>onState(world,host),
  onStatus:(message,status)=>{
   if(message!==null)text('cellPairStatus',message);
   if(status){admissionStatus=status;syncAdmission();}
   if(status==='elsewhere')ui.hidden.cellResumeFlights=!listFlights();
   if(['removed','elsewhere'].includes(status)&&!dialog.open)dialog.showModal();
  },
  onMembership:sync,onReady:sync,onSave:save,
  onExpired:entry=>{
   recovery.remove(entry.id,entry.pilot);text('cellPairStatus','Este vuelo ya terminó. Vuelve al hangar para iniciar otro.');
   ui.hidden.cellLeaveFlight=false;if(!dialog.open)dialog.showModal();
  }
 });
 function syncAdmission(count=network.info().pending.length){
  const waiting=admissionStatus==='pending',rejected=['denied','expired','removed'].includes(admissionStatus);
  admissionButton.hidden=!count&&!waiting&&!rejected;
  const label=count?'Solicitudes · '+count:waiting?'Solicitud pendiente':admissionStatus==='removed'?'Retirado del vuelo':rejected?'Solicitud no admitida':'';
  if(admissionButton.textContent!==label)admissionButton.textContent=label;
  admissionButton.dataset.waiting=String(waiting||rejected);
  if(seat)ui.hidden.cellInviteBox=admissionStatus!=='approved';
 }
 // Only the creator can remove a pilot. Rebuild the list only when it changes,
 // so the 50 ms refresh does not take the focus away from its buttons.
 function syncCrew(s){
  const crew=s.creator?s.members.filter(m=>m.id!==seat?.pilot):[];
  const next=JSON.stringify(crew.map(m=>[m.id,m.name,m.online]));
  if(next===crewShown)return;
  crewShown=next;ui.hidden.cellCrew=!crew.length;
  by('cellCrewList').replaceChildren(...crew.map(m=>{
   const li=document.createElement('li'),button=document.createElement('button');
   button.type='button';button.textContent='Retirar';button.setAttribute('aria-label','Retirar a '+m.name);
   button.onclick=()=>{
    if(!confirm('¿Retirar a '+m.name+' del vuelo? Perderá su carga y su lugar en este vuelo.'))return;
    void operate('Retirando piloto…',async()=>{await network.remove(m.id);text('cellPairStatus',m.name+' ya no está en el vuelo.');});
   };
   li.append(m.name+(m.online?'':' · sin conexión')+' ',button);
   return li;
  }));
 }
 function sync(s=network.info()){
  if(closed)return;
  const active=s.members.filter(m=>m.online);
  text('cellLabNode',callsign+' · '+active.length+' piloto'+(active.length===1?'':'s'));
  text('cellLabStatus',s.ready?s.path:'Conectando…');
  text('cellAuthority',s.run?'Celda '+s.current+' · '+(s.roles[s.leader]?'Dirige el vuelo: '+s.roles[s.leader].label:'Reorganizando el vuelo…'):'Vuelo sin iniciar');
  text('cellFlightHint',s.run&&!s.leaseOK?'Vuelo en pausa. Reconectando…':s.ready?'Puedes volar por todo el mapa.':'Preparando vuelo.');
  text('cellEvents',active.map(m=>m.name+(m.id===s.leader?' · dirige el vuelo':'')).join('\n'));
  syncCrew(s);
  request=s.pending[0]??null;
  ui.hidden.cellAdmission=!request;
  syncAdmission(s.pending.length);
  if(request)text('cellAdmissionText',request.name+' solicita entrar. ('+s.pending.length+' pendiente'+(s.pending.length===1?'':'s')+')');
  if(s.ready&&!wasReady){wasReady=true;if(dialog.open)dialog.close();text('cellPairStatus','Vuelo listo.');}
 }
 async function operate(message,fn){
  if(busy||closed)return;
  busy=true;text('cellPairStatus',message);
  ui.disabled.cellCreateLink=true;ui.disabled.cellJoinArmed=true;ui.disabled.cellWeapon=true;
  try{await fn();}catch(e){text('cellPairStatus',e.message);}
  finally{busy=false;ui.disabled.cellCreateLink=!!seat;ui.disabled.cellJoinArmed=!!seat;ui.disabled.cellWeapon=!!seat;}
 }
 const career=()=>{const own=openCareer(storage);return own?{career:{...own,name:callsign}}:{};};
 const config=()=>({name:callsign,weapon:select.value,...career()});
 const init=async fn=>{
  const entry=await fn();seat=entry;onPilot(entry.pilot);ui.hidden.cellFitting=true;
  ui.hidden.cellCreateLink=true;ui.hidden.cellJoinArmed=true;
  by('cellInviteLink').value=multiURL(location.href,{id:entry.id,invite:entry.invite});
  ui.hidden.cellInviteBox=entry.status!=='approved';
 };
 by('cellCreateLink').onclick=()=>operate('Iniciando vuelo…',()=>init(()=>network.create(config())));
 by('cellJoinArmed').onclick=()=>operate('Solicitando acceso…',()=>init(()=>network.join({...intent,...config()})));
 for(const [id,approve] of [['cellApprove',true],['cellDeny',false]])by(id).onclick=()=>operate('Enviando tu respuesta…',async()=>{if(request)await network.decide(request.id,approve);});
 by('cellPairOpen').onclick=()=>{if(!dialog.open)dialog.showModal();};
 by('cellPairBack').onclick=()=>dialog.close();
 by('cellShareLink').onclick=async()=>{
  const field=by('cellInviteLink');
  try{await navigator.clipboard.writeText(field.value);text('cellPairStatus','Enlace copiado.');}
  catch{field.focus();field.select();text('cellPairStatus','No se pudo copiar solo. Copia el enlace seleccionado.');}
 };
 by('cellLeaveFlight').onclick=async()=>{if(closed)return;ui.disabled.cellLeaveFlight=true;await Promise.race([close(),new Promise(r=>setTimeout(r,900))]);location.assign('./');};
 function listFlights(){
  by('cellResumeList').replaceChildren(...recovery.list().map(r=>{
   const li=document.createElement('li'),a=document.createElement('a');
   a.href=multiURL(location.href,{id:r.id,pilot:r.pilot});a.textContent='Reanudar · '+r.name+' · '+r.id.slice(0,8);
   // Flights differ only in the URL hash, which does not load the page.
   a.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey)return;e.preventDefault();history.replaceState(null,'',a.href);location.reload();};
   li.append(a);return li;
  }));
  return by('cellResumeList').children.length;
 }
 ui.hidden.cellResumeFlights=!listFlights()||!!intent;
 const preview=fresh(LAB_SECTOR);preview.drone.hp=0;preview.drone.back=Infinity;
 onState({sectors:{1:preview,2:fresh(2)},transits:0},false);dialog.showModal();
 if(retired)text('cellPairStatus','Este enlace es de un vuelo antiguo de dos plazas, que ya no está disponible. Inicia un vuelo nuevo o pide otra invitación.');
 if(restored)void operate('Reanudando vuelo…',()=>init(()=>network.resume({...restored,...career()})));
 else if(intent?.pilot){text('cellPairStatus','Este vuelo no está guardado en este navegador.');ui.hidden.cellCreateLink=false;}
 const recheck=()=>{if(!document.hidden)network.wake();};
 document.addEventListener('visibilitychange',recheck);
 const timer=setInterval(()=>{network.tick();if(seat)sync();},50);
 function close(){if(closed)return;closed=true;clearInterval(timer);document.removeEventListener('visibilitychange',recheck);admissionButton.remove();return network.close();}
 return {now:Date.now,input:network.input,snapshot:()=>({demo:{...network.info(),preset:'native-cells'}}),close};
}
