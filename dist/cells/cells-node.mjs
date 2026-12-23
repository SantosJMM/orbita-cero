import {economyFields,readProgress,salvage,settleSalvage,earnedCredits,spentCredits} from './ships/economy.mjs?v=83r1';
import {DEFAULT_SHIP,DEFAULT_WEAPON,fitFields,fitLegacySeat,newFit,readFit,stepFit} from './ships/loadout.mjs?v=82';
import {guestCrossing} from './guest-crossing.mjs?v=83r1';
import {cellCombat,combatCommand} from './cells-pve.mjs?v=83r1';
import {action,docked,fresh,join,tick} from '../sim.js?v=waypoint1-v40';
import {LAB_CELL,LAB_SECTOR,labPoint} from '../lab-geometry.js?v=2-v40';
import {isPilotId} from '../rtc-peer.js?v=4';
import {normalizedName} from '../pilot.js?v=5-v45';

export const P01='e2d97d38-415d-4a8f-9e98-30564f9dd001';
export const P02='e2d97d38-415d-4a8f-9e98-30564f9dd002';
export const P03='e2d97d38-415d-4a8f-9e98-30564f9dd003';
export const P04='e2d97d38-415d-4a8f-9e98-30564f9dd004';
const sideA=[P01,P02,P04],sideB=[P01,P03],boundary=LAB_CELL.w;
const roles=Object.freeze({
 [P01]:{label:'P01 · CRUZA'},[P02]:{label:'P02 · SIM A',cell:'A'},[P03]:{label:'P03 · SIM B',cell:'B'},[P04]:{label:'P04 · ATACA'}
});
const starting={ [P01]:[585,222,'a'],[P02]:[697,116,'labA'],[P03]:[889,111,'labB'],[P04]:[655,322,'b'] };
const ends={ [P01]:[1005,222],[P02]:[738,163],[P03]:[910,186],[P04]:[753,322] };
const point=(x,y)=>labPoint({x,y});
const blank=()=>{const x=fresh(LAB_SECTOR);x.drone.hp=0;x.drone.back=Infinity;return x;};
function seed(world,id,now){
 const [x,y,slot]=starting[id];
 join(world,id,now,slot);
 return Object.assign(world.pilots[id],point(x,y),id===P03?{a:Math.PI}:id===P04?{a:0}:{});
}
const validPoint=p=>p&&Number.isFinite(p.x)&&p.x>=0&&p.x<=3200&&Number.isFinite(p.y)&&p.y>=0&&p.y<=1966;
function pose(p){
 const next={x:p.x2,y:p.y2};
 const nav=validPoint(next)?{next,
  ...(p.route?.length?{legs:p.route.slice(0,12).map(({x,y})=>({x,y}))}:{}),
  ...(validPoint(p.routeGoal)?{goal:{x:p.routeGoal.x,y:p.routeGoal.y,adjusted:p.routeGoal.adjusted===true}}:{})
 }:null;
 return {x:p.x,y:p.y,a:p.a,hp:p.hp,life:p.life,moving:!!nav,nav,...fitFields(p.fit),...economyFields(p.progress)};
}
const validPose=p=>p&&Number.isFinite(p.x)&&p.x>=34&&p.x<=3166&&Number.isFinite(p.y)&&p.y>=34&&p.y<=1966&&
 Number.isFinite(p.a)&&Number.isFinite(p.hp)&&p.hp>=0&&p.hp<=100&&Number.isSafeInteger(p.life)&&p.life>0&&(p.fit===undefined||Boolean(readFit(p.fit)))&&
 (p.progress===undefined||Boolean(readProgress(p.progress)))&&spentCredits(p.fit)<=earnedCredits(p.progress);
const validBeam=b=>b&&['x','y','x2','y2'].every(k=>Number.isFinite(b[k])&&b[k]>=0&&b[k]<=3200);
function drawingPose(p,id){
 const nav=p.nav,hasLeg=validPoint(nav?.next);
 const legs=hasLeg&&Array.isArray(nav.legs)&&nav.legs.length<=12&&nav.legs.every(validPoint)?nav.legs:null;
 const goal=hasLeg&&validPoint(nav.goal)?nav.goal:null;
 return {x:p.x,y:p.y,a:p.a,hp:p.hp,life:p.life,x2:hasLeg?nav.next.x:null,y2:hasLeg?nav.next.y:null,
  route:legs,routeGoal:goal,slot:starting[id][2],target:null,hurt:0,...fitFields(p.fit),...economyFields(p.progress)};
}

