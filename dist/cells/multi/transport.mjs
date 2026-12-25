import {openCellDirect} from '../cells-direct.mjs?v=96';
import {multiCommand,multiSimulation} from './simulation.mjs?v=107';
import {isWorld} from './checkpoint.mjs?v=107';
import {randomKey} from './identity.mjs?v=107';
const MAX_FRAME=180000;
const ERRORS={
 'flight-capacity':'Este vuelo está lleno.',
 'queue-full':'Hay demasiadas solicitudes en espera. Inténtalo de nuevo en unos minutos.',
 'creation-rate':'Se crearon demasiados vuelos seguidos. Espera unos minutos.',
 'room-limit':'No hay espacio para más vuelos en este momento.',
};
export function multiTransport({clock=Date.now,request=fetch,direct=typeof RTCPeerConnection==='function'?openCellDirect:null,local=typeof window!=='undefined'&&typeof BroadcastChannel==='function'?name=>new BroadcastChannel(name):null,
 onView=()=>{},onStatus=()=>{},onMembership=()=>{},onSave=()=>{},onExpired=()=>{},onReady=()=>{}}={}){
 let seat=null,connection=crypto.randomUUID(),running=false,closed=false,polling=false,timer=null,sim=null;
 let epoch=0,leader=null,leaseUntil=0,seenSeq=0,frameSeq=0,viewSeq=0,latest=null,members=[],pending=[],creator=false,paths=new Map();
 const seenPilotBeams=new Set();
 let commands=[],commandSeq=0,lastFrame=0,webLocks=[],committed=null,lanes=new Map();
 const isLeader=()=>seat&&leader===seat.pilot,leaseOK=()=>clock()<leaseUntil;
 const info=()=>({run:!!latest,ready:!!latest&&leaseOK(),leaseOK:leaseOK(),leader,epoch,members,pending,creator,
  side:seat?.pilot,solo:isLeader()?{side:seat.pilot,epoch}:null,border:1600,
  roles:Object.fromEntries(members.map(m=>[m.id,{label:m.name}])),current:latest?.sectors?.[1]?.pilots?.[seat?.pilot]?.x<1600?'A':'B',
  path:isLeader()?[...paths.values()].includes('rtc')?'Conexión directa':[...paths.values()].includes('local')?'Conectado con otra pestaña':'Conectado':paths.get(leader)==='rtc'?'Conexión directa':paths.get(leader)==='local'?'Conectado con otra pestaña':'Conexión por Internet'});
 async function call(op,body={},keepalive=false){
  const res=await request('/api/cells-v2',{method:'POST',mode:'same-origin',cache:'no-store',keepalive,headers:{'content-type':'application/json'},
   body:JSON.stringify({op,id:seat.id,pilot:seat.pilot,key:seat.key,connection,...body})});
  if(!res.ok){let e;try{e=await res.json();}catch{}
   throw Object.assign(new Error(ERRORS[e?.error]??(res.status===410?'Este vuelo ya terminó.':res.status===403?'No tienes acceso a este vuelo.':res.status===409?'La conexión tarda más de lo normal. Reintentando…':'No se pudo conectar al vuelo.')),{status:res.status,code:e?.error});}
  return res.json();
 }
 const persist=()=>{if(seat)onSave({...seat,savedAt:clock(),commandSeq,commands});};
 // One tab per saved seat, and one flight at a time per career.
 async function hold(name,message){
  if(!globalThis.navigator?.locks)return;
  let answer;
  const got=new Promise(resolve=>answer=resolve);
  navigator.locks.request(name,{ifAvailable:true},lock=>{
   if(!lock){answer(false);return;}
   return new Promise(resolve=>{webLocks.push(resolve);answer(true);});
  }).catch(()=>answer(false));
  if(await got)return;
  unlocked();throw Error(message);
 }
 async function lockSeat(career){
  await hold('orbita:flight:'+seat.id+':'+seat.pilot,'Este piloto ya está en otra pestaña.');
  if(career)await hold('orbita:career:'+career.id,'Ya estás volando en otra pestaña. Ciérrala para entrar aquí.');
 }
 function unlocked(){for(const release of webLocks.splice(0))release();}
 async function start(kind,data){
  if(running||closed)throw Error('Ya hay un vuelo abierto.');
  seat={id:data.id??crypto.randomUUID(),pilot:data.pilot??crypto.randomUUID(),key:data.key??randomKey(),invite:data.invite??randomKey(),
   name:data.name,weapon:data.weapon,expires:data.expires??clock()+48*3600000};
  commandSeq=data.commandSeq??0;commands=data.commands??[];
  await lockSeat(data.career);
  try{
   const r=await call(kind,{invite:seat.invite,name:seat.name,weapon:seat.weapon,...(data.career?{career:data.career}:{})});
   seat.expires=r.expires;running=true;persist();onStatus(r.status==='pending'?'Solicitud enviada. Espera a que te acepten.':'Preparando vuelo…',r.status);
   if(kind==='create'){leader=seat.pilot;epoch=1;}
   void poll();
   return {...seat,status:r.status};
  }catch(e){unlocked();seat=null;throw e;}
 }
 function publishView(value,seq){
  if(!value?.sectors?.[1]?.pilots||!Number.isSafeInteger(seq)||seq<viewSeq)return;
  for(const shot of value.sectors?.[1]?.shots??[])if(shot.shooter&&shot.seq){
   seenPilotBeams.add(shot.seq);
   if(seenPilotBeams.size>256)seenPilotBeams.delete(seenPilotBeams.values().next().value);
  }
  latest=value;viewSeq=seq;onView(value,isLeader());onReady(info());
 }
 function closeLanes(){
  for(const lane of lanes.values()){lane.peer?.close();lane.local?.close();}
  lanes.clear();paths.clear();
 }
 function sendFrame(lane,packet){
  const send=lane?.send??lane?.localSend;if(!send)return false;
  const data=JSON.stringify(packet);
  if(data.length>MAX_FRAME)return false;
  if(data.length<14000)return send(packet);
  const id=crypto.randomUUID(),size=12000,count=Math.ceil(data.length/size);
  for(let i=0;i<count;i++)if(!send({type:'chunk',id,i,count,data:data.slice(i*size,(i+1)*size)}))return false;
  return true;
 }
 function receivePacket(lane,packet){
  if(packet?.type==='chunk'){
   if(!Number.isInteger(packet.i)||!Number.isInteger(packet.count)||packet.count<1||packet.count>16||packet.i<0||packet.i>=packet.count||typeof packet.data!=='string'||packet.data.length>12000)return;
   if(lane.chunk?.id!==packet.id)lane.chunk={id:packet.id,parts:Array(packet.count).fill(null)};
   if(lane.chunk.parts.length!==packet.count)return;
   lane.chunk.parts[packet.i]=packet.data;
   if(lane.chunk.parts.every(x=>x!==null)){try{const value=JSON.parse(lane.chunk.parts.join(''));lane.chunk=null;receivePacket(lane,value);}catch{}}
   return;
  }
  if(packet?.epoch!==epoch||!leaseOK())return;
  if(isLeader()&&packet.type==='input'&&sim&&Array.isArray(packet.commands)){
   for(const c of packet.commands.slice(0,40))sim.input(lane.member.id,c);
  }else if(!isLeader()&&lane.member.id===leader&&packet.type==='view')publishView(packet.view,packet.seq);
 }
 function wire(member){
  const old=lanes.get(member.id);
  if(old?.member.connection===member.connection)return old;
  if(old){old.peer?.close();old.local?.close();lanes.delete(member.id);}
  if(!direct&&!local)return;
  const lane={member,epoch,send:null,chunk:null,received:null};
  lanes.set(member.id,lane);
  const generation=epoch;
  if(local){
   const pair=[connection,member.connection].sort().join(':');
   lane.local=local('orbita:cells2:'+seat.id+':'+epoch+':'+pair);
   const transmit=packet=>{try{lane.local.postMessage({sender:connection,packet});return true;}catch{return false;}};
   lane.local.onmessage=e=>{
    if(closed||generation!==epoch||lanes.get(member.id)!==lane||e.data?.sender!==member.connection)return;
    if(e.data.packet?.type==='local-hello'||e.data.packet?.type==='local-ack'){
     lane.localSend=transmit;
     if(!lane.send)paths.set(member.id,'local');
     if(e.data.packet.type==='local-hello')transmit({type:'local-ack'});
    }else receivePacket(lane,e.data.packet);
   };
   lane.hello=()=>transmit({type:'local-hello'});
   lane.hello();
  }
  lane.peer=direct?.({role:isLeader()?'A':'B',publish:description=>{
   if(!closed&&generation===epoch&&lanes.get(member.id)===lane)void call('signal',{epoch:generation,target:member.id,targetConnection:member.connection,description}).catch(()=>{});
  },onMail:p=>{if(lanes.get(member.id)===lane&&generation===epoch)receivePacket(lane,p);},
  onChannel:send=>{if(lanes.get(member.id)===lane){lane.send=send;paths.set(member.id,'rtc');}},
  onLoss:()=>{if(lanes.get(member.id)===lane){lane.send=null;if(lane.localSend)paths.set(member.id,'local');else paths.delete(member.id);}}});
  return lane;
 }
 function updateLanes(signals){
  const peers=members.filter(m=>m.online&&m.id!==seat.pilot&&(isLeader()||m.id===leader));
  for(const [id,lane] of lanes)if(!peers.some(m=>m.id===id)){lane.peer?.close();lane.local?.close();lanes.delete(id);paths.delete(id);}
  for(const m of peers){const lane=wire(m);if(lane&&!lane.localSend)lane.hello?.();}
  for(const s of signals??[]){
   const lane=lanes.get(s.from);
   if(lane&&lane.member.connection===s.connection&&lane.received!==s.description.sdp){
    lane.received=s.description.sdp;void lane.peer?.remote(s.description);
   }
  }
 }
 function checkpoint(){
  return {epoch,seq:Math.max(frameSeq,seenSeq)+1,world:sim.save()};
 }
 function applyCheckpoint(c,restore){
  if(!c?.world||!Number.isSafeInteger(c.seq))return;
  seenSeq=Math.max(seenSeq,c.seq);
  // A flight saved before the Worker checked worlds may hold a broken one.
  // Start a new world after it instead of failing on every takeover.
  if(!isWorld(c.world))return;
  committed=c;
  commands=commands.filter(x=>x.seq>(c.world.acks?.[seat.pilot]??0));
  commandSeq=Math.max(commandSeq,c.world.acks?.[seat.pilot]??0);
  if(restore){sim=multiSimulation({instance:seat.pilot,clock,restore:c.world});frameSeq=c.seq;viewSeq=0;}
  else if(!isLeader()&&c.seq>=viewSeq){
   const follower=multiSimulation({instance:seat.pilot,clock,restore:c.world});
   const view=follower.view(),shots=view.sectors[1].shots,now=clock();
   // A 500 ms checkpoint can outlive the visible 260 ms laser. Present
   // each fresh confirmed PvP beam once in the HTTPS fallback, without
   // replaying damage or repeating a beam already rendered over WebRTC.
   for(const shot of c.world.pvpShots??[]){
    if(!shot.shooter||!shot.seq||seenPilotBeams.has(shot.seq)||shot.until+900<=now||shots.some(s=>s.seq===shot.seq))continue;
    shots.push({...shot,until:now+260});
   }
   publishView(view,c.seq);
  }
 }
 async function poll(){
  if(closed||!running||polling)return;
  polling=true;const begin=clock();
  let sent=null;
  try{
   if(isLeader()&&sim&&leaseOK())sent=checkpoint();
   const r=await call('sync',{epoch,seenSeq,commands,...(sent?{checkpoint:sent,careers:sim.careers()}:{})});
   if(closed)return;
   if(r.status!=='approved'){
    onStatus(r.status==='pending'?'Solicitud enviada. Espera a que te acepten.':r.status==='denied'?'No se aceptó la invitación.':r.status==='removed'?'El creador te retiró del vuelo.':'La solicitud caducó. Abre el enlace otra vez.',r.status);
    if(r.status!=='pending'){running=false;leaseUntil=0;creator=false;closeLanes();unlocked();}
    return;
   }
   const changed=epoch!==r.epoch||leader!==r.leader;
   if(changed){closeLanes();sim=null;viewSeq=0;latest=null;}
   epoch=r.epoch;leader=r.leader;leaseUntil=begin+r.lease-180;members=r.members;pending=r.pending;creator=r.creator===true;
   seat.expires=r.expires;
   if(sent&&!changed&&sent.epoch===epoch&&r.checkpointAck===sent.seq){seenSeq=Math.max(seenSeq,sent.seq);frameSeq=Math.max(frameSeq,sent.seq);committed=sent;commands=commands.filter(x=>x.seq>(sent.world.acks?.[seat.pilot]??0));}
   if(r.checkpoint)applyCheckpoint(r.checkpoint,isLeader()&&!sim);
   if(isLeader()&&!sim){
    sim=multiSimulation({instance:seat.pilot,clock,restore:committed?.world});
    frameSeq=seenSeq;
   }
   if(isLeader()&&sim){
    sim.members(members);
    for(const peer of r.inputs??[])for(const c of peer.commands)sim.input(peer.id,c);
    for(const c of commands)sim.input(seat.pilot,c);
   }
   updateLanes(r.signals);
   onStatus(null,'approved');onMembership(info());persist();
  }catch(e){
   if(e.status===410){running=false;closeLanes();unlocked();onExpired(seat);return;}
   if(e.status===409&&e.code==='connection-replaced'){running=false;closeLanes();unlocked();onStatus('Continuaste este vuelo en otra pestaña.');return;}
   if(e.status===409&&e.code==='career-elsewhere'){running=false;leaseUntil=0;closeLanes();unlocked();onStatus('Tu piloto entró en otro vuelo, quizá desde otro dispositivo. Tu progreso sigue allí.','elsewhere');return;}
   // A failed lease/checkpoint is not retried as a mutation after expiry.
   if(e.status===409)leaseUntil=0;
   onStatus(leaseOK()?'Reconectando…':'Esperando a otro piloto…');
  }finally{polling=false;if(running&&!closed)timer=setTimeout(poll,500);}
 }
 function wake(){
  if(!running||closed||polling)return;
  clearTimeout(timer);void poll();
 }
 function tick(){
  if(!running||closed)return;
  if(!leaseOK())return;
  if(isLeader()&&sim){
   sim.step();
   const view=sim.view();publishView(view,++frameSeq);
   if(clock()-lastFrame>=100){lastFrame=clock();for(const lane of lanes.values())sendFrame(lane,{type:'view',epoch,seq:frameSeq,view});}
  }
 }
 function input(raw){
  const cmd=multiCommand(raw);
  if(!cmd||!running||!latest||!leaseOK()||!latest.sectors?.[1]?.pilots?.[seat.pilot])return false;
  // Coalesce uncommitted steering; leave every combat/equipment command
  // ordered and replayable. No client may choose another pilot's identity.
  if(['steer','move','waypoint','stop','dock'].includes(cmd.kind)&&commands.length&&['steer','move','waypoint','stop','dock'].includes(commands.at(-1).command.kind))commands.pop();
  if(commands.length>=40)return false;
  const envelope={seq:++commandSeq,command:cmd};commands.push(envelope);
  if(isLeader()&&sim)sim.input(seat.pilot,envelope);
  else sendFrame(lanes.get(leader),{type:'input',epoch,commands});
  return true;
 }
 async function close({leave=true}={}){
  if(closed)return;closed=true;running=false;clearTimeout(timer);closeLanes();
  if(seat&&leave){
   let body={epoch,commands};if(isLeader()&&sim&&leaseOK())Object.assign(body,{checkpoint:checkpoint(),careers:sim.careers()});
   // keepalive is only safe below the browser's 64 KiB cap.
   try{await call('leave',body,JSON.stringify(body).length<58000);}catch{}
  }
  persist();unlocked();
 }
 return {create:data=>start('create',data),join:data=>start('join',data),resume:data=>start('resume',data),tick,input,info,wake,
  remove:target=>call('remove',{target}),decide:(target,approve)=>call('decide',{epoch,target,approve}),close};
}
