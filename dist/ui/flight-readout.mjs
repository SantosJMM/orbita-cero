import {projectEscortReadout} from './escort-readout.mjs?v=107';
import {salvageGoal} from '../cells/pvp/domain/loot.mjs?v=107';
import {pvpOf,cargoOf,cargoValue,waitingOf,BOUNTY_CREDITS,bountyFor,bountyOn,creditsOf,deliveriesOf} from '../cells/ships/economy.mjs?v=107';
import {sectorTitle} from '../sectors.js?v=3-v40';
import {RANGE,docked} from '../sim.js?v=107';
import {contractOf} from '../cells/missions/contracts.mjs?v=98';
import {MAX_LEVEL,dangerLevel,pendingCredits} from '../cells/missions/danger.mjs?v=107';
import {canBoost,gearLevel,guarded,holdOf,hullOf} from '../cells/ships/loadout.mjs?v=107';
import {LAB_CELL} from '../lab-geometry.js?v=2-v40';

export const pointsText=n=>n+(n===1?' punto':' puntos')+' y '+n*BOUNTY_CREDITS+' cr.';
// Presentation only. Consumes the visible sector snapshot; never mutates it.
export function projectFlightReadout({
 state,own,id,sector,demo,measurement,visibleView,inCellLab,now,targetId,observedDrone,preferredEnemyAlive,
 gateAvailable,localMission,playableCells,pilotTarget=false,launch,host,inNetwork,continuing,recovering,autoTarget,
 ownCallsign,steering,touchMode,
}){
 const count=state.pilotCount??0;
 const text={},hidden={},disabled={},value={},data={},aria={},parentHidden={},parentClass={};
  const stat=playableCells?'En vuelo':launch.lab?'En laboratorio':count+' / 2 pilotos';text.status=stat;
 const role=recovering??(playableCells?(demo?.run?(count>1?'Vuelo compartido · '+count+' pilotos':'Vuelo en solitario · 1 piloto'):'Preparando vuelo'):launch.lab?'Simulación aislada':continuing?'Servidor abierto':inNetwork?(host?(count===2?'Anfitrión · invitado conectado':'Anfitrión · esperando invitado'):(own?'Invitado · conectado':'Esperando al anfitrión')):own?'Conectado':'Conectando a la partida');
 text.role=role;
 hidden.labDimensions=!inCellLab;
 text.mapScale='Mapa '+sector.w+' × '+sector.h;
 if(inCellLab)text.labDimensions='Mapa '+sector.w+' × '+sector.h+' · Celda '+LAB_CELL.w+' × '+LAB_CELL.h+' · Vista visible '+Math.round(visibleView.w)+' × '+Math.round(visibleView.h);
 text.self=own?(demo&&!playableCells?'Azul · piloto automático':ownCallsign):'Sin nave asignada';
 const banner=playableCells?'Sector 03 · Espacio abierto':sectorTitle(sector.id)+' · '+sector.name;
 text.sectorLabel=banner;
 text.hullText=own?Math.ceil(own.hp/hullOf(own)*100)+'%':'—';
 const partner=state.partnerSector;
 hidden.partnerSector=playableCells||partner==null;
 if(partner!=null)text.partnerSector=inCellLab?'Compañero · mismo mapa':'Compañero · '+sectorTitle(partner);
 const nextGate=gateAvailable?'Cruzar al '+sectorTitle(sector.gate.to).toLowerCase():'Ir al portal';
 hidden.portal=!sector.gate;
 aria.portal=nextGate;
 const gateReady=String(nextGate!=='Ir al portal');
 data.portal=gateReady;
 text.portalLabel=gateReady==='true'?'Cruzar '+String(sector.gate.to).padStart(2,'0'):'Portal';
 disabled.portal=!own?.hp;
 hidden.boost=!playableCells;
 const boostWait=own?.fit?.boostWait??0;
 disabled.boost=!canBoost(own);
 text.boostLabel=boostWait>0?'Listo en '+Math.ceil(boostWait/1000)+' s':'Impulso';
 text.position=own?'Pos. '+Math.round(own.x)+', '+Math.round(own.y):'Pos. --';
 const nav=own?.hp?steering?'Pilotaje manual':{
  routing:own.routeKind==='gate'?'Rumbo al portal':own.routeKind==='waypoint'?'Rumbo al destino':'Piloto automático',
  arrived:own.routeKind==='gate'?'En el portal':own.routeKind==='waypoint'?(own.routeGoal?.adjusted?'En el borde seguro':'Destino alcanzado'):'En la estación',
  blocked:'Ruta bloqueada',
 }[own.dockStatus]:null;
 const routeLabel=nav&&!steering&&own.route?.length>1?nav+' · '+own.route.length+' tramos':nav;
 hidden.navigation=!nav;
 text.navigation=routeLabel??'';
 value.hp=own?own.hp/hullOf(own)*100:0;
 text.score=state.score.a+' : '+state.score.b;
 hidden.pvpStats=!playableCells;
 const pvp=pvpOf(own);
 text.pvpStats='PvP · Puntos '+pvp.bounties+' · Bajas '+pvp.kills+' · Derrotas '+pvp.deaths;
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
  text.detectRadius=String(observedDrone.detect);text.fireRadius=String(pilotTarget?RANGE:observedDrone.range);
 }
 hidden.distanceReadout=!measurement;
 if(measurement){
  data.distance=measurement.zone;
  text.droneDistance=measurement.text;
  const zoneLabel=pilotTarget?(docked(own,state.sector)||docked(observedDrone,state.sector)?'Zona segura':measurement.zone==='fire'?'En alcance de combate':'Fuera de alcance'):playableCells?(measurement.zone==='fire'?'Al alcance de su disparo':'Fuera del alcance de su disparo'):{outside:'Fuera de detección',detect:'Zona de detección',fire:'Zona de disparo'}[measurement.zone];
  text.distanceZone=zoneLabel;
  const bounty=pilotTarget?bountyFor(own,observedDrone):0;
  const alert=playableCells?observedDrone.alert===id&&observedDrone.alertUntil>now:observedDrone.alert?.id===id&&observedDrone.alert?.until>now;
  const disposition=observedDrone.kind==='scout'?'No dispara salvo que lo provoques':observedDrone.kind==='interceptor'?'Acude cuando otro dron pide ayuda':'Vigila su territorio';
  const awareness=observedDrone.mode==='scan'?'Está escaneando: dispárale para interrumpirlo':observedDrone.mode==='investigate'?'Investiga la última posición conocida':observedDrone.mode==='withdraw'?'Vuelve a su base':observedDrone.mode==='retreat'?'Casco crítico: se está retirando':observedDrone.mode==='return'?'Regresa a su zona':observedDrone.aim?.id===id?'Está apuntando: cambia de rumbo':alert?'En alerta por tu disparo':observedDrone.tracking===id?'Te está siguiendo':observedDrone.tracking?'Sigue al otro piloto':playableCells?disposition:'Sin contacto';
  data.alert=String(alert);
  text.droneAwareness=pilotTarget?'Piloto de nivel '+gearLevel(observedDrone)+' (tú, '+gearLevel(own)+') · '+(guarded(observedDrone)?'acaba de reaparecer, aún no puedes dañarlo':!bountyOn(observedDrone)?'sin puntos hasta su próxima entrega':bounty?'vale '+pointsText(bounty):'sin puntos: tu equipo es muy superior'):awareness;
 }
 const hostiles=Object.values(state.enemies??{}),enemyCount=hostiles.filter(d=>d.hp>0).length;
 if(playableCells){
  const cell=own?.x<LAB_CELL.w?'A':'B';
  const down=own?.hp?hostiles.filter(d=>!d.hp&&d.kind!=='interceptor'&&d.cell===cell):[];
  hidden.enemyReinforcements=!down.length;
  if(down.length){
   const left=Math.ceil((Math.min(...down.map(d=>d.back))-now)/1000);
   text.enemyReinforcements=left>0?'Refuerzos en tu celda: ~'+left+' s':'Refuerzos a punto de llegar';
  }
 }
 text.droneState=playableCells?(enemyCount===1?'1 dron activo':enemyCount+' drones activos'):demo?.border!=null?'Sin drones en este escenario':state.drone.hp?'Dron · '+state.drone.hp+'/160':'Dron destruido';
 const progress=own?.progress,carried=cargoOf(own).length,waiting=waitingOf(own).length;
 const hasFit=playableCells&&Boolean(own?.fit);
 hidden.flightEconomy=!hasFit;
 hidden.flightSalvage=!hasFit;
 hidden.escortContract=!hasFit;
 hidden.pilotContract=!hasFit;
 const danger=playableCells?dangerLevel(own):0;
 hidden.dangerLine=!danger;
 text.dangerLine=danger?'Peligro '+danger+'/'+MAX_LEVEL+' · +'+pendingCredits(own)+' cr.':'';
 if(hasFit){
  const escort=projectEscortReadout({state,own,id,now});
  text.escortStatus=escort.line;
  text.escortCount=escort.count;
  hidden.escortLock=!escort.showLock;
  disabled.escortLock=!escort.canLock;
  const balance=creditsOf(own);
  text.salvageBalance=balance+' créditos';
  const contract=contractOf(progress);
  text.contractPay='+'+contract.pay+' cr.';
  text.contractLine=contract.line+(contract.goal>1?' · '+contract.count+' de '+contract.goal:'');
  const goal=salvageGoal(own,state.loot);
  text.salvageStatus=(carried?'Bodega '+carried+'/'+holdOf(own)+' · '+cargoValue(own)+' cr. '+(carried>=holdOf(own)?'Está llena.':waiting?waiting+' por recoger.':''):
   waiting?(waiting>1?'Tienes '+waiting+' núcleos por recoger.':'Tienes un núcleo por recoger.'):
   goal?'Hay un núcleo suelto: recógelo antes que otro piloto':
   'Derriba drones y recoge sus núcleos');
  hidden.salvageRoute=!goal;

 }
 text.myDroneKills=String((playableCells?progress?.kills:state.selfStats?.droneKills)??0);
 text.myAssists=String((playableCells?progress?.escort?.count:state.selfStats?.assists)??0);
 text.myDeliveries=String((playableCells?deliveriesOf(own):state.selfStats?.deliveries)??0);
 text.droneScore=String(state.droneKills);
 text.deliveries=String(state.deliveries);
 const mission=playableCells?(carried?'Vende tu carga':waiting?'Recoge tus núcleos':'Caza de núcleos'):demo?.border!=null?'Cruce de celda en laboratorio':localMission;text.mission=mission;
 disabled.dock=!own?.hp;disabled.lockdrone=!own?.hp||!(playableCells?preferredEnemyAlive:state.drone.hp);
 disabled.respawn=!own||own.hp>0||own.back>now;
 disabled.fire=!own?.hp||(playableCells&&!targetId);

 return {text,hidden,disabled,value,data,aria,parentHidden,parentClass};
}
