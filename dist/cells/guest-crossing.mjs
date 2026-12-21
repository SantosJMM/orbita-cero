import {economyFields} from './ships/economy.mjs?v=1-v80';
import {fitFields} from './ships/loadout.mjs?v=5-v80';

// The invitation controls which pilot receives input, not which cell runs it.
// This handoff owns only the guest ship; its epoch is independent of P01.
export function guestCrossing({side,id,pilots,seed,apply,pose,validPose,movement,emit,log,boundary,runId,restore,combat=false}){
 const other=side==='A'?'B':'A',controller=side==='B';
 let epoch=0,owner='B',outgoing=null,eligibleAt=0,nextRetry=0;
 let projected=null,lastIntent=null,queued=null,sentSeq=0,acceptedSeq=0;
 if(restore){
  ({epoch,owner,outgoing,projected,lastIntent,queued,sentSeq,acceptedSeq}=restore);
 }
 function flush(){
  if(!controller||owner!==other||!queued||outgoing)return;
  const command=queued;
  sentSeq++;lastIntent=command;queued=null;
  if(!emit('guest-input',{run:runId(),epoch,seq:sentSeq,command},command.kind==='steer')){
   sentSeq--;queued=command;
  }
 }
 function input(raw,t){
  if(!controller)return false;
  const cmd=movement(raw);
  if(!cmd)return false;
  if(pilots[id]){
   lastIntent=cmd;apply(cmd,t);
  }else{queued=cmd;flush();}
  return true;
 }
 function step(t,ready){
  if(ready&&outgoing&&t>=nextRetry){
   nextRetry=t+700;emit('guest-yield',outgoing);
  }
  const ship=pilots[id],edge=side==='A'?boundary+8:boundary-8;
  if(!outgoing&&ship&&(side==='A'?ship.x>=edge:ship.x<=edge)){
   if(!ready||t<eligibleAt){ship.x=edge;return;}
   projected={...pose(ship),moving:false,nav:null};
   outgoing={run:runId(),epoch:++epoch,ship:projected,resume:lastIntent,seen:controller?sentSeq:acceptedSeq};
   delete pilots[id];owner=null;nextRetry=t+700;
   emit('guest-yield',outgoing);log('P03: '+side+' cedió a '+other);
  }
  if(ready)flush();
 }
 function remotePose(p,e){
  if(!validPose(p)||e!==epoch||pilots[id])return;
  projected=p;owner=other;outgoing=null;flush();
 }
 function receive(type,d,t){
  if(type==='guest-input'){
   if(controller||!pilots[id]||d.epoch!==epoch||!Number.isSafeInteger(d.seq)||d.seq<=acceptedSeq)return;
   const cmd=movement(d.command);
   if(cmd){acceptedSeq=d.seq;lastIntent=cmd;apply(cmd,t);}
   return;
  }
  if(type==='guest-ack'){
   if(outgoing&&Number.isSafeInteger(d.epoch)&&outgoing.epoch===d.epoch)remotePose(d.ship,d.epoch);
   return;
  }
  if(type!=='guest-yield'||!Number.isSafeInteger(d.epoch)||d.epoch<1||
    d.epoch%2!==(side==='A'?1:0)||!Number.isSafeInteger(d.seen)||d.seen<0||
    !validPose(d.ship)||(!combat&&(d.ship.life!==1||d.ship.hp!==100)))return;
  const x=d.ship.x;
  if(side==='A'?(x>boundary-8||x<boundary-54):(x<boundary+8||x>boundary+54))return;
  if(!pilots[id]&&d.epoch===epoch+1){
   epoch=d.epoch;outgoing=null;owner=side;projected=null;eligibleAt=t+170;
   seed(t,{x:d.ship.x,y:d.ship.y,a:d.ship.a,hp:d.ship.hp,life:d.ship.life,...fitFields(d.ship.fit),...economyFields(d.ship.progress)});
   const newer=controller&&(queued??(sentSeq>d.seen?lastIntent:null));
   lastIntent=movement(newer||d.resume);
   if(lastIntent)apply(lastIntent,t);
   if(controller)queued=null;else acceptedSeq=Math.max(acceptedSeq,d.seen);
   log('P03: mando en '+side);
  }
  if(d.epoch===epoch&&pilots[id])emit('guest-ack',{run:runId(),epoch,ship:pose(pilots[id])});
 }
 return {input,step,receive,remotePose,
  inspect:()=>({epoch,owner,owns:Boolean(pilots[id])}),projection:()=>projected,
  save:()=>({epoch,owner,outgoing,projected,lastIntent,queued,sentSeq,acceptedSeq})};
}
