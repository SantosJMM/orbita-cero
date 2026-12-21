// Composition boundary for the cell node. The simulator owns game state;
// the snapshot adapter handles transport representation, not game decisions.
import {slots,cell,stats} from './pve/domain/profiles.mjs?v=1';
import {createCombat} from './pve/domain/combat.mjs?v=1';
import {encodeCombatSnapshot,receiveCombatSnapshot} from './pve/adapters/snapshot.mjs?v=1';

export {WAVE_DELAY,SCAN_MS,ENEMIES} from './pve/domain/profiles.mjs?v=1';
export {combatCommand} from './pve/domain/combat.mjs?v=1';

export function cellCombat({side,instance,restore}){
 const army={...restore?.army},replica={...restore?.replica},waves={...restore?.waves},remoteWaves={...restore?.remoteWaves},remoteShots={};
 const gates={...restore?.gates},remoteGates={...restore?.remoteGates};
 let shots=[],seq=restore?.seq??0;
 const rules=createCombat({army,waves,gates,readReplica:k=>replica[k],onBeam:beam});
 function takeAll(t,wasFollower){
  for(const k of slots)if(cell(k)!==side||wasFollower){
   if(replica[k])army[k]={...replica[k],hurt:0};
   else delete army[k];
  }
  for(const k of ['A','B'])if(k!==side||wasFollower){
   if(Number.isFinite(remoteWaves[k]))waves[k]=remoteWaves[k];
   if(Number.isFinite(remoteGates[k]))gates[k]=remoteGates[k];
  }
  shots=[];prune(t);
 }
 function follow(){shots=[];}
 function prune(t){shots=shots.filter(s=>s.until>t);}
 function beam(k,a,b,t,slot,blocked=false,kind){
  shots.push({seq:instance+':'+(++seq),x:a.x,y:a.y,x2:b.x,y2:b.y,slot,blocked,until:t+260,cell:k,...(kind?{kind}:{})});
  if(shots.length>8)shots.shift();
 }
 function step(pilots,dt,t,owns,exclude){
  prune(t);
  rules.step(pilots,dt,t,owns,exclude);
 }
 function packet(t,owns){
  return encodeCombatSnapshot({army,waves,gates,shots},t,owns);
 }
 function receive(data,t,allowed,idCheck){
  receiveCombatSnapshot({replica,remoteWaves,remoteGates,remoteShots},data,t,allowed,idCheck);
 }
 function view(t,owns){
  const enemies={};
  for(const k of slots){
   const d=(owns.includes(cell(k))?army:replica)[k];
   if(d){
    const {kind,maxHP,detect,range}=stats(k);
    enemies['enemy-'+k]={...d,kind,maxHP,detect,range,cell:cell(k)};
   }
  }
  return {enemies,shots:[...shots,...Object.values(remoteShots)].filter(s=>s.until>t)};
 }
 return {takeAll,follow,step,fire:rules.fire,packet,receive,view,save:()=>({army,replica,waves,remoteWaves,gates,remoteGates,seq})};
}
