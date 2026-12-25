import {cargoOf,cargoValue,escortable,CORE_CREDITS,ESCORT_CREDITS,ESCORTED_DELIVERY_BONUS} from '../cells/ships/economy.mjs?v=108';
import {escortTarget,ESCORT_DISTANCE} from '../cells/missions/escort.mjs?v=108';
import {LAB_CELL,LAB_SECTOR} from '../lab-geometry.js?v=2-v40';
import {distance,docked} from '../sim.js?v=108';

// The HUD describes the same opportunity the simulator will validate. A
// selected contact is not a receipt and cannot award any credits locally.
export function projectEscortReadout({state,own,id,now}){
 const partner=Object.entries(state.pilots??{}).find(([key,p])=>key!==id&&p.hp&&p.fit)?.[1];
 const cargo=cargoOf(own),otherCargo=cargoOf(partner);
 const target=escortTarget({pilots:state.pilots,id,enemies:state.enemies,now});
 const reward=CORE_CREDITS+ESCORTED_DELIVERY_BONUS;
 let line='Recoge un núcleo. Entrega escoltada: '+reward+' cr. · Escolta: '+ESCORT_CREDITS+' cr.';
 if(!own?.hp)line='Reaparece para seguir con la misión.';
 else if(cargo.length)line=cargo.some(c=>c.escorted)?'Te escoltaron bien. Tu carga vale '+cargoValue(own)+' cr.':
  partner&&escortable(own)?'Llevas carga. Pide cobertura: cada núcleo protegido paga '+reward+' cr.':'Tu carga vale '+cargoValue(own)+' cr. en la estación.';
 if(own?.hp&&otherCargo.length){
  const near=distance(own,partner)<=ESCORT_DISTANCE&&(own.x<LAB_CELL.w)===(partner.x<LAB_CELL.w);
  const cover=!escortable(partner,own.progress?.escort?.lastCore)?'Su carga ya no paga más escoltas.':!near?'Acércate a tu compañero para escoltarlo.':
   docked(own,LAB_SECTOR)?'Sal del área segura para dar cobertura.':
   target?'Amenaza activa: intercepta con un disparo.':'Cubre a tu compañero. Interrumpe un escaneo o un disparo.';
  line=cargo.length?line+' '+cover:cover;
 }
 return {
  line,count:'Escoltas '+(own?.progress?.escort?.count??0)+' · Rescates protegidos '+(own?.progress?.escortedDeliveries??0),
  showLock:!!own?.hp&&otherCargo.length>0,canLock:!!target,
 };
}
