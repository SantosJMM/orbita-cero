import {isPilotId} from './rtc-peer.js?v=3';
import {allPilots,newWorld,worldSnapshot} from './world.js?v=2';
import {SECTOR_IDS} from './sectors.js?v=1';
const PREFIX='orbita-cero:phaser:match:v1:';
export const SAVE_EVERY=2000;

// V1 saved a single arena. Upgrade on read so existing browser saves
// can be resumed without changing the storage key or deleting originals.
function upgrade(state){
 if(worldSnapshot(state))return state;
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
export function makeCheckpoint(state,at){
 const world=upgrade(state);
 if(!Number.isFinite(at)||!usable(world))return null;
 return {at,state:structuredClone(world)};
}

// Offline time does not advance either sector. A fresh connection reclaims
// a saved seat by slot, not by stale tab ID, even when pilots are apart.
export function restoreCheckpoint(checkpoint,host,guest,now){
 const saved=upgrade(checkpoint?.state);
 if(!Number.isFinite(checkpoint?.at)||!usable(saved))return null;
 const world=structuredClone(saved),delta=now-checkpoint.at;
 const remap=new Map(Object.entries(allPilots(world)).map(([id,p])=>[id,p.slot==='a'?host:guest]));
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
  if(state.core)Object.assign(state.core,{carrier:toNew(state.core.carrier),dropped:shift(state.core.dropped),expires:shift(state.core.expires)});
  if(state.lastEvent)state.lastEvent.t=Math.min(shift(state.lastEvent.t),now-1000);
  state.shots=[];
 }
 return world;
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
