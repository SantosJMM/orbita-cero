// Celdas PvE wire codec. Relative deadlines permit takeover on another clock.
import {WAVE_DELAY,SPAWN_GAP,MAX_DOWN,ALERT_MS,ESCAPE_REPLAN,SCAN_MS,SEARCH_MS,SCAN_COOLDOWN,MODES,slots,cell,stats,slotFor,enemyProfiles} from '../domain/profiles.mjs?v=3-v72';
import {bounds,positions,rangeCell,copyPoint} from '../domain/arena.mjs?v=3-v72';

import {mobile,otherCell,scoutBounds,seam,transferAge,unitCell} from '../domain/scout-transfer.mjs?v=3-v72';

const number=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const pos=p=>p&&number(p.x,0,3200)&&number(p.y,0,2000);
const valid=(d,k)=>d&&number(d.x,...(mobile(k)?scoutBounds(unitCell(k,d)):bounds(k)))&&number(d.y,34,1966)&&number(d.a,-20,20)&&
 number(d.hp,0,stats(k).maxHP)&&Number.isSafeInteger(d.life)&&d.life>0&&number(d.wait,0,18000)&&number(d.cooldown,0,2200);

export function encodeCombatSnapshot({army,waves,gates,shots},t,owns){
 const units={},next={},gap={};
 for(const k of owns){
  if(waves[k]!=null)next[k]=Math.max(0,waves[k]-t);
  if(gates[k]!=null)gap[k]=Math.max(0,gates[k]-t);
 }
 for(const k of slots){
  const d=army[k];if(!d||!owns.includes(unitCell(k,d)))continue;
  const {x,y,a,hp,life,tracking,home,returning}=d;
  units[k]={x,y,a,hp,life,tracking,home,returning,mode:d.mode,wait:Math.max(0,d.back-t),cooldown:Math.max(0,d.cool-t),flashing:d.hurt>t,...(!hp?{downFor:Math.min(MAX_DOWN,Math.max(0,t-(d.downAt??t)))}:{}),
   ...(Number.isSafeInteger(d.patrol)?{patrol:d.patrol}:{}),
   ...(mobile(k)&&d.handoff?{owner:unitCell(k,d),handoff:d.handoff,offered:d.offered===true}:{}),
   ...(mobile(k)&&d.travel?{travel:true}:{}),
   ...(d.scan?{scan:{...d.scan,wait:Math.max(0,d.scan.at-t),at:undefined}}:{}),
   ...(d.scanAfter>t?{scanAfter:d.scanAfter-t}:{}),
   ...(d.report&&hp?{report:d.report,search:Math.max(-SEARCH_MS,d.searchUntil-t)}:{}),
   ...(d.retired?{retired:true}:{}),
   ...(d.aim?{aim:{x:d.aim.x,y:d.aim.y,id:d.aim.id,life:d.aim.life,wait:Math.max(0,d.aim.at-t)}}:{}),
   ...(d.alert&&d.alertUntil>t?{provoked:{id:d.alert,life:d.alertLife,wait:d.alertUntil-t}}:{}),
   ...(d.escape?{escape:copyPoint(d.escape),escapeWait:Math.max(0,(d.escapeAt??t)-t)}:{})};
 }
 return {units,next,gap,shots:shots.filter(s=>s.until>t&&owns.includes(s.cell)).slice(-4)};
}
export function receiveCombatSnapshot({replica,remoteWaves,remoteGates,remoteShots},data,t,allowed,idCheck){
 for(const c of allowed){
  if(number(data?.next?.[c],0,WAVE_DELAY))remoteWaves[c]=t+data.next[c];
  if(number(data?.gap?.[c],0,SPAWN_GAP))remoteGates[c]=t+data.gap[c];
 }
 for(const k of slots){
  const d=data?.units?.[k];
  if(!d)continue;
  const moving=mobile(k);
  const versioned=moving&&Number.isSafeInteger(d.handoff)&&d.handoff>0&&d.handoff<1e9;
  if(moving&&(d.handoff!=null||d.owner!=null||d.offered!=null)&&!versioned)continue;
  const epoch=versioned?d.handoff:0,offered=versioned&&d.offered===true;
  const owner=(epoch-Number(offered))%2===0?cell(k):otherCell(cell(k));
  if(!allowed.includes(owner)||(versioned&&d.owner!==owner)||!valid(d,k))continue;
  if(offered&&(d.x!==seam||!d.hp))continue;
  if(moving&&replica[k]&&transferAge({handoff:epoch,offered})<transferAge(replica[k]))continue;
  const {x,y,a,hp,life}=d,z=d.aim;
  const aim=pos(z)&&idCheck(z.id)&&Number.isSafeInteger(z.life)&&z.life>0&&number(z.wait,0,stats(k).wind)?
   {...copyPoint(z),id:z.id,life:z.life,at:t+z.wait}:null;
  const provoked=d.provoked,wasHit=provoked&&idCheck(provoked.id)&&Number.isSafeInteger(provoked.life)&&provoked.life>0&&number(provoked.wait,0,ALERT_MS);
  const escaping=pos(d.escape)&&rangeCell(d.escape,owner)&&number(d.escapeWait,0,ESCAPE_REPLAN);
  const contact=(p)=>pos(p)&&(moving||rangeCell(p,owner))&&idCheck(p.id)&&Number.isSafeInteger(p.life)&&p.life>0;
  const scan=stats(k).kind==='scout'&&contact(d.scan)&&number(d.scan.wait,0,SCAN_MS)?{...copyPoint(d.scan),id:d.scan.id,life:d.scan.life,at:t+d.scan.wait}:null;
  const pursuit=stats(k).kind==='interceptor'&&contact(d.report)&&number(d.search,-SEARCH_MS,SEARCH_MS);
  replica[k]={x,y,a,hp,life,scan,
   ...(versioned?{owner,handoff:epoch,offered}:{}),...(moving&&d.travel===true?{travel:true}:{}),patrol:number(d.patrol,0,3)&&Number.isInteger(d.patrol)?d.patrol:0,
   scanAfter:number(d.scanAfter,0,SCAN_COOLDOWN)?t+d.scanAfter:0,retired:d.retired===true,
   ...(pursuit?{report:{...copyPoint(d.report),id:d.report.id,life:d.report.life},searchUntil:t+d.search}:{}),mode:MODES.includes(d.mode)?d.mode:'patrol',home:pos(d.home)&&rangeCell(d.home,owner)?copyPoint(d.home):positions[moving?slotFor(owner,stats(k).kind):k][0],
   returning:d.returning===true,aim,tracking:idCheck(d.tracking)?d.tracking:null,back:t+d.wait,cool:t+d.cooldown,hurt:d.flashing===true?t+170:0,
   ...(!hp&&number(d.downFor,0,MAX_DOWN)?{downAt:t-d.downFor}:{}),
   ...(wasHit?{alert:provoked.id,alertLife:provoked.life,alertUntil:t+provoked.wait}:{}),
   ...(escaping?{escape:copyPoint(d.escape),escapeAt:t+d.escapeWait}:{})};
 }
 for(const s of Array.isArray(data?.shots)?data.shots.slice(0,4):[]){
  if(!s||!allowed.includes(s.cell)||typeof s.seq!=='string'||!/^[-a-f0-9]+:[0-9]+$/.test(s.seq)||s.seq.length>56||
    !['a','b','labB','drone'].includes(s.slot)||!['x','y','x2','y2'].every(k=>number(s[k],0,3200)))continue;
  if(!Object.hasOwn(remoteShots,s.seq))remoteShots[s.seq]={seq:s.seq,x:s.x,y:s.y,x2:s.x2,y2:s.y2,slot:s.slot,
   kind:(Object.hasOwn(enemyProfiles,s.kind)||s.kind==='heavy')?s.kind:undefined,blocked:s.blocked===true,until:t+230};
 }
 for(const [id,s] of Object.entries(remoteShots))if(s.until<t-500)delete remoteShots[id];
}
