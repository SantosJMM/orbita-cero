import {action,fresh,tick} from './sim.js?v=waypoint1-v40';
import {createWire} from './creator-lab/mock-wire.mjs?v=92';

const delayOptions=[3,9,18]; // One tick in this laboratory represents 50 ms.
import {LAB_SECTOR,labPoint} from './lab-geometry.js?v=2-v40';

const finalPoint=labPoint({x:1005,y:222});
const handoffId='H-01',impactId='I-01';

// The arena consumes a display projection. Neither peer receives the other's
// mutable simulation state: all handoff and combat data is a copied envelope.
export function createFlightCrossingWire({id,attackerId,initial,border}){
 const authorityWorld=()=>{const s=fresh(LAB_SECTOR);Object.assign(s.drone,{hp:0,back:Infinity});return s;};
 const A={arena:authorityWorld(),stage:'owns'},B={arena:authorityWorld(),stage:'idle',early:new Map(),applied:new Set()};
 A.arena.pilots[id]=structuredClone(initial);
 const wire=createWire({onEvent:(kind,m)=>{
  log.unshift({kind,type:m.type,from:m.from,to:m.to,pulse:wire.tick});
  if(log.length>8)log.pop();
 }});
 let now=0,delay=3,phase='approach',transferCount=0,damageCount=0,acknowledged=false;
 let frozen=null,impact=null,shot=null,attempts=0,duplicates=0,fired=false;
 const log=[];
 const send=(from,to,type,body,ticks=delay)=>wire.send(from,to,type,body,{delay:ticks});
 const ship=()=>A.arena.pilots[id]??B.arena.pilots[id]??frozen;
 const owns=()=>A.arena.pilots[id]?'A':B.arena.pilots[id]?'B':null;
 function acceptHit(packet){
  if(packet.handoff!==handoffId||packet.id!==impactId)return;
  if(!B.arena.pilots[id]){if(B.early.has(packet.id))duplicates++;else B.early.set(packet.id,packet);return;}
  if(B.applied.has(packet.id)){duplicates++;return;}
  const target=B.arena.pilots[id];
  if(target.life!==packet.life)return;
  B.applied.add(packet.id);
  target.hp=Math.max(0,target.hp-packet.damage);
  target.hurt=now+230;
  damageCount++;
 }
 wire.onMessage('A',m=>{
  if(m.from!=='B'||m.body.handoff!==handoffId)return;
  if(m.type==='ready'&&A.stage==='preparing'){
   const state=A.arena.pilots[id];
   frozen=structuredClone(state);
   delete A.arena.pilots[id];
   A.stage='committed';phase='in-transit';
   send('A','B','commit',{handoff:handoffId,state});
   // Combat can arrive ahead of the more expensive snapshot. It must wait
   // for the target's authority instead of changing a stale ghost.
   if(impact)resend();
  }else if(m.type==='confirmed'&&A.stage==='committed'){
   A.stage='done';acknowledged=true;
  }
 });
 wire.onMessage('B',m=>{
  if(m.from!=='A'||m.body.handoff!==handoffId)return;
  if(m.type==='prepare'&&B.stage==='idle'){
   B.stage='prepared';
   send('B','A','ready',{handoff:handoffId});
  }else if(m.type==='commit'&&B.stage==='prepared'){
   B.arena.pilots[id]=structuredClone(m.body.state);
   B.arena.pilots[id].seen=now;
   B.stage='owns';phase='crossed';transferCount++;
   action(B.arena,id,{kind:'waypoint',...finalPoint},now);
   for(const packet of B.early.values())acceptHit(packet);
   B.early.clear();
   send('B','A','confirmed',{handoff:handoffId});
  }else if(m.type==='impact'&&B.stage!=='idle'){
   acceptHit(m.body);
  }
 });
 function nativeFire(attacker){
  if(fired)return;
  fired=true;
  // A adjudicates the range, obstacle and cooldown using the native rules.
  // Its predicted shot is visual only; B commits the damage once it owns P01.
  const probe=authorityWorld();
  probe.pilots[id]=structuredClone(A.arena.pilots[id]);
  probe.pilots[attackerId]=structuredClone(attacker);
  const target=probe.pilots[id],hp=target.hp;
  action(probe,attackerId,{kind:'target',target:id,life:target.life},now);
  action(probe,attackerId,{kind:'fire',target:id,life:target.life},now);
  shot=probe.shots[0]??null;
  if(target.hp<hp)impact={handoff:handoffId,id:impactId,life:target.life,damage:hp-target.hp};
 }
 function resend(){
  if(!impact||A.stage==='preparing')return false;
  attempts++;
  send('A','B','impact',impact,Math.max(1,Math.floor(delay/2)));
  return true;
 }
 return {
  frame(t,dt,attacker){
   now=t;
   const owner=owns(),node=owner==='A'?A:owner==='B'?B:null;
   if(node){node.arena.pilots[id].seen=t;tick(node.arena,dt,t);}
   if(A.stage==='owns'&&ship().x>=border){
    nativeFire(attacker);
    action(A.arena,id,{kind:'stop'},now);
    A.stage='preparing';phase='preparing';
    send('A','B','prepare',{handoff:handoffId,life:ship().life});
   }
   wire.advance();
   if(phase==='crossed'&&ship().dockStatus==='arrived')phase='done';
  },
  project(){return structuredClone(ship());},
  drainShot(){const firedShot=shot;shot=null;return firedShot;},
  setDelay(ms){if(delayOptions.includes(ms/50))delay=ms/50;return delay*50;},
  toggleLink(){wire.setLink(!wire.linked);return wire.linked;},
  resend,
  inspect(){return {phase,cell:owns(),handoffs:transferCount,hits:damageCount,acknowledged,link:wire.linked,
   delay:delay*50,pending:wire.inspect().length,early:B.early.size,attempts,duplicates,events:log.slice(),hasImpact:Boolean(impact),
   owners:[...(A.arena.pilots[id]?['A']:[]),...(B.arena.pilots[id]?['B']:[])]};},
 };
}
