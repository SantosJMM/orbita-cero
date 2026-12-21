import {allPilots,pilotFor,sectorFor,leaveWorld,actWorld,tickWorld} from './world.js?v=4-v40';
import {makeCheckpoint,restoreCheckpoint,SAVE_EVERY,recordProgress} from './match-save.js?v=7-v40';
import {validInput} from './room.js?v=waypoint1-v40';

const defaultScheduler={every:(fn,ms)=>setInterval(fn,ms),clear:id=>clearInterval(id)};

// Used only after a confirmed lobby rotation. The absent pilot's seat is
// kept in checkpoints, not ticked as an invisible actor in the live world.
export function connectSoloRoom({id,checkpoint,onSave,onState,isAuthority=()=>true,clock=Date.now,scheduler=defaultScheduler}){
 const start=clock();
 const absent=Object.keys(allPilots(checkpoint.state)).find(id=>pilotFor(checkpoint.state,id)?.slot!==checkpoint.hostSlot);
 if(!absent)return null;
 const parkedId=absent===id?crypto.randomUUID():absent;
 const state=restoreCheckpoint(checkpoint,id,parkedId,start);
 if(!state)return null;
 const sector=sectorFor(state,parkedId),parked={...pilotFor(state,parkedId)};
 leaveWorld(state,parkedId,start);
 let previous=start,lastSave=start,closed=false,lastEvents=[];
 function save(){
  if(!isAuthority())return false;
  recordProgress(pilotFor(state,id));
  const t=clock(),world=structuredClone(state);
  world.sectors[sector].pilots[parkedId]={...parked,seen:t};
  const next=makeCheckpoint(world,t);
  return next?onSave({...next,hostSlot:checkpoint.hostSlot,managed:true}):false;
 }
 const timer=scheduler.every(()=>{
  if(closed)return;
  if(!isAuthority()){previous=clock();return;}
  const t=clock(),p=pilotFor(state,id);
  if(p)p.seen=t;
  tickWorld(state,Math.max(0,Math.min(.15,(t-previous)/1000)),t);previous=t;
  const events=Object.values(state.sectors).map(s=>s.lastEvent);
  if(t-lastSave>=SAVE_EVERY||events.some((e,i)=>e!==lastEvents[i])){
   lastSave=t;lastEvents=events;save();
  }
  onState(state,true);
 },50);
 save();onState(state,true);
 return {
  now:clock,
  input(input){
   if(closed||!isAuthority()||!validInput(input))return false;
   const ok=actWorld(state,id,input,clock());
   if(ok&&input.kind==='jump'){save();onState(state,true);}
   return ok;
  },
  save,
  close(){if(closed)return;save();closed=true;scheduler.clear(timer);},
 };
}
