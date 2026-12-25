import {enemyBrief,enemyProfiles} from '../cells/pve/domain/profiles.mjs?v=107';
import {cargoOf} from '../cells/ships/economy.mjs?v=107';
import {enemyDamage} from '../cells/missions/danger.mjs?v=107';
import {SHIP_PROFILES,guarded,WEAPONS,shieldCapacity,weaponOf} from '../cells/ships/loadout.mjs?v=107';
import {DRONE} from '../sim.js?v=107';

export const EMPTY_COMBAT_READOUT=Object.freeze({
 fitted:false,shield:0,maxShield:40,shieldStatus:'',weapon:'',target:'Sin blanco',brief:'',
});

function targetFields(cells,key,target,pilotTarget,targetName,own){
 if(!key||!target?.hp)return {target:'Sin blanco',brief:''};
 if(pilotTarget){
  const hull=SHIP_PROFILES[target.fit?.profile]?.hull??100;
  const shield=target.fit?Math.floor(target.fit.shield)+'/'+shieldCapacity(target.fit):'—';
  return {target:'Blanco: '+(targetName??'Piloto')+' · '+Math.ceil(target.hp)+'/'+hull,brief:'PvP · Escudo '+shield+(cargoOf(target).length?' · Núcleos a bordo: '+cargoOf(target).length:'')};
 }
 if(cells){
  const name=enemyProfiles[target.kind]?.name??'Dron';
  return {target:'Blanco: '+name+' · '+target.hp+'/'+target.maxHP,brief:enemyBrief(target.kind,enemyProfiles[target.kind]&&enemyDamage(enemyProfiles[target.kind],own))};
 }
 return {target:'Blanco: '+(key===DRONE?'Dron hostil':'Piloto '+(target.slot==='a'?'Azul':'Ámbar')),brief:''};
}

export function projectCombatReadout({cells=false,own=null,targetId=null,target=null,pilotTarget=false,targetName=null}={}){
 const aim=targetFields(cells,targetId,target,pilotTarget,targetName,own);
 const fit=cells?own?.fit:null;
 const profile=fit&&SHIP_PROFILES[fit.profile],weapon=fit&&WEAPONS[fit.weapon];
 if(!profile||!weapon)return {...EMPTY_COMBAT_READOUT,...aim};

 const maxShield=shieldCapacity(fit);
 const shieldStatus=own.hp>0&&guarded(own)?'Protección '+Math.ceil(fit.guardLeft/1000)+' s':own.hp>0&&fit.shield<maxShield?
  fit.shieldWait>0?'Recarga en '+Math.ceil(fit.shieldWait/1000)+' s':'Recuperando escudo':'';
 return {fitted:true,shield:Math.floor(fit.shield),maxShield,shieldStatus,
  weapon:weapon.name+(fit.weaponModule?' · '+weaponOf(own).damage+' daño':'')+(fit.weaponWait>0?' · Recargando':''),...aim};
}

// Use primitive values only. Identical snapshots never write a signal and
// smaller changes (e.g. a timer tick) do not dirty unrelated HUD bindings.
export function patchCombatSignals(signals,next){
 for(const key of Object.keys(EMPTY_COMBAT_READOUT)){
  if(signals[key].val!==next[key])signals[key].val=next[key];
 }
}