export function createCellNode({side,session,instance,clock=Date.now,playable=false,managed=false,combat=false,callsign=null,loadout=null,restore=null,onCut=()=>{}}){
 if(!['A','B'].includes(side)||!isPilotId(session)||!isPilotId(instance))throw Error('Identidad de laboratorio inválida.');
 const a=side==='A',local=blank(),screen=blank(),counterpart=a?'B':'A';
 const initial=pose(seed(blank(),P01,clock()));
 for(const id of (a?(combat?[P01]:sideA):[P03]))seed(local,id,clock());
 const initialFit=combat&&newFit(loadout);
 if(initialFit)local.pilots[a?P01:P03].fit=initialFit;
 const upgrade=(ship,t)=>initialFit?fitLegacySeat(ship,t):ship;
 const equipAuthority=(id,t,state)=>local.pilots[id]=upgrade(Object.assign(seed(local,id,t),state),t);
 const remote={}; let peerId=null,transport=null,connected=false,ready=false,inSeq=-1,outSeq=0;
 let stage=a?'A':'waiting',run=false,nonce=null,previous=clock(),nextPoll=0,nextView=0,nextPing=0,latency=null,peerSeen=0;
 let lastInput=null,heldInput=null,inputSeq=0,receivedInput=0,peerPrepared=false;
 const pilotName=normalizedName(callsign);
 let peerName=normalizedName(restore?.peerName);
 let peerPresent=null,parkedInput=null;
 let leaseUntil=managed?0:Infinity,solo=restore?.solo??null,soleWorld=restore?.soleWorld??null;
 let soloInputSeq=restore?.soloInputSeq??0,soloAccepted=restore?.soloAccepted??0,soloWanted=restore?.soloWanted??null;
 let epoch=0,transfer=null,compatible=true,confirmedSide=a?'A':null;
 let freeze=initial,lastP01=null,commit=null,impact=null,shotAck=false,commitAck=false,duplicates=0,hits=0,early=null,cut=false,remoteHits=0;
 if(playable&&restore?.v===1){
  ({stage,run,nonce,lastInput,heldInput,inputSeq,receivedInput,epoch,transfer,confirmedSide,
   freeze,lastP01,commit,impact,shotAck,commitAck,duplicates,hits,early,remoteHits,peerId,inSeq,outSeq}=restore);
  local.pilots=Object.fromEntries(Object.entries(restore.pilots).map(([id,ship])=>[id,upgrade(ship,clock())]));
  Object.assign(remote,restore.remote);
  outSeq+=256;
 }
 if(combat){
  for(const id of [P02,P04]){delete local.pilots[id];delete remote[id];if(soleWorld)delete soleWorld[id];}
 }
 const pve=combat?cellCombat({side,instance,restore:restore?.pve,onDefeat:salvage}):null;
 const pveCells=()=>solo?(solo.side===side?['A','B']:[]):[side];
 const validPlayer=id=>id===P01||id===P03;
 const events=[];
 const guest=playable?guestCrossing({side,id:P03,pilots:local.pilots,seed:(t,state)=>equipAuthority(P03,t,state),
  apply:(cmd,t)=>action(local,P03,cmd,t),pose,validPose,movement,emit,log,boundary,runId:()=>nonce,restore:restore?.guest,combat}):null;
 function log(t){events.unshift(t);if(events.length>8)events.pop();}
 function emit(type,data={},quiet=false){
  if(!transport||(!ready&&type!=='hello'))return false;
  const sent=transport({v:1,session,instance,side,type,data:playable&&type==='hello'?{...data,rules:combat?16:5,...(pilotName?{callsign:pilotName}:{}),...(combat&&initialFit?{loadout:{profile:initialFit.profile,weapon:initialFit.weapon}}:{})}:data},quiet);
  if(sent&&!quiet&&type!=='hello')log('Envío '+type);
  return sent;
 }
 function displayBeam(b,t){
  screen.shots.push({x:b.x,y:b.y,x2:b.x2,y2:b.y2,slot:'b',blocked:b.blocked===true,seq:++screen.soundSeq,until:t+230});
 }
 function applyImpact(packet,t){
  if(combat||packet.run!==nonce||packet.id!=='I-01'||packet.life!==initial.life||packet.damage!==20||!validBeam(packet.beam))return;
  if(stage!=='B'){
   if(!early){early=packet;displayBeam(packet.beam,t);}
   return;
  }
  if(hits){duplicates++;emit('impact-ack',{run:nonce,id:'I-01'});return;}
  const ship=local.pilots[P01];
  if(!ship||ship.life!==packet.life)return;
  ship.hp=Math.max(0,ship.hp-packet.damage);ship.hurt=t+230;hits=1;
  if(early!==packet)displayBeam(packet.beam,t);
  emit('impact-ack',{run:nonce,id:'I-01'});
 }
 function route(id,dest,t){action(local,id,{kind:'waypoint',...dest},t);}
 function movement(m,floor=34){
  if(m?.kind==='stop'||(combat&&m?.kind==='dock'))return {kind:m.kind};
  if(!['waypoint','move','steer'].includes(m?.kind)||!Number.isFinite(m.x)||!Number.isFinite(m.y))return null;
  return {kind:m.kind,x:Math.max(floor,Math.min(3166,m.x)),y:Math.max(34,Math.min(1966,m.y))};
 }
 function ownId(){return a?P01:P03;}
 function peerPilot(){return a?P03:P01;}
 function leaseOK(){return clock()<leaseUntil;}
 function canContinue(){
  const ships=world().sectors[1].pilots;
  return run&&Boolean(ships[P01]?.life&&ships[P03]?.life);
 }
 function authority(value){
  if(!managed||!value||!Number.isFinite(value.until)||!Number.isSafeInteger(value.epoch)||value.epoch<0)return;
  if(value.epoch<(solo?.epoch??0))return;
  leaseUntil=value.until;
  const wasPresent=peerPresent;
  if(typeof value.peerPresent==='boolean')peerPresent=value.peerPresent;
  if(peerPresent===false&&wasPresent!==false){
   parkedInput=null;
   if(solo?.side===side&&local.pilots[peerPilot()])action(local,peerPilot(),{kind:'stop'},clock());
  }else if(peerPresent===true&&wasPresent===false&&parkedInput){
   if(solo?.side===side&&local.pilots[peerPilot()])action(local,peerPilot(),parkedInput,clock());
   parkedInput=null;
  }
  if(!value.solo)return;
  if(!['A','B'].includes(value.solo)||!value.epoch||solo?.epoch===value.epoch)return;
  const previous={...world().sectors[1].pilots};
  const queued=a?heldInput:guest?.save().queued;
  const wasFollower=Boolean(solo&&solo.side!==side);
  solo={epoch:value.epoch,side:value.solo};
  soleWorld=previous;soloWanted=null;soloAccepted=0;
  if(value.solo===side){
   const own=previous[ownId()];
   for(const key of Object.keys(local.pilots))delete local.pilots[key];
   for(const [id,p] of Object.entries(previous)){
    if(!Object.hasOwn(starting,id)||!validPose(p))continue;
    equipAuthority(id,clock(),{x:p.x,y:p.y,a:p.a,hp:p.hp,life:p.life,back:p.hp?0:clock()+2500,...fitFields(p.fit),...economyFields(p.progress)});
   }
   const cmd=movement(queued??(validPoint(own?.routeGoal)?{kind:'waypoint',...own.routeGoal}:
    validPoint({x:own?.x2,y:own?.y2})?{kind:'move',x:own.x2,y:own.y2}:null));
   if(cmd)action(local,ownId(),cmd,clock());
   pve?.takeAll(clock(),wasFollower);
   // A can obtain a lease while the invitation is still unused.
   if(a&&combat&&!run&&solo.side===side){
    run=true;nonce=crypto.randomUUID();
   }
   log(side+' sostiene las dos celdas');
  }else{pve?.follow();log('El vuelo continúa en '+value.solo);}
  publishPose(clock(),true);
 }
 function flushSolo(){
  if(!soloWanted||!solo||solo.side===side||!leaseOK())return;
  const cmd=soloWanted;soloWanted=null;soloInputSeq++;
  if(!emit('solo-input',{run:nonce,generation:solo.epoch,seq:soloInputSeq,command:cmd},cmd.kind==='steer')){
   soloInputSeq--;soloWanted=cmd;
  }
 }
 function soloReceive(m,t){
  const d=m.data;
  if(d.generation!==solo.epoch)return;
  if(d.run!==nonce&&!(m.type==='view'&&!run&&!a&&solo.side===counterpart&&isPilotId(d.run)))return;
  if(m.type==='pve-input'){
   if(solo.side===side&&leaseOK()&&peerPresent!==false){
    const cmd=combatCommand(d.command);if(cmd)pve?.fire(local,peerPilot(),cmd,t,pveCells());
   }
   return;
  }
  if(m.type==='solo-input'){
   if(solo.side!==side||!leaseOK()||!Number.isSafeInteger(d.seq)||d.seq<=soloAccepted)return;
   const cmd=movement(d.command);
   if(cmd){
    soloAccepted=d.seq;
    // Re-entry input may arrive by WebRTC before the next presence poll.
    if(peerPresent===false)parkedInput=cmd;
    else action(local,peerPilot(),cmd,t);
   }
   return;
  }
  if(m.type==='view'&&solo.side===counterpart&&d.owner===counterpart&&Number.isSafeInteger(d.seq)&&d.seq>inSeq&&
     Array.isArray(d.pilots)&&d.pilots.length<=4){
   const next={};
   for(const pair of d.pilots){
    if(!Array.isArray(pair))continue;
    const [id,p]=pair;
    if(Object.hasOwn(starting,id)&&validPose(p))next[id]=drawingPose(p,id);
   }
   if(!next[P01]||!next[P03])return;
   if(!run){nonce=d.run;run=true;}
   pve?.receive(d.pve,t,['A','B'],validPlayer);
   inSeq=d.seq;soleWorld=next;remoteHits=Math.max(remoteHits,d.hits===1?1:0);
  }
 }
 function input(raw){
  if(!playable||!run||!leaseOK())return false;
  const combatOrder=pve&&combatCommand(raw);
  if(combatOrder){
   if(local.pilots[ownId()]&&(!solo||solo.side===side))return pve.fire(local,ownId(),combatOrder,clock(),pveCells(),peerPresent===false?peerPilot():null);
   return emit('pve-input',{run:nonce,generation:solo?.epoch,command:combatOrder});
  }
  if(solo){
   const cmd=movement(raw);if(!cmd)return false;
   if(solo.side===side&&local.pilots[ownId()]){action(local,ownId(),cmd,clock());return true;}
   if(solo.side!==side){soloWanted=cmd;flushSolo();return true;}
   return false;
  }
  if(!ready)return false;
  if(!a)return guest.input(raw,clock());
  const cmd=movement(raw);
  if(!cmd)return false;
  const t=clock();
  if(local.pilots[P01]&&stage==='A'){lastInput=cmd;action(local,P01,cmd,t);return true;}
  heldInput=cmd;
  flushInput();
  return true;
 }
 function flushInput(){
  if(!heldInput||!commitAck||confirmedSide!=='B'||transfer)return;
  const command=heldInput;
  inputSeq++;lastInput=command;heldInput=null;
  if(!emit('pilot-input',{run:nonce,seq:inputSeq,epoch,command},command.kind==='steer')){
   inputSeq--;heldInput=command;
  }
 }
 function sendCommit(){
  if(!commit||!ready)return;
  if(!shotAck&&impact)emit('impact',impact);
  if(!commitAck)emit('commit',commit);
 }
 function publishPose(t,immediate=false){
  if(!ready||!leaseOK()||(solo&&solo.side!==side)||(!immediate&&t<nextView))return;
  nextView=t+100;
  emit('view',{seq:++outSeq,run:nonce,epoch,generation:solo?.epoch,guestEpoch:guest?.inspect().epoch,hits:Math.max(hits,remoteHits,Number(shotAck)),owner:local.pilots[P01]?side:null,
   pilots:Object.entries(local.pilots).map(([id,p])=>[id,pose(p)]),...(pve?{pve:pve.packet(t,pveCells())}:{})},true);
 }
 function launch(){
  if(!a||!ready||run||!leaseOK())return false;
  run=true;nonce=crypto.randomUUID();
  const t=clock();
  if(!playable)route(P01,point(828,222),t);
  if(!combat){route(P02,point(...ends[P02]),t);route(P04,point(...ends[P04]),t);}
  emit('start',{run:nonce});
  return true;
 }
 function handoff(t){
  const ship=local.pilots[P01];
  if(!combat){
   const probe=blank();
   probe.pilots[P01]=structuredClone(ship);probe.pilots[P04]=structuredClone(local.pilots[P04]);
   action(probe,P04,{kind:'target',target:P01,life:ship.life},t);
   action(probe,P04,{kind:'fire',target:P01,life:ship.life},t);
   const shot=probe.shots[0],damage=ship.hp-probe.pilots[P01].hp;
   if(shot){displayBeam(shot,t);if(damage===20)impact={run:nonce,id:'I-01',life:ship.life,damage,beam:{x:shot.x,y:shot.y,x2:shot.x2,y2:shot.y2,blocked:shot.blocked}};}
  }
  freeze=pose(ship);freeze.moving=false;freeze.nav=null;
  commit={run:nonce,ship:{...freeze},...(playable&&lastInput&&(!('x' in lastInput)||lastInput.x>boundary)?{resume:lastInput}:{})};
  delete local.pilots[P01];stage='transit';nextPoll=0;
  if(playable){epoch=1;confirmedSide=null;}
  log('A cedió el mando; espera confirmación');
  if(cut){cut=false;onCut();}else{nextPoll=t+700;sendCommit();}
 }
 function yieldNext(t){
  const ship=local.pilots[P01];
  if(!ship||!ready||transfer)return;
  const resume=lastInput;
  freeze={...pose(ship),moving:false,nav:null};lastP01=null;
  transfer={run:nonce,epoch:++epoch,ship:freeze,hits:Math.max(hits,remoteHits),resume,seenInput:a?inputSeq:receivedInput};
  delete local.pilots[P01];stage='transit';confirmedSide=null;
  log(side+' cedió a '+counterpart);nextPoll=t+700;
  emit('cell-yield',transfer);
 }
 function receiveYield(d,t){
  const sideOK=a?d.ship?.x<=boundary-8&&d.ship.x>=boundary-54:d.ship?.x>=boundary+8&&d.ship.x<=boundary+54;
  if(!Number.isSafeInteger(d.epoch)||d.epoch<2||!Number.isSafeInteger(d.seenInput)||d.seenInput<0||
   !validPose(d.ship)||(!combat&&d.ship.life!==initial.life)||!sideOK||![0,1].includes(d.hits)||d.epoch%2!==(a?0:1))return;
  if(d.epoch===epoch+1&&!local.pilots[P01]){
   const knownHit=Math.max(hits,remoteHits,Number(shotAck));
   if(!combat&&(d.hits<knownHit||(!d.hits&&d.ship.hp!==100)||d.ship.hp<80))return;
   // The only healing in this preset takes place at the station.
   if(!combat&&lastP01&&d.ship.hp>lastP01.hp+2&&!docked(lastP01,LAB_SECTOR)&&!docked(d.ship,LAB_SECTOR))return;
   epoch=d.epoch;transfer=null;confirmedSide=side;stage=side;hits=Math.max(hits,d.hits);
   equipAuthority(P01,t,{x:d.ship.x,y:d.ship.y,a:d.ship.a,hp:d.ship.hp,life:d.ship.life,...fitFields(d.ship.fit),...economyFields(d.ship.progress)});
   const wanted=a?(heldInput??(inputSeq>d.seenInput?lastInput:d.resume)):d.resume;
   lastInput=movement(wanted);
   if(lastInput)action(local,P01,lastInput,t);
   if(a)heldInput=null;
   else receivedInput=Math.max(receivedInput,d.seenInput);
   log(side+' tomó el mando · cruce '+epoch);
  }
  if(d.epoch!==epoch||!local.pilots[P01])return;
  emit('cell-yield-ack',{run:nonce,epoch,ship:pose(local.pilots[P01]),hits});
  publishPose(t,true);
 }
 function receive(m){
  if(!connected||m?.v!==1||m.session!==session||m.side!==counterpart||!isPilotId(m.instance)||!m.data)return;
  const t=clock(),d=m.data;
  if(m.type==='hello'){
   if(playable&&d.rules!==(combat?16:5)){compatible=false;ready=false;return;}
   compatible=true;
   if(peerId&&peerId!==m.instance){log('Identidad distinta: se rechazó el enlace. Reinicien ambos laboratorios.');return;}
   if(!peerId)peerId=m.instance;
   if(playable)peerName=normalizedName(d.callsign)??peerName;
   // A late first admission creates only a fresh ship, never trusts
   // a client-supplied pose, balance or upgraded fitting. Repeated hello
   // frames and reconnects must not overwrite an existing seat.
   if(combat&&a&&run&&solo?.side===side&&!local.pilots[P03]){
    if(!leaseOK())return;
    const fit=newFit(d.loadout)??newFit({profile:DEFAULT_SHIP,weapon:DEFAULT_WEAPON});
    seed(local,P03,t).fit=fit;
   }
   if(!ready){
    ready=true;log(playable?'Conectado por Internet':'WebRTC conectado');
    nextPoll=0;nextView=0;nextPing=0;
   }
   if(d.ack!==true)emit('hello',{ack:true});
   peerSeen=t;
   return;
  }
  if(!ready||m.instance!==peerId)return;
  peerSeen=t;
  if(m.type==='ping'&&Number.isFinite(d.at)){emit('pong',{at:d.at},true);return;}
  if(m.type==='pong'&&Number.isFinite(d.at)&&d.at<=t&&t-d.at<120000){latency=Math.round(t-d.at);return;}
  if(!leaseOK())return;
  if(solo){soloReceive(m,t);return;}
  if(m.type==='view'&&Number.isSafeInteger(d.seq)&&d.seq>inSeq&&Array.isArray(d.pilots)&&d.pilots.length<=(playable?4:3)){
   if(d.run===nonce)pve?.receive(d.pve,t,[counterpart],validPlayer,pveCells());
   inSeq=d.seq;
   for(const entry of d.pilots){
    if(!Array.isArray(entry))continue;
    const [id,p]=entry;
    if(guest&&id===P03){if(d.run===nonce)guest.remotePose(p,d.guestEpoch);continue;}
    if(!(a?sideB:sideA).includes(id)||!validPose(p)||(combat&&!validPlayer(id)))continue;
    if(id===P01){
     if(playable){
      if(d.run===nonce&&d.epoch===epoch&&d.owner===counterpart&&!local.pilots[P01]){
       lastP01=p;confirmedSide=counterpart;if(epoch>0)stage='remote';remoteHits=Math.max(remoteHits,d.hits===1?1:0);
       if(transfer?.epoch===epoch)transfer=null;
      }
     }else{
      if(!a&&stage!=='B'&&d.owner==='A')lastP01=p;
      if(a&&stage!=='A'&&stage!=='preparing'&&d.owner==='B'&&d.run===nonce){lastP01=p;stage='remote';remoteHits=d.hits===1?1:0;}
     }
    }else remote[id]=p;
   }
   return;
  }
  if(!isPilotId(d.run))return;
  if(!a&&(m.type==='start'||m.type==='prepare')){
   if(nonce&&d.run!==nonce)return;
   if(!nonce){nonce=d.run;run=true;if(!playable)route(P03,point(...ends[P03]),t);}
   if((playable||m.type==='prepare')&&stage==='waiting'){stage='prepared';log('B preparado');}
   if((playable||m.type==='prepare')&&stage==='prepared')emit('ready',{run:nonce},m.type==='start');
   return;
  }
  if(!run||nonce!==d.run)return;
  if(m.type==='pve-input'){
   if(pve&&peerPresent!==false){
    const cmd=combatCommand(d.command);if(cmd)pve.fire(local,peerPilot(),cmd,t,pveCells());
   }
   return;
  }
  if(guest&&['guest-input','guest-yield','guest-ack'].includes(m.type)){guest.receive(m.type,d,t);return;}
  if(playable&&m.type==='cell-yield'){receiveYield(d,t);return;}
  if(playable&&m.type==='cell-yield-ack'&&transfer&&Number.isSafeInteger(d.epoch)&&transfer.epoch===d.epoch){
   if(validPose(d.ship)&&(combat||d.ship.life===initial.life)){
    transfer=null;confirmedSide=counterpart;stage='remote';lastP01=d.ship;
    remoteHits=Math.max(remoteHits,d.hits===1?1:0);flushInput();
   }
   return;
  }
  if(a&&m.type==='ready'&&(!playable||epoch===0)){
   peerPrepared=true;
   if(stage==='preparing')handoff(t);
   return;
  }
  if(!a&&m.type==='commit'&&(!playable||epoch<=1)&&(stage==='prepared'||stage==='B')&&validPose(d.ship)&&(combat||d.ship.life===initial.life)&&
   (combat||d.ship.hp===initial.hp)&&d.ship.x>=boundary&&d.ship.x<=boundary+45){
   if(stage==='prepared'){
    equipAuthority(P01,t,{x:d.ship.x,y:d.ship.y,a:d.ship.a,hp:d.ship.hp,life:d.ship.life,...fitFields(d.ship.fit),...economyFields(d.ship.progress)});
    stage='B';if(playable){epoch=1;confirmedSide='B';}
    if(!playable)route(P01,point(...ends[P01]),t);
    else{lastInput=movement(d.resume);if(lastInput)action(local,P01,lastInput,t);}
    log('B tomó el mando');
    if(early){applyImpact(early,t);early=null;}
   }
   emit('commit-ack',{run:nonce,ship:pose(local.pilots[P01]),hits});
   publishPose(t,true);return;
  }
  if(playable&&!a&&stage==='B'&&m.type==='pilot-input'&&d.epoch===epoch){
   if(!Number.isSafeInteger(d.seq)||d.seq<=receivedInput)return;
   const cmd=movement(d.command);
   if(cmd){receivedInput=d.seq;lastInput=cmd;action(local,P01,cmd,t);}
   return;
  }
  if(!a&&m.type==='impact'&&(!playable||epoch<=1)&&(stage==='prepared'||stage==='B')){applyImpact(d,t);return;}
  if(a&&m.type==='commit-ack'&&commit&&!commitAck){
   commitAck=true;
   if(!playable||epoch===1){stage='remote';confirmedSide='B';if(validPose(d.ship)&&(combat||d.ship.life===initial.life))lastP01=d.ship;}
   if(d.hits===1)remoteHits=1;
   log('B confirmó el relevo');flushInput();return;
  }
  if(a&&m.type==='impact-ack'&&d.id==='I-01'&&!shotAck){shotAck=true;log('B confirmó un impacto');}
 }
 function step(){
  const t=clock(),dt=Math.max(0,Math.min(.15,(t-previous)/1000));previous=t;
  if(leaseOK()&&(!solo||solo.side===side)){
   for(const p of Object.values(local.pilots))p.seen=t;
   tick(local,dt,t);
   if(run){
    const absent=peerPresent===false?peerPilot():null;
    if(combat)for(const [id,p] of Object.entries(local.pilots))if(id!==absent)stepFit(p,dt);
    pve?.step(local.pilots,dt,t,pveCells(),absent);
    if(combat)for(const [id,p] of Object.entries(local.pilots))if(id!==absent)settleSalvage(p);
   }
  }
  if(solo){
   if(ready&&t-peerSeen>8000){ready=false;nextPoll=0;log('El otro navegador salió');}
   if(!ready&&connected&&t>=nextPoll){nextPoll=t+700;emit('hello');}
   if(ready&&t>=nextPing){nextPing=t+1200;emit('ping',{at:t},true);}
   publishPose(t);flushSolo();return;
  }
  if(!leaseOK())return;
  if(guest&&run)guest.step(t,ready);
  if(a&&run&&stage==='A'&&(!playable||epoch===0)&&local.pilots[P01].x>=boundary){
   action(local,P01,{kind:'stop'},t);stage='preparing';nextPoll=0;
   if(ready&&playable&&peerPrepared)handoff(t);
  }
  if(playable&&run&&epoch>=1&&local.pilots[P01]){
   const ship=local.pilots[P01],limit=a?boundary+8:boundary-8;
   if(a?ship.x>=limit:ship.x<=limit){
    if(ready)yieldNext(t);
    else{ship.x=limit;action(local,P01,{kind:'stop'},t);}
   }
  }
  if(ready&&t-peerSeen>8000){ready=false;nextPoll=0;log('El otro navegador no responde');}
  if(connected&&t>=nextPoll){
   nextPoll=t+700;
   if(!ready)emit('hello');
   else if(run){
    if(a){
     if((!playable||epoch===0)&&(stage==='A'||stage==='preparing'))emit('start',{run:nonce},true);
     if(stage==='preparing')emit('prepare',{run:nonce});
     if(!playable||epoch<=1)sendCommit();
    }
    if(transfer)emit('cell-yield',transfer);
   }
  }
  if(ready&&t>=nextPing){nextPing=t+1200;emit('ping',{at:t},true);}
  publishPose(t);
  if(ready)flushInput();
 }
 return {
  begin(){return launch();},input,authority,canContinue,
  save:()=>({v:1,stage,run,nonce,lastInput,heldInput,inputSeq,receivedInput,epoch,transfer,confirmedSide,
   freeze,lastP01,commit,impact,shotAck,commitAck,duplicates,hits,early,remoteHits,peerId,inSeq,outSeq,
   pilots:local.pilots,remote,guest:guest?.save(),solo,soleWorld,soloInputSeq,soloAccepted,soloWanted,pve:pve?.save(),peerName}),
  armCut(){if(!a||stage==='transit'||stage==='remote')return false;cut=!cut;return cut;},
  resend(){return Boolean(a&&impact&&emit('impact',impact));},
  attach(send){transport=send;connected=true;ready=false;peerPrepared=false;latency=null;nextPoll=0;emit('hello');},
  detach(){transport=null;connected=false;ready=false;log('WebRTC desconectado');},
  receive,step,
  world,
  visibleWorld(){
   const result=world();
   if(!managed||peerPresent!==false)return result;
   // Keep the last valid pose in the simulation/checkpoint, not in the scene.
   const visible={...result.sectors[1].pilots};
   delete visible[peerPilot()];
   return {...result,sectors:{...result.sectors,1:{...result.sectors[1],pilots:visible}}};
  },
  inspect(){
   const current=solo?solo.side:playable?(local.pilots[P01]?side:confirmedSide??(!epoch?'A':null)):a?(stage==='A'||stage==='preparing'?'A':stage==='remote'||commitAck?'B':null):(stage==='B'?'B':stage==='waiting'||stage==='prepared'?'A':null);
   return {side,stage,run,ready,connected,compatible,peerPrepared,current,epoch,solo,peerPresent,leaseOK:leaseOK(),guest:guest?.inspect(),hits:Math.max(hits,remoteHits,Number(shotAck)),
    owns:leaseOK()&&(solo?solo.side===side:Object.hasOwn(local.pilots,P01)),early:Boolean(early),duplicates,latency,commitAck,cut,canRetry:Boolean(impact&&commit&&ready),
    authority:current==='A'?P02:current==='B'&&(!guest||guest.inspect().owner==='B')?P03:null,
    roles:combat?{
     [ownId()]:{label:pilotName??'Piloto'},
     [peerPilot()]:{label:peerName??'Piloto'},
    }:guest?{...roles,[P03]:{label:'P03 · INVITADO'}}:roles,border:boundary,events:events.slice()};
  }
 };
 function world(){
   const battle=pve?.view(clock(),pveCells());
   if(solo)return {sectors:{1:{...screen,shots:[],...battle,pilots:solo.side===side?local.pilots:soleWorld??{}},2:fresh(2)},transits:0};
   const draw={};const t=clock();
   for(const [id,p] of Object.entries(remote))draw[id]=drawingPose(p,id);
   const visitor=guest?.projection();if(visitor)draw[P03]=drawingPose(visitor,P03);
   const focal=lastP01??freeze;
   draw[P01]=drawingPose(focal,P01);
   for(const [id,p] of Object.entries(local.pilots))draw[id]=p;
   screen.shots=screen.shots.filter(s=>s.until>t);
   return {sectors:{1:{...screen,...battle,pilots:draw},2:fresh(2)},transits:0};
 }
}
