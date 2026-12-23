import {projectEscortReadout} from './escort-readout.mjs?v=83r1';
import {CORE_CREDITS,creditsOf,moduleOffer} from '../cells/ships/economy.mjs?v=83r1';
import {MODULES,REINFORCED_SHIELD,WEAPON_AMPLIFIER,shieldCapacity,weaponOf} from '../cells/ships/loadout.mjs?v=82';
import {sectorTitle} from '../sectors.js?v=3-v40';
import {LAB_CELL} from '../lab-geometry.js?v=2-v40';

// Presentation only. Consumes the visible sector snapshot; never mutates it.
export function projectFlightReadout({
 state,own,id,sector,demo,measurement,visibleView,inCellLab,now,targetId,observedDrone,preferredEnemyAlive,
 gateAvailable,localMission,playableCells,nativeCells,launch,host,inNetwork,continuing,recovering,autoTarget,
 ownCallsign,steering,touchMode,hintPinned,touchHint,dflt,
}){
 const count=state.pilotCount??0;
 const text={},hidden={},disabled={},value={},data={},aria={},parentHidden={},parentClass={};
  const stat=playableCells?'Celdas · Beta':launch.lab?'En laboratorio':count+' / 2 pilotos';text.status=stat;
 const role=recovering??(playableCells?(demo?.run?(count>1?'Vuelo compartido · '+count+' pilotos':'Vuelo en solitario · 1 piloto'):'Preparando vuelo'):launch.lab?'Simulación aislada':continuing?'Al mando · sala abierta':inNetwork?(host?(count===2?'Anfitrión · invitado conectado':'Anfitrión · esperando invitado'):(own?'Invitado · conectado':'Esperando al anfitrión')):host?'Simulación en esta pestaña':(own?'Sincronizado':count===2?'Solo observación':'Conectando a la partida'));
 text.role=role;
 hidden.labDimensions=!inCellLab;
 text.mapScale='Mapa '+sector.w+' × '+sector.h;
 if(inCellLab)text.labDimensions='Mapa '+sector.w+' × '+sector.h+' · Celda '+LAB_CELL.w+' × '+LAB_CELL.h+' · Vista visible '+Math.round(visibleView.w)+' × '+Math.round(visibleView.h);
 text.self=own?(demo&&!playableCells?'Azul · piloto automático':ownCallsign)+' · '+Math.ceil(own.hp)+'%':'Sin nave asignada';
 const banner=playableCells?'Sector 03 · Vuelo por Celdas':sectorTitle(sector.id)+' · '+sector.name;
 text.sectorLabel=banner;
 const partner=state.partnerSector;
 hidden.partnerSector=nativeCells||partner==null;
 if(partner!=null)text.partnerSector=inCellLab?'Compañero · mismo mapa':'Compañero · '+sectorTitle(partner);
 const nextGate=gateAvailable?'Cruzar al '+sectorTitle(sector.gate.to).toLowerCase():'Ir al portal';
 hidden.portal=!sector.gate;
 aria.portal=nextGate;
 const gateReady=String(nextGate!=='Ir al portal');
 data.portal=gateReady;
 text.portalLabel=gateReady==='true'?'Cruzar '+String(sector.gate.to).padStart(2,'0'):'Portal';
 disabled.portal=!own?.hp;
 text.position=own?'Pos. '+Math.round(own.x)+', '+Math.round(own.y)+(steering?' · Cursor':''):'Pos. --';
 const nav=own?.hp?{
  routing:own.routeKind==='gate'?'Rumbo al portal':own.routeKind==='waypoint'?'Rumbo al destino':'Piloto automático',
  arrived:own.routeKind==='gate'?'En el portal':own.routeKind==='waypoint'?(own.routeGoal?.adjusted?'En el borde seguro':'Destino alcanzado'):'En la estación',
  blocked:'Ruta bloqueada',
 }[own.dockStatus]:null;
 const routeLabel=nav&&own.route?.length>1?nav+' · '+own.route.length+' tramos':nav;
 hidden.navigation=!nav;
 text.navigation=routeLabel??'';
 value.hp=own?.hp??0;
 text.score=state.score.a+' : '+state.score.b;
 hidden.laserStatus=!autoTarget;
 const label=autoTarget?'Cortar láser':'Láser';
 text.laserLabel=label;
 const active=String(Boolean(autoTarget));
 aria.laser=active;
 disabled.laserTouch=!own?.hp||(!targetId&&!autoTarget);

 hidden.rangeLegend=!observedDrone?.hp;
 if(playableCells&&observedDrone){
  const territory=observedDrone.kind==='guard';
  parentHidden.detectRadius=!territory;
  text.detectText='Zona';
  text.detectRadius=String(observedDrone.detect);text.fireRadius=String(observedDrone.range);
 }
 hidden.distanceReadout=!measurement;
 if(measurement){
  data.distance=measurement.zone;
  text.droneDistance=measurement.text;
  const zoneLabel=playableCells?(measurement.zone==='fire'?'Al alcance de su disparo':'Fuera del alcance de su disparo'):{outside:'Fuera de detección',detect:'Zona de detección',fire:'Zona de disparo'}[measurement.zone];
  text.distanceZone=zoneLabel;
  const alert=playableCells?observedDrone.alert===id&&observedDrone.alertUntil>now:observedDrone.alert?.id===id&&observedDrone.alert?.until>now;
  const disposition=observedDrone.kind==='scout'?'No dispara salvo que lo provoques':observedDrone.kind==='interceptor'?'Responde a la baliza':'Vigila su territorio';
  const awareness=observedDrone.mode==='scan'?'Escaneando: interrumpe la señal':observedDrone.mode==='investigate'?'Investiga la última posición conocida':observedDrone.mode==='withdraw'?'Vuelve a su base':observedDrone.mode==='retreat'?'Casco crítico: se está retirando':observedDrone.mode==='return'?'Regresa a su zona':observedDrone.aim?.id===id?'Está apuntando: esquiva':alert?'En alerta por tu disparo':observedDrone.tracking===id?'Te está siguiendo':observedDrone.tracking?'Sigue al otro piloto':playableCells?disposition:'Sin contacto';
  data.alert=String(alert);
  text.droneAwareness=awareness;
 }
 const hostiles=Object.values(state.enemies??{}),enemyCount=hostiles.filter(d=>d.hp>0).length;
 if(playableCells){
  const cell=own?.x<LAB_CELL.w?'A':'B';
  const down=own?.hp?hostiles.filter(d=>!d.hp&&d.kind!=='interceptor'&&d.cell===cell):[];
  hidden.enemyReinforcements=!down.length;
  if(down.length){
   const left=Math.ceil((Math.min(...down.map(d=>d.back))-now)/1000);
   text.enemyReinforcements=left>0?'Refuerzos en tu celda: ~'+left+' s':'Refuerzos: buscando un punto seguro';
  }
 }
 text.droneState=playableCells?(enemyCount===1?'1 dron activo':enemyCount+' drones activos'):demo?.border!=null?'Sin NPC en este escenario':state.drone.hp?'Dron · '+state.drone.hp+'/160':'Dron destruido';
 const progress=own?.progress,core=progress?.core;
 const hasFit=playableCells&&Boolean(own?.fit);
 hidden.flightEconomy=!hasFit;
 hidden.escortContract=!hasFit;
 if(hasFit){
  const contract=projectEscortReadout({state,own,id,now});
  text.escortStatus=contract.line;
  text.escortCount=contract.count;
  hidden.escortLock=!contract.showLock;
  disabled.escortLock=!contract.canLock;
  const balance=creditsOf(own);
  text.salvageBalance=balance+' créditos';
  text.salvageStatus=core?.carried?'Lleva el núcleo a la estación':core?'Núcleo recuperable en el radar':
   'Derriba un dron para recuperar su núcleo';
  hidden.salvageRoute=!own.hp||!core||core.carried;
  for(const {id,button,hint,benefit} of [
   {id:REINFORCED_SHIELD,button:'buyShield',hint:'shieldShopHint',benefit:()=> 'Capacidad máxima: '+shieldCapacity(own.fit)},
   {id:WEAPON_AMPLIFIER,button:'buyWeapon',hint:'weaponShopHint',benefit:()=>weaponOf(own).damage+' de daño por disparo'},
  ]){
   const item=MODULES[id],offer=moduleOffer(own,id);
   disabled[button]=offer!=='ready';
   text[button]=offer==='equipped'?item.name+' equipado':item.action+' · '+item.price+' cr.';
   text[hint]=offer==='equipped'?benefit():offer==='defeated'?'Reaparece antes de comprar.':
    offer==='funds'?(id===REINFORCED_SHIELD?'Entrega un núcleo para ganar '+CORE_CREDITS+' créditos.':'Faltan '+(item.price-balance)+' cr. · +'+item.damagePercent+'% daño'):
    offer==='station'?'Pulsa Estación para ir a comprar.':
    offer==='ready'?(id===WEAPON_AMPLIFIER?'Listo · +'+item.damagePercent+'% daño':'Listo para comprar.'):'Ranura no disponible.';
  }
 }
 text.myDroneKills=String((playableCells?progress?.kills:state.selfStats?.droneKills)??0);
 text.myAssists=String((playableCells?progress?.escort?.count:state.selfStats?.assists)??0);
 text.myDeliveries=String((playableCells?progress?.delivered:state.selfStats?.deliveries)??0);
 text.droneScore=String(state.droneKills);
 text.deliveries=String(state.deliveries);
 const mission=playableCells?(core?.carried?'Entrega el núcleo':core?'Recoge el núcleo marcado':'Fija y derriba los drones de tu celda'):demo?.border!=null?'Cruce de celda en laboratorio':localMission;text.mission=mission;
 disabled.dock=!own?.hp;disabled.lockdrone=!own?.hp||!(playableCells?preferredEnemyAlive:state.drone.hp);
 disabled.respawn=!own||own.hp>0||own.back>now;
 disabled.fire=!own?.hp||(playableCells&&!targetId);
 if(!hintPinned){
  const down=Boolean(own&&!own.hp);
  text.hint=down?'Nave destruida. Pulsa Reaparecer.':(playableCells?'Toca un dron para fijarlo y pulsa Láser. Doble clic para ataque continuo.':touchMode?touchHint:dflt);
  parentClass.hint=down;
  }
 return {text,hidden,disabled,value,data,aria,parentHidden,parentClass};
}
