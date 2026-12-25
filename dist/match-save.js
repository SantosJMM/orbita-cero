import {isPilotId} from './rtc-peer.js?v=96';
import {allPilots,newWorld,worldSnapshot,joinWorld,pilotFor,sectorFor,leaveWorld} from './world.js?v=106';
import {SECTOR_IDS,sectorOf} from './sectors.js?v=3-v40';
import {MAP_REVISION} from './lab-geometry.js?v=2-v40';
const PREFIX='orbita-cero:phaser:match:v1:';
export const SAVE_EVERY=2000;

// V1 saved a single arena. Upgrade on read so existing browser saves
// can be resumed without changing the storage key or deleting originals.
function upgrade(state){
 // Saves made before ships had a hold keep their single core.
 const withHold=({core,...zone})=>({...zone,cores:zone.cores??(core?[core]:[])});
 if(state?.sectors&&SECTOR_IDS.every(id=>state.sectors[id])){
  if(SECTOR_IDS.some(id=>!state.sectors[id].cores))
   state={...state,sectors:Object.fromEntries(SECTOR_IDS.map(id=>[id,withHold(state.sectors[id])]))};
 }else if(state?.pilots&&!state.cores)state=withHold(state);
 if(worldSnapshot(state)){
  if(state.mapRevision!==undefined&&state.mapRevision!==MAP_REVISION)return null;
  return state.mapRevision===MAP_REVISION?state:{...state,mapRevision:MAP_REVISION};
 }
 if(state?.sectors||!state?.pilots||!state.drone)return null;
 const world=newWorld();world.sectors[1]={...state,sector:1};
 return worldSnapshot(world)?world:null;
}
function usable(world){
 if(!world)return false;
 const pilots=allPilots(world),keys=Object.keys(pilots);
 const validShip=p=>p&&['x','y','a','hp','life'].every(key=>Number.isFinite(p[key]));
 return keys.length===2&&keys.every(key=>isPilotId(key)&&validShip(pilots[key]))&&
  ['a','b'].every(slot=>keys.some(k=>pilots[k]?.slot===slot))&&
  SECTOR_IDS.every(id=>{
   const s=world.sectors[id];
   return validShip(s.drone)&&Number.isSafeInteger(s.score.a)&&Number.isSafeInteger(s.score.b);
  });
}
export function seedCheckpoint(id,now=Date.now()){
 const world=newWorld();joinWorld(world,id,now);joinWorld(world,crypto.randomUUID(),now);
 return {...makeCheckpoint(world,now),hostSlot:'a',managed:true};
}
const revision=p=>Number.isSafeInteger(p?.progressRev)&&p.progressRev>=0?p.progressRev:0;
export function recordProgress(p){if(p)p.progressRev=Math.min(Number.MAX_SAFE_INTEGER,revision(p)+1);}
export function arrivalFrom(checkpoint){
 const saved=checkpoint?.state;
 if(!checkpoint?.managed||!usable(saved))return null;
 const id=Object.keys(allPilots(saved)).find(id=>pilotFor(saved,id).slot===checkpoint.hostSlot);
 if(!id)return null;
 const p=pilotFor(saved,id);
 return {slot:p.slot,sector:sectorFor(saved,id),rev:revision(p),x:p.x,y:p.y,a:p.a};
}
// Reconcile only the returning pilot's flight position. World state,
// encounter statistics and cargo always stay with the current simulator.
export function reconcileArrival(world,id,arrival,now){
 const p=pilotFor(world,id);
 if(!p||!arrival||p.slot!==arrival.slot||!SECTOR_IDS.includes(arrival.sector)||
  !Number.isSafeInteger(arrival.rev)||arrival.rev<=revision(p)||
  !['x','y','a'].every(key=>Number.isFinite(arrival[key]))||
  arrival.x<34||arrival.x>sectorOf(arrival.sector).w-34||arrival.y<34||arrival.y>sectorOf(arrival.sector).h-34||
  sectorOf(arrival.sector).rocks.some(r=>Math.hypot(r.x-arrival.x,r.y-arrival.y)<r.r+11))return false;
 leaveWorld(world,id,now);
 world.sectors[arrival.sector].pilots[id]={...p,x:arrival.x,y:arrival.y,a:arrival.a,seen:now,
  progressRev:arrival.rev,visit:(p.visit??0)+1,x2:null,y2:null,route:null,routeGoal:null,steerUntil:0,detourRetry:0,
  dockStatus:null,routeKind:null,target:null,targetLife:null};
 return true;
}
export function makeCheckpoint(state,at){
 const world=upgrade(state);
 if(!Number.isFinite(at)||!usable(world))return null;
 return {at,state:structuredClone(world)};
}

