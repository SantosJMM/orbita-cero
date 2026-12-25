// N pilots are identities, not A/B slots. A temporary elected browser runs
// the existing cell rules; the Site never calculates a hit or a credit.
import {action,docked,fresh,tick} from '../../sim.js?v=102';
import {LAB_SECTOR,LAB_CELL} from '../../lab-geometry.js?v=2-v40';
import {cellCombat,combatCommand} from '../cells-pve.mjs?v=105';
import {newFit,DEFAULT_SHIP,DEFAULT_WEAPON,startBoost,stepFit} from '../ships/loadout.mjs?v=100';
import {enlist} from '../ships/career.mjs?v=103';
import {careerOf,emptyProgress,salvage,settleSalvage,upgradeProgress} from '../ships/economy.mjs?v=105';
import {contractEvent,contractFall,defeatEvent,skipContract} from '../missions/contracts.mjs?v=98';
import {dangerDefeat,stepDanger} from '../missions/danger.mjs?v=105';
import {stats} from '../pve/domain/profiles.mjs?v=102';
import {pilotReturn,near} from '../pve/domain/arena.mjs?v=102';
import {createPilotCombat,pilotFireCommand} from '../pvp/domain/combat.mjs?v=105';
import {collectLoot,dropCargo} from '../pvp/domain/loot.mjs?v=105';
import {MAX_COMMAND_SEQ} from './checkpoint.mjs?v=105';
import {isPilotId} from '../../rtc-peer.js?v=96';
const safeNumber=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
export const multiCommand=raw=>pilotFireCommand(raw)??combatCommand(raw)??(['stop','dock','boost','skip-contract'].includes(raw?.kind)?{kind:raw.kind}:['waypoint','move','steer'].includes(raw?.kind)&&safeNumber(raw.x,0,3200)&&safeNumber(raw.y,0,2000)?{kind:raw.kind,x:raw.x,y:raw.y}:null);
export function multiSimulation({instance,clock=Date.now,restore=null}){
 const arena=fresh(LAB_SECTOR),parked=structuredClone(restore?.parked??{}),acks={...restore?.acks};
 arena.drone.hp=0;arena.drone.back=Infinity;
 if(restore?.pilots)arena.pilots=structuredClone(restore.pilots);
 for(const p of [...Object.values(arena.pilots),...Object.values(parked)])upgradeProgress(p.progress);
 const battle=cellCombat({side:'A',instance,restore:restore?.pve,onDefeat(ship,slot,enemy){
  if(!salvage(ship,slot,enemy))return;
  dangerDefeat(ship);
  contractEvent(ship.progress,defeatEvent(stats(slot).kind,enemy));
 }});
 let previous=clock(),roster=[],pvpShots=structuredClone(restore?.pvpShots??[]),pvpSeq=restore?.pvpSeq??0,loot=structuredClone(restore?.loot??[]);
 const pvp=createPilotCombat({pilots:arena.pilots,onDefeat:(ship,t)=>dropCargo(loot,ship,t),onBeam:(a,b,t,slot,blocked,weapon,shooter,target)=>{
  pvpShots.push({seq:instance+':pvp:'+ (++pvpSeq),x:a.x,y:a.y,x2:b.x,y2:b.y,slot,blocked,until:t+260,shooter,target,...(weapon==='heavy'?{kind:'heavy'}:{})});
  pvpShots=pvpShots.filter(shot=>shot.until+900>t).slice(-32);
 }});
 function seed(member,t,index){
  const cell=index%2?'B':'A',spot=pilotReturn[cell][Math.floor(index/2)%pilotReturn[cell].length];
  const offset=Math.floor(index/6)*24;
  const candidate={x:spot.x,y:Math.min(1930,spot.y+offset)};
  return { ...(near(candidate.x,candidate.y)?candidate:spot),slot:cell==='A'?'a':'b',seen:t,
   life:1,hp:100,a:cell==='A'?0:Math.PI,x2:null,y2:null,route:null,routeGoal:null,steerUntil:0,cool:0,hurt:0,back:0,
   fit:newFit({profile:DEFAULT_SHIP,weapon:member.weapon})??newFit({profile:DEFAULT_SHIP,weapon:DEFAULT_WEAPON})};
 }
 function members(next){
  roster=next.filter(x=>isPilotId(x.id));
  const online=new Set(roster.filter(x=>x.online).map(x=>x.id)),t=clock();
  for(const [id,p] of Object.entries(arena.pilots))if(!online.has(id)){
   action(arena,id,{kind:'stop'},t);parked[id]=p;delete arena.pilots[id];
  }
  // Someone removed from the flight gives up the parked ship too; otherwise
  // every past member would keep growing the checkpoint.
  const known=new Set(roster.map(x=>x.id));
  for(const record of [parked,acks])for(const id of Object.keys(record))if(!known.has(id))delete record[id];
  // A pilot who comes from another flight brings a newer career. Their old
  // ship here is out of date, so a new one takes its place.
  for(const [index,m] of roster.entries())if(m.online&&m.career){
   const old=arena.pilots[m.id]??parked[m.id];
   if((old?.career?.claim??0)>=m.career.claim)continue;
   arena.pilots[m.id]={...enlist(seed(m,t,index),m.career),life:(old?.life??0)+1};delete parked[m.id];
  }
  for(const [index,m] of roster.entries())if(m.online&&!arena.pilots[m.id]){
   arena.pilots[m.id]=parked[m.id]??seed(m,t,index);delete parked[m.id];
   arena.pilots[m.id].seen=t;
  }
 }
 function input(id,envelope){
  if(!arena.pilots[id]||!Number.isSafeInteger(envelope?.seq)||envelope.seq<1||envelope.seq>MAX_COMMAND_SEQ||envelope.seq<=(acks[id]??0))return false;
  const cmd=multiCommand(envelope.command);
  if(!cmd)return false;
  // The sequence cursor and the authoritative mutation are one checkpoint.
  acks[id]=envelope.seq;
  if(pilotFireCommand(cmd))return pvp.fire(id,cmd,clock());
  if(cmd.kind==='skip-contract'){skipContract(arena.pilots[id].progress??=emptyProgress());return true;}
  if(cmd.kind==='boost')return startBoost(arena.pilots[id]);
  if(combatCommand(cmd))return battle.fire(arena,id,cmd,clock(),['A','B']);
  action(arena,id,cmd,clock());return true;
 }
 function step(){
  const t=clock(),elapsed=Math.max(0,Math.min(1000,t-previous));previous=t;
  // Background tabs may deliver one timer per second. Run bounded fixed
  // substeps instead of making their ships fly six times slower.
  let ran=0;
  while(ran<elapsed){
   const ms=Math.min(50,elapsed-ran);ran+=ms;const at=t-elapsed+ran,dt=ms/1000;
   for(const p of Object.values(arena.pilots))p.seen=at;
   tick(arena,dt,at);
   for(const p of Object.values(arena.pilots))stepFit(p,dt);
   battle.step(arena.pilots,dt,at,['A','B']);
   for(const p of Object.values(arena.pilots)){
    if(!p.hp){dropCargo(loot,p,at);contractFall(p.progress);}
    else for(let sold=settleSalvage(p);sold>0;sold--)contractEvent(p.progress,'delivery');
    stepDanger(p,dt,docked(p,LAB_SECTOR));
   }
   loot=collectLoot(loot,arena.pilots,at);
  }
 }
 const save=()=>({pilots:structuredClone(arena.pilots),parked:structuredClone(parked),acks:{...acks},pve:battle.save(),loot:structuredClone(loot),pvpSeq,pvpShots:structuredClone(pvpShots.filter(shot=>shot.until+900>clock()))});
 const careers=()=>Object.fromEntries([...Object.entries(arena.pilots),...Object.entries(parked)].filter(([,p])=>p.career).map(([id,p])=>[id,{claim:p.career.claim,state:careerOf(p)}]));
 function view(){
  const now=clock(),b=battle.view(now,['A','B']);
  pvpShots=pvpShots.filter(s=>s.until+900>now);
  return {sectors:{1:{...arena,...b,shots:[...b.shots,...pvpShots.filter(s=>s.until>now)],pilots:structuredClone(arena.pilots),loot:structuredClone(loot)},2:fresh(2)},transits:0};
 }
 return {members,input,step,save,careers,view,cellOf:id=>arena.pilots[id]?.x<LAB_CELL.w?'A':'B'};
}
