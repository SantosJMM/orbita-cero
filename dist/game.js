import {SHIP_PROFILES,weaponOf} from './cells/ships/loadout.mjs?v=1';
import {W,H,RANGE,fresh,clamp,DRONE,DRONE_FIRE_RANGE,DRONE_DETECT_RANGE,targetOf,docked,obstruction} from './sim.js?v=waypoint1-v40';
import {connectRoom} from './room.js?v=waypoint1-v40';
import {connectRtcRoom} from './rtc-room.js?v=8-v40';
import {connectSoloRoom} from './solo-room.js?v=3-v40';
import {pairPanel} from './rtc-panel.js?v=24-v43';
import {hostFlight} from './host-flight.js?v=1';
import {viewOf,portalReady} from './world.js?v=4-v40';
import {sectorOf,sectorTitle} from './sectors.js?v=3-v40';
import {parseFlight,readPilot,homeURL} from './pilot.js?v=5-v45';
import {touchAim,TAP_TRAVEL} from './touch-aim.js?v=1';
import {beginFlightPress,updateFlightPress,finishFlightPress,shouldSteerFlightPress} from './flight-gesture.js?v=2-v41';
import {bindRadarInput,radarBounds} from './radar-input.js?v=1';
import {targetClick} from './target-click.js?v=9';
import {performanceWindow} from './perf.js?v=10';
import {startArena} from './phaser-arena.js?v=19-v71';
import {droneDistance} from './drone-distance.js?v=7-v61';
import {createAudio} from './audio.js?v=5';
import {flightReveal} from './flight-reveal.js?v=2-v43';
import {LAB_OFFSET,LAB_SECTOR,LAB_CELL,labViewport} from './lab-geometry.js?v=2-v40';
const elements=new Map();
const $=id=>{
 if(!elements.has(id))elements.set(id,document.getElementById(id));
 return elements.get(id);
};
function setText(id,text){
 const element=$(id);
 if(element.textContent!==text)element.textContent=text;
}
const sfx=createAudio($('audio'),$('signal'));
$('detectRadius').textContent=DRONE_DETECT_RANGE;
$('fireRadius').textContent=DRONE_FIRE_RANGE;
const surface=$('field'),radarSlot=$('radarSlot'),hudMenu=$('hudMenu');
let radarRect=null;
function readRadarBounds(){
 radarRect=radarBounds(radarSlot);
}
if('ResizeObserver' in window)new ResizeObserver(readRadarBounds).observe(radarSlot);
addEventListener('resize',readRadarBounds);
readRadarBounds();
addEventListener('pointerdown',e=>{
 if(hudMenu.open&&!hudMenu.contains(e.target))hudMenu.open=false;
});
addEventListener('keydown',e=>{
 if(e.key==='Escape'&&hudMenu.open){hudMenu.open=false;hudMenu.querySelector('summary')?.focus();}
});
$('network').addEventListener('click',()=>{hudMenu.open=false;});
let monitor=null;
const debugPanel=$('debugPanel'),debugButton=$('debugToggle');
const metrics=['debugFps','debugFrame','debugGap','debugWork','debugSync','debugResolution'];
function resetDebug(){
 monitor=(!debugPanel.hidden&&!document.hidden)?performanceWindow(performance.now()):null;
 if(!debugPanel.hidden)for(const id of metrics)$(id).textContent='—';
}
debugButton.addEventListener('click',()=>{
 debugPanel.hidden=!debugPanel.hidden;
 hudMenu.open=false;
 debugButton.setAttribute('aria-expanded',String(!debugPanel.hidden));
 resetDebug();
});
document.addEventListener('visibilitychange',resetDebug);
function paintDebug(m,canvas,dpr){
 $('debugFps').textContent=m.fps.toFixed(1)+' FPS';
 $('debugFrame').textContent=m.frameMs.toFixed(1)+' ms';
 $('debugGap').textContent=m.worstGapMs.toFixed(1)+' ms';
 $('debugWork').textContent=m.callbackMs.toFixed(2)+' ms';
 $('debugSync').textContent=m.statesPerSecond.toFixed(1)+'/s';
 $('debugResolution').textContent=canvas.width+'×'+canvas.height+' · DPR '+dpr.toFixed(2);
}
const url=new URL(location.href);
const launch=parseFlight(url.href);let ownCallsign='Piloto';
// Experimental flight shares the cell protocol, not creator authentication or room saves.
const playableCells=launch.cells;
const nativeCells=playableCells||(launch.lab&&url.hash==='#celdas-webrtc');
const labModule=launch.lab&&!nativeCells?await import('./lab-room.js?v=6-v40'):null;
const cellsModule=nativeCells?await import('./cells/cells-flight-ui.mjs?v=22-v71'):null;
try{ownCallsign=readPilot(localStorage)?.name??ownCallsign;}catch{}
if(launch.offer!==null||launch.answer!==null){url.hash='';history.replaceState(null,'',url);}
const coarsePointer=matchMedia('(pointer: coarse)');
let touchSeen=false,touchMode=false;
function syncControls(){
 touchMode=touchSeen||coarsePointer.matches||url.searchParams.get('controles')==='tactiles';
 document.documentElement.classList.toggle('touch-mode',touchMode);
}
coarsePointer.addEventListener('change',syncControls);syncControls();
const localUrl=new URL(url);
if(launch.id||!url.searchParams.has('sala')){
 localUrl.searchParams.set('sala',crypto.randomUUID().slice(0,12));
 if(launch.local)history.replaceState(null,'',localUrl);
}
localUrl.searchParams.set('modo','practica');
$('join').href=localUrl.href;
const name='orbita-cero:phaser:v13:'+localUrl.searchParams.get('sala');
let id=nativeCells?cellsModule.P01:crypto.randomUUID();
let held=false,nextHeld=0,autoTarget=null,ctrlTap=false,gesture=null,nextSteer=0,selectedLife=null,selectedByLife=null,aimPointer=null,previousAim=null,previousTap=null,skipTouchClickUntil=0;
let inNetwork=false,continuing=false,recovering=null,frozenAt=null;
let state=fresh(),host=false,room=null,last=Date.now(),lastFrame=0,started=false,tx=0,cam={x:W/2,y:H/2},scale=1,viewW=1,viewH=1,selected=null;
const motion={},localFlight=hostFlight();
function post(input){return room?.input({...input,sector:state.sector,visit:state.pilots[id]?.visit??0});}
function resetVisual(){
 localFlight.reset();
 for(const key of Object.keys(motion))delete motion[key];
 heard.clear();lastHealth=null;lastOwn=null;thrust=0;lastMission=null;
}
function receiveState(next,isHost){
 if(recovering){recovering=null;frozenAt=null;hint('Vuelo restablecido.');}
 const view=viewOf(next,id),own=view.pilots[id];
 if(view.sector!==state.sector){
  cancelInputs();resetAim();resetVisual();
  hint(playableCells?'Busca los drones rojos en el radar.':'Llegaste a '+sectorTitle(view.sector)+'.');
 }
 // The first real frame already looks at your ship, in its actual sector.
 if(own&&(!state.pilots[id]||view.sector!==state.sector)){
  cam.x=own.x;cam.y=own.y;motion[id]={x:own.x,y:own.y,a:own.a};
 }
 if(isHost!==host)localFlight.reset();
 if(isHost)localFlight.push(performance.now(),view.pilots[id],view.sector);
 state=view;host=isHost;monitor?.sync();reconcileTarget();
}
function localRoom(){
 inNetwork=false;continuing=false;$('join').hidden=false;
 if('BroadcastChannel' in window&&navigator.locks){
  try{
   room=connectRoom({
    id,roomKey:name,channel:new BroadcastChannel(name),locks:navigator.locks,
    onState:receiveState,
    onError(){$('status').textContent='Sala no disponible';$('role').textContent='Recarga para volver a conectar';started=false;reveal.resolveEntry({blocked:true});}
   });
   started=true;
   return;
  }catch{}
 }
 $('status').textContent='Sala local no disponible';$('role').textContent='Prueba Jugar en red';started=false;reveal.resolveEntry({blocked:true});
}
function swapRoom(){
 recovering=null;frozenAt=null;
 cancelInputs();resetAim();room?.close();room=null;state=fresh();host=false;started=false;
 resetVisual();
}
let bridge=null;
try{if(parent!==window&&parent.orbitaRoomBridge?.room===launch.id)bridge=parent.orbitaRoomBridge;}catch{}
const reveal=flightReveal({needsEntry:!!bridge,show:entry=>requestAnimationFrame(()=>{
 document.documentElement.dataset.flightReveal='ready';
 bridge?.ready?.(entry);
})});
if(!bridge&&!launch.local&&!launch.lab&&!playableCells)reveal.resolveEntry({blocked:true});
const pairing=launch.lab||playableCells?null:pairPanel({
 initial:launch,callsign:ownCallsign,bridge,onInitial:result=>reveal.resolveEntry(result),
 onPlay({host:isHost,channel,onEnd,checkpoint,onSave,handoff,isAuthority,preserve}){
  if(preserve)room?.close();else swapRoom();inNetwork=true;continuing=false;$('join').hidden=true;
  const networkRoom=connectRtcRoom({id,host:isHost,channel,onState:receiveState,onEnd,checkpoint,onSave,handoff,isAuthority});
  room=networkRoom;started=true;
  return {save:()=>networkRoom.save(),transfer:lease=>networkRoom.transfer(lease)};
 },
 onSolo({checkpoint,onSave,isAuthority,preserve}){
  if(preserve)room?.close();else swapRoom();inNetwork=true;continuing=true;$('join').hidden=true;
  room=connectSoloRoom({id,checkpoint,onSave,isAuthority,onState:receiveState});
  started=!!room;
  const solo=room;
  return started?()=>solo.save():null;
 },
 onTransition(message){
  if(!recovering){frozenAt=room?.now?.()??Date.now();cancelInputs();resetAim();room?.close();room=null;}
  recovering=message;
  started=true;
 },
 onLeave(message){swapRoom();if(launch.local)localRoom();else{setText('status','Fuera del vuelo');setText('role','Sin conexión');}hint(message);}
});
addEventListener('pagehide',()=>{room?.close();pairing?.close();});
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
if(launch.local)localRoom();
if(nativeCells){
 $('network').hidden=true;$('labFlag').hidden=playableCells;$('cellLive').hidden=false;
 $('labHudCredits').hidden=true;document.documentElement.dataset.cellLab=playableCells?'playable':'native';
 continuing=true;started=true;
 if(playableCells){
  for(const key of ['join'])$(key).hidden=true;
  document.title='Órbita Cero · Vuelo por Celdas';
  $('matchStatsLabel').textContent='Combate';
  $('score').hidden=true;
  for(const selector of ['.personalStats','.sharedStats'])document.querySelector(selector).hidden=true;
 }
 queueMicrotask(()=>{room=cellsModule.connectNativeCells({by:$,onState:receiveState,playable:playableCells,callsign:ownCallsign,
  onPilot(next){if(next!==id){id=next;resetAim();resetVisual();}}});});
}else if(launch.lab){
 $('network').hidden=true;$('labOpen').hidden=false;$('labFlag').hidden=false;
 const dialog=$('labDialog');
 const startPreset=preset=>{
  cancelInputs();resetAim();resetVisual();
  if(room.reset(preset)){
   if(preset==='crossing')room.network('delay',Number($('flightDelay').value));
   $('labPreset').value=preset;
   if(dialog.open)dialog.close();
   paintFlightDemo(room.snapshot().demo);
  }
 };
 $('labOpen').onclick=()=>{cancelInputs();dialog.showModal();};
 $('labBack').onclick=()=>dialog.close();
 $('labReset').onclick=()=>startPreset($('labPreset').value);
 $('flightDemoPause').onclick=()=>{room.togglePause();paintFlightDemo(room.snapshot().demo);};
 $('flightDemoReplay').onclick=()=>startPreset(room.snapshot().preset);
 $('flightDemoExit').onclick=()=>startPreset('combat');
 $('flightDelay').onchange=()=>{room.network('delay',Number($('flightDelay').value));paintFlightDemo(room.snapshot().demo);};
 $('flightLink').onclick=()=>{room.network('link');paintFlightDemo(room.snapshot().demo);};
 $('flightRetry').onclick=()=>{room.network('retry');paintFlightDemo(room.snapshot().demo);};
 $('labAdd').onclick=()=>room.addCredits();
 continuing=true;started=true;
 room=labModule.connectLab({id,onState:receiveState,onCredits:n=>{
  $('labCredits').textContent=n+' créditos de prueba';
  $('labHudCredits').textContent='· '+n+' créditos de prueba';
 }});
 const scenario={'#simulaciones':'world','#mundo-vivo':'world','#cruce-bajo-fuego':'crossing'}[url.hash];
 if(scenario)queueMicrotask(()=>startPreset(scenario));
}
function paintFlightDemo(demo){
 $('flightDemo').hidden=!demo;
 $('labAdd').disabled=Boolean(demo);
 if(!demo)return;
 const crossing=demo.preset==='crossing';
 $('crossingRoster').hidden=!crossing;
 $('flightNetwork').hidden=!crossing;
 if(crossing){
  setText('crossingA','P02 · Simulador A'+(demo.cell==='A'?' · al mando':''));
  setText('crossingB','P03 · Simulador B'+(demo.cell==='B'?' · al mando':''));
  const net=demo.net;
  setText('flightLink',net.link?'Cortar enlace':'Reconectar enlace');
  $('flightLink').setAttribute('aria-pressed',String(!net.link));
  $('flightRetry').disabled=!net.attempts;
  const pending=net.pending+' en cola';
  const dedup=net.duplicates?' · Reenvíos descartados: '+net.duplicates:'';
  setText('flightNetStatus',(net.link?'Enlace activo':'Enlace cortado')+' · '+pending+(net.early?' · Impacto a la espera del mando':'')+dedup);
  const list=$('flightNetLog'),key=JSON.stringify(net.events);
  if(list.dataset.events!==key){
   list.dataset.events=key;
   const names={prepare:'Preparar',ready:'Listo',commit:'Transferir estado',confirmed:'Confirmar relevo',impact:'Impacto I-01'};
   list.replaceChildren(...net.events.map(m=>{
    const li=document.createElement('li');
    li.textContent=(m.kind==='sent'?'Envío ':'Recibo ')+m.from+' → '+m.to+' · '+names[m.type];
    return li;
   }));
  }
 }
 setText('flightDemoTitle',crossing?'Cruce bajo fuego':'Mundo vivo · vuelo automático');
 const status=crossing
  ?(demo.cell?'Celda '+demo.cell:'Mando en tránsito')+' · '+(demo.handoffs?'P02 → P03 · '+demo.hits+' impacto'+(demo.hits===1?'':'s'):demo.phase==='approach'?'P01 se acerca al borde; P04 se prepara':'Esperando confirmación del relevo')
  :({approach:'Azul se acerca al dron',combat:'Azul combate al dron',collect:'Azul va por el núcleo',dock:'Azul lleva el núcleo a la estación',escort:'Ámbar lleva el núcleo a la estación',wait:'Esperando al siguiente dron',respawn:'Azul vuelve a desplegarse'}[demo.phase])+' · '+demo.deliveries+' entregas de prueba';
 setText('flightDemoStatus',status);
 setText('flightDemoPause',demo.paused?'Reanudar':'Pausar');
 $('flightDemoPause').setAttribute('aria-pressed',String(demo.paused));
}
let leavingForHangar=false;
for(const name of ['backToHangar','pairHome']){
 const el=$(name);el.href=launch.lab?'./creator.html':homeURL(location.href).href;
 el.addEventListener('click',async e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  if(leavingForHangar)return;
  leavingForHangar=true;el.setAttribute('aria-busy','true');bridge?.depart?.();
  try{await pairing?.leave();}finally{if(bridge)bridge.back();else location.assign(el.href);}
 });
}
function resetAim(){
 selected=null;selectedLife=null;selectedByLife=null;autoTarget=null;held=false;
}
function reconcileTarget(){
 if(selected&&!currentTarget()){
  const isDrone=selected===DRONE;
  const isEnemy=Object.hasOwn(state.enemies??{},selected);
  resetAim();
  if(state.pilots[id]?.hp)hint(isDrone||isEnemy?'Blanco liberado. Fija otro dron.':'Blanco liberado.');
 }
}
const enemyNames={scout:'Explorador',guard:'Guardia',interceptor:'Interceptor'};
const enemyBriefs={
 scout:'Reconocimiento · Cartografiaba rutas para convoyes. Escanea y llama refuerzos.',
 guard:'Defensa · Protegía depósitos. Patrulla cerca de su puesto.',
 interceptor:'Respuesta rápida · Acude a las coordenadas que transmite el Explorador.'
};
function findTarget(key){return state.enemies?.[key]??targetOf(state,key);}
function currentTarget(){
 const p=state.pilots[id],q=findTarget(selected);
 return p?.hp&&p.life===selectedByLife&&q?.hp&&q.life===selectedLife?selected:null;
}
function clearAim(){
 if(!selected)return;
 const target=selected,life=selectedLife;
 resetAim();post({kind:'clear-target',target,life});
 hint('Blanco liberado. Láser detenido.');
}
function shoot(){
 const p=state.pilots[id];if(!started||!p?.hp)return;
 if(playableCells&&p.fit?.weaponWait>0)return;
 const target=currentTarget(),q=findTarget(target);
 if(!q?.hp){ hint('Fija al dron o a la otra nave antes de disparar.');return; }
 if(docked(p,state.sector)||(q!==state.drone&&docked(q,state.sector))){hint('No se puede disparar dentro del área segura.');return;}
 if(Math.hypot(p.x-q.x,p.y-q.y)>RANGE){hint('Fuera de alcance. Acércate al blanco.');return;}
 if(playableCells&&(p.x<LAB_CELL.w)!==(q.x<LAB_CELL.w)){hint('Cruza a la celda del dron para atacarlo.');return;}
 if(obstruction(p,q,state.sector))hint('Un asteroide corta el tiro. Busca otro ángulo.');
 post({kind:'fire',target,life:q.life});
}
function hint(line){setText('hint',line);$('hint').parentElement.classList.add('hint-active');tx=Date.now()+2600;}
const dflt='Clic en el mapa: trazar ruta. Mantén pulsado: pilotar. Clic en enemigo: fijar; doble clic: atacar.';
const touchHint='Toca el mapa para trazar una ruta. Mantén pulsado y arrastra para pilotar. Toca un blanco y usa Láser.';
if(touchMode)$('hint').textContent=touchHint;
$('fire').onclick=shoot;
function lock(i){
 const q=findTarget(i),own=state.pilots[id];if(!q?.hp||!own?.hp)return;
 if(autoTarget!==i)autoTarget=null;
 if(currentTarget()!==i)sfx.play('fijado',.46);
 selected=i;selectedLife=q.life;selectedByLife=own.life;
 post({kind:'target',target:i,life:q.life});
 hint(touchMode?'Blanco fijado. Tócalo para soltarlo o pulsa Láser.':'Blanco fijado. Clic para soltar; doble clic o Ctrl para atacar.');
}
const localDrone=()=>{
 const p=state.pilots[id];if(!p)return null;
 const cell=p.x<LAB_CELL.w?'A':'B';
 return Object.entries(state.enemies??{}).filter(([,d])=>d.hp&&d.cell===cell)
  .sort(([,a],[,b])=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0]?.[0]??null;
};
$('lockdrone').onclick=e=>{if(started&&state.pilots[id]?.hp)lock(playableCells?localDrone():DRONE);if(e.detail>0)$('lockdrone').blur();};
$('dock').onclick=()=>{if(started&&state.pilots[id]?.hp){post({kind:'dock'});hint('Trazando una ruta a la estación. Mantén pulsado el mapa para retomar el mando.');}};

