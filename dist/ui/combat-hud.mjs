import van from '../vendor/van-1.6.2.min.js';
import {EMPTY_COMBAT_READOUT,patchCombatSignals,projectCombatReadout} from './combat-readout.mjs?v=2-v80';

const {div,span,progress}=van.tags;

export function mountCombatHud({target,brief,fitting}){
 const s=Object.fromEntries(Object.entries(EMPTY_COMBAT_READOUT).map(([key,value])=>[key,van.state(value)]));
 van.hydrate(target,()=>div({id:'targetStatus',class:'coords'},s.target));
 van.hydrate(brief,()=>div({id:'enemyBrief',hidden:()=>!s.brief.val},s.brief));
 van.hydrate(fitting,()=>div({
  id:'shipFitReadout',class:'shipFitReadout',hidden:()=>!s.fitted.val,
 },
  div(span({id:'shipShieldText'},()=>`Escudo ${s.shield.val}/${s.maxShield.val}`),
   span({id:'shipWeaponText'},s.weapon)),
  progress({id:'shipShield',max:s.maxShield,value:s.shield,'aria-label':'Escudo de la nave'}),
  span({id:'shipShieldState',hidden:()=>!s.shieldStatus.val},s.shieldStatus),
 ));
 return {update(input){patchCombatSignals(s,projectCombatReadout(input));}};
}
