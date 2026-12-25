import {CORE_CREDITS,ESCORT_CREDITS,ESCORTED_DELIVERY_BONUS} from '../cells/ships/economy.mjs?v=101';
import {escortTarget,ESCORT_DISTANCE} from '../cells/missions/escort.mjs?v=101';
import {LAB_CELL,LAB_SECTOR} from '../lab-geometry.js?v=2-v40';
import {distance,docked} from '../sim.js?v=101';

// The HUD describes the same opportunity the simulator will validate. A
// selected contact is not a receipt and cannot award any credits locally.
export function projectEscortReadout({state,own,id,now}){
 const partner=Object.entries(state.pilots??{}).find(([key,p])=>key!==id&&p.hp&&p.fit)?.[1];
 const ownCore=own?.progress?.core,otherCore=partner?.progress?.core;
 const target=escortTarget({pilots:state.pilots,id,enemies:state.enemies,now});
 const reward=CORE_CREDITS+ESCORTED_DELIVERY_BONUS;
 let line='Recoge un núcleo. Entrega escoltada: '+reward+' cr. · Escolta: '+ESCORT_CREDITS+' cr.';
 if(!own?.hp)line='Reaparece para seguir con la misión.';
 else if(ownCore?.looted)line='Llevas un núcleo suelto. Entrégalo por '+CORE_CREDITS+' cr. antes de que te derriben.';
 else if(ownCore?.carried)line=ownCore.escorted?'Te escoltaron bien. Entrega tu núcleo por '+reward+' cr.':
  partner?'Transportas un núcleo. Pide cobertura para ganar '+reward+' cr.':'Entrega tu núcleo por '+CORE_CREDITS+' cr. sin escolta.';
 if(own?.hp&&otherCore?.carried){
  const near=distance(own,partner)<=ESCORT_DISTANCE&&(own.x<LAB_CELL.w)===(partner.x<LAB_CELL.w);
  const cover=otherCore.looted?'Un núcleo suelto no paga escolta.':otherCore.escorted?'Este núcleo ya tuvo escolta.':!near?'Acércate a tu compañero para escoltarlo.':
   docked(own,LAB_SECTOR)?'Sal del área segura para dar cobertura.':
   target?'Amenaza activa: intercepta con un disparo.':'Cubre a tu compañero. Interrumpe un escaneo o un disparo.';
  line=ownCore?.carried?line+' '+cover:cover;
 }
 return {
  line,count:'Escoltas '+(own?.progress?.escort?.count??0)+' · Rescates protegidos '+(own?.progress?.escortedDeliveries??0),
  showLock:!!own?.hp&&!!otherCore?.carried,canLock:!!target,
 };
}