// Offline time does not advance either sector. A fresh connection reclaims
// a saved seat by slot, not by stale tab ID, even when pilots are apart.
export function restoreCheckpoint(checkpoint,host,guest,now,hostSlot=checkpoint?.hostSlot??'a'){
 const saved=upgrade(checkpoint?.state);
 if(!Number.isFinite(checkpoint?.at)||!usable(saved))return null;
 const world=structuredClone(saved),delta=now-checkpoint.at;
 const remap=new Map(Object.entries(allPilots(world)).map(([id,p])=>[id,p.slot===hostSlot?host:guest]));
 const toNew=id=>remap.get(id)??null;
 const shift=n=>Number.isFinite(n)&&n!==0?n+delta:0;
 for(const id of SECTOR_IDS){
  const state=world.sectors[id];
  state.pilots=Object.fromEntries(Object.entries(state.pilots).map(([old,p])=>[toNew(old),{
   ...p,seen:now,back:shift(p.back),cool:shift(p.cool),hurt:shift(p.hurt),
   x2:null,y2:null,steerUntil:0,route:null,routeGoal:null,detourRetry:0,dockStatus:null,routeKind:null,target:null,targetLife:null,
  }]));
  const d=state.drone;
  Object.assign(d,{cool:shift(d.cool),hurt:shift(d.hurt),back:shift(d.back),tracking:toNew(d.tracking),chase:null});
  d.alert=d.alert&&toNew(d.alert.id)?{...d.alert,id:toNew(d.alert.id),until:shift(d.alert.until)}:null;
  for(const core of state.cores)Object.assign(core,{carrier:toNew(core.carrier),dropped:shift(core.dropped),expires:shift(core.expires)});
  if(state.lastEvent)state.lastEvent.t=Math.min(shift(state.lastEvent.t),now-1000);
  state.shots=[];
 }
 return world;
}
// Prepared replicas are deliberately separate from playable saves: after a
// reload only a matching lobby rotation may promote a staged snapshot.
export function replicaStore(storage){
 const key=id=>'orbita-cero:replica:v1:'+id;
 return {
  read(id){
   if(!isPilotId(id))return null;
   try{
    const record=JSON.parse(storage.getItem(key(id)));
    return isPilotId(record?.lease)&&['a','b'].includes(record?.checkpoint?.hostSlot)&&
     makeCheckpoint(record.checkpoint.state,record.checkpoint.at)?record:null;
   }catch{return null;}
  },
  write(id,record){
   if(!isPilotId(id)||!isPilotId(record?.lease))return false;
   try{storage.setItem(key(id),JSON.stringify(record));return true;}catch{return false;}
  },
  remove(id){try{storage.removeItem(key(id));}catch{}},
 };
}
export const matchLock=id=>'orbita-cero:guardado:'+id;
const encoder=new TextEncoder();
export function scanMatchSaves(storage){
 const entries=[];
 try{
  for(let i=0;i<storage.length;i++){
   const key=storage.key(i);
   if(!key?.startsWith(PREFIX))continue;
   const id=key.slice(PREFIX.length);
   if(!isPilotId(id))continue;
   const value=storage.getItem(key);
   if(value!==null)entries.push({id,value,bytes:encoder.encode(key+value).length});
  }
 }catch{return [];}
 return entries.sort((a,b)=>a.id.localeCompare(b.id));
}

// Acquire every lock before touching storage. If any saved game is open in
// another tab, or changed after the confirmation was shown, delete nothing.
export async function deleteMatchSaves(storage,entries,locks){
 const outcome={removed:[],status:'ok',bytes:0};
 if(!locks?.request)return {...outcome,status:'no-locks'};
 const plan=[...new Map(entries.filter(e=>isPilotId(e.id)&&typeof e.value==='string').map(e=>[e.id,e])).values()].sort((a,b)=>a.id.localeCompare(b.id));
 async function at(i){
  if(i<plan.length)return locks.request(matchLock(plan[i].id),{ifAvailable:true},lock=>{
   if(!lock){outcome.status='busy';return;}
   return at(i+1);
  });
  if(plan.some(e=>storage.getItem(PREFIX+e.id)!==e.value)){outcome.status='changed';return;}
  for(const entry of plan){
   const key=PREFIX+entry.id;
   storage.removeItem(key);
   if(storage.getItem(key)!==null){outcome.status='storage';return;}
   outcome.removed.push(entry.id);outcome.bytes+=encoder.encode(key+entry.value).length;
  }
 }
 try{await at(0);}catch{outcome.status='storage';}
 return outcome;
}

export function matchStore(storage){
 function read(id){
  if(!isPilotId(id))return null;
  try{
   const record=JSON.parse(storage.getItem(PREFIX+id));
   const state=upgrade(record?.state);
   return record?.id===id&&Number.isFinite(record.at)&&usable(state)?{...record,state}:null;
  }catch{return null;}
 }
 return {
  read,
  list(){
   const found=[];
   try{
    for(let i=0;i<storage.length;i++){
     const key=storage.key(i);
     if(key?.startsWith(PREFIX)){
      const record=read(key.slice(PREFIX.length));
      if(record)found.push(record);
     }
    }
   }catch{}
   return found.sort((a,b)=>b.at-a.at);
  },
  write(id,checkpoint){
   if(!isPilotId(id)||!checkpoint)return false;
   try{storage.setItem(PREFIX+id,JSON.stringify({id,...checkpoint}));return true;}
   catch{return false;}
  },
 };
}
export function invitationLink(locationHref,code){
 const url=new URL(locationHref);
 url.searchParams.delete('sala');
 url.hash='invitacion='+encodeURIComponent(code);
 return url.href;
}
export function invitationFromLink(locationHref){
 const url=new URL(locationHref);
 return new URLSearchParams(url.hash.slice(1)).get('invitacion');
}