function gate(){
 const p=state.pilots[id];if(!started||!p?.hp)return;
 const {gate}=sectorOf(state.sector);
 if(!gate)return;
 if(Math.hypot(p.x-gate.x,p.y-gate.y)>gate.r){post({kind:'gate'});hint('Trazando una ruta al portal.');return;}
 if(!portalReady(state,p,id)){hint('Entrega el núcleo en la estación antes de cruzar.');return;}
 endGesture(null,true);resetAim();post({kind:'jump'});
}
$('portal').onclick=gate;
$('respawn').onclick=()=>{if(started)post({kind:'respawn'});};
function startLaser(){
 const target=currentTarget();
 if(!target){hint('Fija una nave o al dron antes de disparar.');return;}
 autoTarget=target;
 hint(touchMode?'Láser continuo activado. Toca el blanco o pulsa Láser para cortarlo.':'Láser continuo activado. Clic en el blanco o Ctrl para cortarlo.');
 shoot();nextHeld=Date.now()+550;
}
const laserTouch=$('laserTouch');
let laserFinger=null,lastLaserTouch=0;
laserTouch.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='touch'||laserFinger||laserTouch.disabled)return;
 laserFinger={id:e.pointerId,x:e.clientX,y:e.clientY};
 laserTouch.setPointerCapture(e.pointerId);
});
laserTouch.addEventListener('pointerup',e=>{
 if(laserFinger?.id!==e.pointerId)return;
 const press=laserFinger;laserFinger=null;lastLaserTouch=performance.now();
 const r=laserTouch.getBoundingClientRect();
 if(!laserTouch.disabled&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom&&
    Math.hypot(e.clientX-press.x,e.clientY-press.y)<=24)toggleLaser();
});
function cancelLaserFinger(e){if(laserFinger?.id===e.pointerId)laserFinger=null;}
laserTouch.addEventListener('pointercancel',cancelLaserFinger);
laserTouch.addEventListener('lostpointercapture',cancelLaserFinger);
laserTouch.onclick=e=>{
 if(e.pointerType==='touch'||(e.detail>0&&lastLaserTouch&&performance.now()-lastLaserTouch<650))return;
 toggleLaser();
};
function toggleLaser(){
 if(autoTarget){autoTarget=null;hint('Láser continuo desactivado.');return;}
 startLaser();
}
addEventListener('keydown',e=>{
 if((nativeCells&&!playableCells)||$('cellDialog').open||$('pairDialog').open||$('labDialog').open)return;
 if(e.key==='Control'){if(!e.repeat)ctrlTap=true;}else ctrlTap=false;
 if(e.code==='Space'&&!e.target.closest?.('button,a,input,textarea')){
  e.preventDefault();if(!held){held=true;shoot();nextHeld=Date.now()+550;}
 }
});
addEventListener('keyup',e=>{
 if((nativeCells&&!playableCells)||$('cellDialog').open||$('pairDialog').open||$('labDialog').open)return;
 if(e.code==='Space')held=false;
 if(e.key==='Control'&&ctrlTap){ctrlTap=false;toggleLaser();}
});
function endGesture(e,cancel=false){
 if(!gesture||(e&&e.pointerId!==gesture.pointerId))return;
 const g=gesture;gesture=null;
 const own=state.pilots[id];
 const command=finishFlightPress(g,e,performance.now(),{cancel:cancel||$('pairDialog').open,life:own?.hp?own.life:null});
 if(surface.hasPointerCapture(g.pointerId))surface.releasePointerCapture(g.pointerId);
 if(command?.kind==='waypoint')setWaypoint(command);
 else if(command)post(command);
}
function noteTouch(){
 if(!touchSeen){touchSeen=true;syncControls();}
}
function setWaypoint({x,y}){
 aimPointer=null;previousAim=null;previousTap=null;
 if(post({kind:'waypoint',x,y}))
  hint('Destino marcado. Mantén pulsado el mapa para pilotar manualmente.');
}
const cancelRadar=bindRadarInput(radarSlot,{
 canUse:()=>(!nativeCells||playableCells)&&started&&!$('cellDialog').open&&!!state.pilots[id]?.hp&&!$('pairDialog').open,
 onTouch:noteTouch,
 onWaypoint:({x,y})=>{
  const {w,h}=sectorOf(state.sector);
  endGesture(null,true);setWaypoint({x:x*w,y:y*h});
 }
});
function cancelInputs(){cancelRadar();laserFinger=null;held=false;ctrlTap=false;autoTarget=null;aimPointer=null;previousAim=null;previousTap=null;endGesture(null,true);}
addEventListener('blur',cancelInputs);
addEventListener('resize',()=>{if(touchMode)cancelInputs();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelInputs();});
function worldPoint(x,y){return{x:cam.x+(x-viewW/2)/scale,y:cam.y+(y-viewH/2)/scale};}
surface.addEventListener('pointerdown',e=>{
 const isTouch=e.pointerType==='touch';
 if(isTouch)noteTouch();
 if(!isTouch&&e.button===0)skipTouchClickUntil=0;
 if((nativeCells&&!playableCells)||$('cellDialog').open||!started||!state.pilots[id]?.hp||(!isTouch&&e.button!==0)||e.isPrimary===false||gesture)return;
 aimPointer=null;
 const px=e.clientX,py=e.clientY;
 const {x,y}=worldPoint(px,py);
 const portal=sectorOf(state.sector).gate;
 if(portal&&Math.hypot(x-portal.x,y-portal.y)<=portal.r){gate();return;}
 const radius=(isTouch?49:36)/Math.min(1,scale);
 let hit=null,best=radius;
 for(const [i,p] of playableCells?Object.entries(state.enemies??{}):[...Object.entries(state.pilots),[DRONE,state.drone]]){
  const d=Math.hypot(motion[i]?.x-x,motion[i]?.y-y);
  if(i!==id&&p.hp&&d<best){hit=[i,p];best=d;}
 }
 if(hit){
  const [target,pilot]=hit;
  aimPointer={id:target,life:pilot.life,key:target+':'+pilot.life,x:px,y:py,pointerId:e.pointerId,at:performance.now(),moved:false};
  if(isTouch)surface.setPointerCapture(e.pointerId);
  return;
 }
 previousAim=null;previousTap=null;
 gesture=beginFlightPress(e,{x,y},performance.now(),state.pilots[id].life);nextSteer=0;
 surface.setPointerCapture(e.pointerId);
});
surface.addEventListener('pointermove',e=>{
 if(e.pointerType==='touch'&&aimPointer?.pointerId===e.pointerId&&
   Math.hypot(e.clientX-aimPointer.x,e.clientY-aimPointer.y)>TAP_TRAVEL)aimPointer.moved=true;
 if(!gesture||gesture.pointerId!==e.pointerId)return;
 if(e.pointerType==='mouse'&&!(e.buttons&1)){endGesture(e,true);return;}
 updateFlightPress(gesture,e);
});
function applyAim(mode,id){
 if(mode==='clear')clearAim();
 if(mode==='lock')lock(id);
 if(mode==='attack'){lock(id);startLaser();}
}
surface.addEventListener('pointerup',e=>{
 endGesture(e);
 if(e.pointerType!=='touch'||e.isPrimary===false)return;
 skipTouchClickUntil=performance.now()+650;
 const pick=aimPointer;aimPointer=null;
 if(!pick||pick.pointerId!==e.pointerId)return;
 const q=findTarget(pick.id);
 if(!q?.hp||q.life!==pick.life){previousTap=null;return;}
 const result=touchAim(previousTap,pick,{x:e.clientX,y:e.clientY,at:performance.now()},currentTarget()===pick.id);
 previousTap=result.previous;applyAim(result.kind,pick.id);
});
surface.addEventListener('contextmenu',e=>{if(touchMode)e.preventDefault();});
surface.addEventListener('pointercancel',e=>{
 if(aimPointer?.pointerId===e.pointerId){aimPointer=null;previousAim=null;previousTap=null;}
 endGesture(e,true);
});
surface.addEventListener('click',e=>{
 if(e.pointerType==='touch'||performance.now()<skipTouchClickUntil)return;
 const pick=aimPointer;
 aimPointer=null;
 if(!pick||e.button!==0||Math.hypot(e.clientX-pick.x,e.clientY-pick.y)>10){
  previousAim=null;return;
 }
 const q=findTarget(pick.id);
 if(!q?.hp||q.life!==pick.life){previousAim=null;return;}
 const key=pick.id+':'+pick.life;
 const result=targetClick(previousAim,{key,count:e.detail||1},currentTarget()===pick.id);
 previousAim=result.previous;
 applyAim(result.kind,pick.id);
});
surface.addEventListener('lostpointercapture',e=>endGesture(e,true));
function steer(ts){
 if(!gesture||!shouldSteerFlightPress(gesture,ts)||ts<nextSteer)return;
 const own=state.pilots[id],at=motion[id];if(!own?.hp||own.life!==gesture.life||!at||$('pairDialog').open){endGesture(null,true);return;}
 gesture.steering=true;nextSteer=ts+55;
 const {x,y}=worldPoint(gesture.px,gesture.py);
 const dx=x-at.x,dy=y-at.y;
 const d=Math.hypot(dx,dy);
 if(d*scale<20){post({kind:'stop'});return;}
 // Aim beyond the pointer to keep a steady heading as the camera follows.
 const stride=Math.max(d,125);
 post({kind:'steer',x:at.x+dx/d*stride,y:at.y+dy/d*stride});
}
function missionText(now){
 const c=state.core;
 if(c?.carrier===id)return 'Núcleo a bordo · regresa al círculo verde';
 if(c?.carrier)return 'Tu compañero lleva el núcleo · cúbrelo';
 if(c)return 'Núcleo libre · acércate a recogerlo ('+Math.max(0,Math.ceil((c.expires-now)/1000))+' s)';
 if(!state.drone.hp&&state.lastEvent?.type==='delivered')return '¡Núcleo entregado! Preparando la siguiente salida';
 if(!state.drone.hp)return 'Se perdió el núcleo · preparando otra salida';
 return 'Abate al dron para liberar el núcleo';
}
const heard=new Set();
let lastHealth=null,lastOwn=null,thrust=0,lastMission=null;
function scoreAudio(own,now,dt){
 if(lastOwn&&own?.hp&&dt>0){
  const movement=Math.hypot(own.x-lastOwn.x,own.y-lastOwn.y);
  const speed=movement<65?Math.min(1,movement/Math.max(.011,dt)/280):0;
  thrust+=((speed>0?speed:0)-thrust)*Math.min(1,dt*(speed>0?12:4));
 }
 if(!own?.hp)thrust=0;
 if(lastHealth!==null&&own&&own.hp<lastHealth)sfx.play(own.hp?'casco':'derribo',own.hp?.62:.80);
 lastHealth=own?.hp??null;
 lastOwn=own?{x:own.x,y:own.y}:null;
 sfx.propulsion(thrust,state.core?.carrier===id,!own?.hp);
 for(const shot of state.shots){
  if(heard.has(shot.seq))continue;
  heard.add(shot.seq);
  if(heard.size>128)heard.delete(heard.values().next().value);
  if(!own||now-shot.until>0)continue;
  const dist=Math.hypot(shot.x-own.x,shot.y-own.y);
  const self=shot.slot===own.slot;
  const vol=self?.46:Math.max(.04,.39*(1-dist/710));
  const pan=self?0:clamp((shot.x-own.x)/450,-.84,.84);
  const enemy=playableCells&&shot.slot==='drone';
  // Raise only nearby hostile beams; the master slider and limiter still apply.
  const level=enemy?Math.min(.70,vol*(shot.kind==='scout'?1.53:1.82)):vol;
  sfx.play(shot.slot==='drone'?'ion':'laser',level,pan,enemy?(shot.kind==='scout'?1.16:.80):shot.slot==='b'?.91:1);
  if(shot.blocked)sfx.play('roca',vol*.85,clamp((shot.x2-own.x)/460,-.8,.8));
 }
 const event=state.lastEvent;
 const key=event?event.type+'-'+event.t:null;
 if(key&&key!==lastMission&&now-event.t<580){
  const cue={ready:'derribo',carrying:'nucleo',dropped:'soltar',lost:'soltar',delivered:'entrega'}[event.type];
  if(cue)sfx.play(cue,event.type==='delivered'?.82:.56);
 }
 lastMission=key;
}
function makeView(canvas,width,height){
 const perf=monitor,startedAt=perf?performance.now():0;
 const ts=performance.now(),localTime=Date.now(),now=frozenAt??room?.now?.()??localTime,dt=Math.min(.06,(ts-lastFrame)/1000);lastFrame=ts;
 reconcileTarget();
 if((held||autoTarget)&&localTime>=nextHeld){shoot();nextHeld=localTime+(playableCells&&state.pilots[id]?.fit?100:550);}
 viewW=width;viewH=height;
 const dpr=width?canvas.width/width:1;
 const own=state.pilots[id],count=state.pilotCount??0,measurement=droneDistance(own,playableCells?findTarget(currentTarget()):state.drone);
 const demo=launch.lab||playableCells?room?.snapshot().demo:null;
 scoreAudio(own,now,dt);
 const mix=1-Math.exp(-dt*12);
 for(const [i,p] of [...Object.entries(state.pilots),...Object.entries(state.enemies??{}),[DRONE,state.drone]]){
  const v=motion[i]??={x:p.x,y:p.y};
  if(i===id&&host&&localFlight.sample(ts,v))continue;
  v.a=p.a;
  if(Math.hypot(p.x-v.x,p.y-v.y)>510){v.x=p.x;v.y=p.y;}
  else{v.x+=(p.x-v.x)*mix;v.y+=(p.y-v.y)*mix;}
 }
 if(demo?.border!=null&&!playableCells){
  // Tactical camera keeps every participant framed instead of following P01.
  cam.x=demo.border-25;cam.y=200+LAB_OFFSET.y;
 }else if(own){
  const at=motion[id];
  // Use the same pose for the host's ship and camera. Smoothing the camera
  // a second time makes the ship drift relative to the pointer and the view.
  if(host){cam.x=at.x;cam.y=at.y;}
  else{cam.x+=(at.x-cam.x)*mix;cam.y+=(at.y-cam.y)*mix;}
 }
 const sector=sectorOf(state.sector);
 const inCellLab=sector.id===LAB_SECTOR;
 const visibleView=labViewport(width,height,inCellLab&&!playableCells?$('flightAspect').value:touchMode?'tablet':'wide');
 scale=visibleView.zoom;
 cam.x=clamp(cam.x,visibleView.w/2,sector.w-visibleView.w/2);
 cam.y=clamp(cam.y,visibleView.h/2,sector.h-visibleView.h/2);
 steer(ts);
 for(const key of Object.keys(motion)){
  if(key!==DRONE&&!Object.hasOwn(state.pilots,key)&&!Object.hasOwn(state.enemies??{},key))delete motion[key];
 }
 if(localTime-last>120){last=localTime;sfx.readLevel();if(started){
  const stat=playableCells?'Celdas · Beta':launch.lab?'En laboratorio':count+' / 2 pilotos';if($('status').textContent!==stat)$('status').textContent=stat;
  const role=recovering??(playableCells?'Vuelo en red · 2 plazas':launch.lab?'Simulación aislada':continuing?'Al mando · sala abierta':inNetwork?(host?(count===2?'Anfitrión · invitado conectado':'Anfitrión · esperando invitado'):(own?'Invitado · conectado':'Esperando al anfitrión')):host?'Simulación en esta pestaña':(own?'Sincronizado':count===2?'Solo observación':'Conectando a la partida'));
  if($('role').textContent!==role)$('role').textContent=role;
  if(launch.lab&&!nativeCells)paintFlightDemo(demo);
  $('labDimensions').hidden=!inCellLab;
  setText('mapScale','Mapa '+sector.w+' × '+sector.h);
  if(inCellLab)setText('labDimensions','Mapa '+sector.w+' × '+sector.h+' · Celda '+LAB_CELL.w+' × '+LAB_CELL.h+' · Vista visible '+Math.round(visibleView.w)+' × '+Math.round(visibleView.h));
  setText('self',own?(demo&&!playableCells?'Azul · piloto automático':ownCallsign)+' · '+Math.ceil(own.hp)+'%':'Sin nave asignada');
  const banner=playableCells?'Sector 03 · Vuelo por Celdas':sectorTitle(sector.id)+' · '+sector.name;
  setText('sectorLabel',banner);
  const surfaceSector=String(state.sector);
  if(surface.dataset.sector!==surfaceSector)surface.dataset.sector=surfaceSector;
  const partner=state.partnerSector;
  $('partnerSector').hidden=nativeCells||partner==null;
  if(partner!=null)setText('partnerSector',inCellLab?'Compañero · mismo mapa':'Compañero · '+sectorTitle(partner));
  const nextGate=portalReady(state,own,id)?'Cruzar al '+sectorTitle(sector.gate.to).toLowerCase():'Ir al portal';
  const portal=$('portal');portal.hidden=!sector.gate;
  if(portal.getAttribute('aria-label')!==nextGate)portal.setAttribute('aria-label',nextGate);
  const gateReady=String(nextGate!=='Ir al portal');
  if(portal.dataset.ready!==gateReady)portal.dataset.ready=gateReady;
  setText('portalLabel',gateReady==='true'?'Cruzar '+String(sector.gate.to).padStart(2,'0'):'Portal');
  $('portal').disabled=!own?.hp;
  setText('position',own?'Pos. '+Math.round(own.x)+', '+Math.round(own.y)+(gesture?.steering?' · Cursor':''):'Pos. --');
  const nav=own?.hp?{
   routing:own.routeKind==='gate'?'Rumbo al portal':own.routeKind==='waypoint'?'Rumbo al destino':'Piloto automático',
   arrived:own.routeKind==='gate'?'En el portal':own.routeKind==='waypoint'?(own.routeGoal?.adjusted?'En el borde seguro':'Destino alcanzado'):'En la estación',
   blocked:'Ruta bloqueada',
  }[own.dockStatus]:null;
  const text=nav&&own.route?.length>1?nav+' · '+own.route.length+' tramos':nav;
  $('navigation').hidden=!nav;
  if($('navigation').textContent!==(text??''))$('navigation').textContent=text??'';
  const hp=own?.hp??0;if($('hp').value!==hp)$('hp').value=hp;
  const fitting=playableCells?own?.fit:null;
  $('shipFitReadout').hidden=!fitting;
  if(fitting){
   const profile=SHIP_PROFILES[fitting.profile];
   const shield=$('shipShield'),value=Math.floor(fitting.shield);
   if(shield.max!==profile.shield)shield.max=profile.shield;
   if(shield.value!==value)shield.value=value;
   setText('shipShieldText','Escudo '+value+'/'+profile.shield);
   setText('shipWeaponText',weaponOf(own).name+(fitting.weaponWait>0?' · Recargando':''));
  }
  setText('score',state.score.a+' : '+state.score.b);
  const targetId=currentTarget();
  $('laserStatus').hidden=!autoTarget;
  const laser=$('laserTouch'),label=autoTarget?'Cortar láser':'Láser';
  setText('laserLabel',label);
  const active=String(Boolean(autoTarget));
  if(laser.getAttribute('aria-pressed')!==active)laser.setAttribute('aria-pressed',active);
  laser.disabled=!own?.hp||(!targetId&&!autoTarget);
  setText('targetStatus',targetId?'Blanco: '+(playableCells?(enemyNames[findTarget(targetId).kind]??'Dron')+' · '+findTarget(targetId).hp+'/'+findTarget(targetId).maxHP:targetId===DRONE?'Dron hostil':'Piloto '+(state.pilots[targetId].slot==='a'?'Azul':'Ámbar')):'Sin blanco');
  const observedDrone=playableCells?findTarget(targetId):state.drone;
  const brief=playableCells&&observedDrone?.hp?enemyBriefs[observedDrone.kind]:null;
  $('enemyBrief').hidden=!brief;
  if(brief)setText('enemyBrief',brief);
  $('rangeLegend').hidden=!observedDrone?.hp;
  if(playableCells&&observedDrone){
   const territory=observedDrone.kind==='guard';
   $('detectRadius').parentElement.hidden=!territory;
   setText('detectText','Zona');
   setText('detectRadius',String(observedDrone.detect));setText('fireRadius',String(observedDrone.range));
  }
  $('distanceReadout').hidden=!measurement;
  if(measurement){
   if($('distanceReadout').dataset.zone!==measurement.zone)$('distanceReadout').dataset.zone=measurement.zone;
   if($('droneDistance').textContent!==measurement.text)$('droneDistance').textContent=measurement.text;
   const zoneLabel=playableCells?(measurement.zone==='fire'?'Al alcance de su disparo':'Fuera del alcance de su disparo'):{outside:'Fuera de detección',detect:'Zona de detección',fire:'Zona de disparo'}[measurement.zone];
   if($('distanceZone').textContent!==zoneLabel)$('distanceZone').textContent=zoneLabel;
   const alert=playableCells?observedDrone.alert===id&&observedDrone.alertUntil>now:observedDrone.alert?.id===id&&observedDrone.alert?.until>now;
   const disposition=observedDrone.kind==='scout'?'No dispara salvo que lo provoques':observedDrone.kind==='interceptor'?'Responde a la baliza':'Vigila su territorio';
   const awareness=observedDrone.mode==='scan'?'Escaneando: interrumpe la señal':observedDrone.mode==='investigate'?'Investiga la última posición conocida':observedDrone.mode==='withdraw'?'Vuelve a su base':observedDrone.mode==='retreat'?'Casco crítico: se está retirando':observedDrone.mode==='return'?'Regresa a su zona':observedDrone.aim?.id===id?'Está apuntando: esquiva':alert?'En alerta por tu disparo':observedDrone.tracking===id?'Te está siguiendo':observedDrone.tracking?'Sigue al otro piloto':playableCells?disposition:'Sin contacto';
   if($('droneAwareness').dataset.alert!==String(alert))$('droneAwareness').dataset.alert=String(alert);
   if($('droneAwareness').textContent!==awareness)$('droneAwareness').textContent=awareness;
  }
  const hostiles=Object.values(state.enemies??{}),enemyCount=hostiles.filter(d=>d.hp>0).length;
  if(playableCells){
   const cell=own?.x<LAB_CELL.w?'A':'B';
   const down=own?.hp?hostiles.filter(d=>!d.hp&&d.kind!=='interceptor'&&d.cell===cell):[];
   $('enemyReinforcements').hidden=!down.length;
   if(down.length){
    const left=Math.ceil((Math.min(...down.map(d=>d.back))-now)/1000);
    setText('enemyReinforcements',left>0?'Refuerzos en tu celda: ~'+left+' s':'Refuerzos: buscando un punto seguro');
   }
  }
  setText('droneState',playableCells?(enemyCount===1?'1 dron activo':enemyCount+' drones activos'):demo?.border!=null?'Sin NPC en este escenario':state.drone.hp?'Dron · '+state.drone.hp+'/160':'Dron destruido');
  setText('myDroneKills',String(state.selfStats?.droneKills??0));
  setText('myAssists',String(state.selfStats?.assists??0));
  setText('myDeliveries',String(state.selfStats?.deliveries??0));
  setText('droneScore',String(state.droneKills));
  setText('deliveries',String(state.deliveries));
  const mission=playableCells?'Fija y derriba los drones de tu celda':demo?.border!=null?'Cruce de celda en laboratorio':missionText(now);if($('mission').textContent!==mission)$('mission').textContent=mission;
  $('dock').disabled=!own?.hp;$('lockdrone').disabled=!own?.hp||!(playableCells?findTarget(localDrone())?.hp:state.drone.hp);
  $('respawn').disabled=!own||own.hp>0||own.back>now;
  $('fire').disabled=!own?.hp||(playableCells&&!targetId);
  if(localTime>tx){
   const down=Boolean(own&&!own.hp);
   setText('hint',down?'Nave destruida. Pulsa Reaparecer.':(playableCells?'Toca un dron para fijarlo y pulsa Láser. Doble clic para ataque continuo.':touchMode?touchHint:dflt));
   $('hint').parentElement.classList.toggle('hint-active',down);
  }
 }}
 return {state,sector:sectorOf(state.sector),id,own,motion,camera:cam,zoom:scale,width,height,radar:radarRect,
  target:currentTarget(),playableCells,now,canvas,dpr,perf,startedAt,ts,measurement,demo,inCellLab,visibleView};
}
function finishFrame(v){
 reveal.frame(Boolean(v.own));
 if(!v.perf)return;
 const end=performance.now();
 v.perf.frame(v.ts,end-v.startedAt);
 const m=v.perf.read(end);if(m)paintDebug(m,v.canvas,v.dpr);
}
function phaseError(){
 $('edition').textContent='No se pudo iniciar Phaser';setText('debugRenderer','No disponible');
 $('status').textContent='Motor no disponible';
 $('role').textContent='Recarga para volver a intentar';
 started=false;room?.close();
 document.documentElement.dataset.flightReveal='failed';
 bridge?.back?.('No se pudo iniciar el motor de vuelo. Intenta entrar de nuevo.');
}
try{
 if(!window.Phaser)phaseError();
 else startArena(window.Phaser,surface,makeView,(mode,version)=>{
  $('edition').textContent='Phaser '+version+' · '+mode;setText('debugRenderer',mode);
 },finishFrame,{withLab:launch.lab||playableCells});
}catch(error){
 console.error('No se pudo iniciar la arena Phaser',error);phaseError();
}
