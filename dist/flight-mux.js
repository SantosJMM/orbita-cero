import {isPilotId} from './rtc-peer.js?v=96';
export const HANGAR_CHANNEL='orbita-cero-control-v1';
const FLIGHT_PREFIX='orbita-cero-flight-v1:';
export const isMuxFlight=label=>typeof label==='string'&&label.startsWith(FLIGHT_PREFIX)&&isPilotId(label.slice(FLIGHT_PREFIX.length));

export function wireFlightMux(peer,control,{onLost=()=>{},clock=Date.now,makeId=()=>crypto.randomUUID(),
 every=(fn,ms)=>setInterval(fn,ms),clear=id=>clearInterval(id)}={}){
 let intent=null,remote=null,flight=null,attempted=null,alive=true,seen=clock();
 const send=packet=>{
  if(!alive||control.readyState!=='open'||control.bufferedAmount>8192)return false;
  try{control.send(JSON.stringify(packet));return true;}catch{return false;}
 };
 function dropFlight(){
  const old=flight;flight=null;old?.close();
 }
 function offer(){
  if(!alive||control.readyState!=='open'||intent?.role!=='host'||remote?.role!=='guest'||flight||attempted===remote.id)return;
  attempted=remote.id;
  const channel=peer.createDataChannel(FLIGHT_PREFIX+remote.id,{ordered:true});
  assignFlight(channel);
 }
 function assignFlight(channel){
  const owner=intent;
  flight=channel;
  channel.addEventListener('close',()=>{if(flight===channel)flight=null;},{once:true});
  const publish=()=>{
   if(!alive||intent!==owner||flight!==channel){channel.close();return;}
   owner.open(channel);
  };
  // A guest must register its receiver before it sends hello on the flight
  // channel; both ends are synchronously attached on the datachannel event.
  publish();
 }
 function receive({data}){
  if(typeof data!=='string'||data.length>768)return;
  let m;try{m=JSON.parse(data);}catch{return;}
  if(m?.type!=='control')return;
  if(m.intent!==null&&(!isPilotId(m.intent?.id)||!['host','guest'].includes(m.intent?.role)))return;
  seen=clock();
  if(remote?.id!==m.intent?.id||remote?.role!==m.intent?.role){
   const old=remote;remote=m.intent;
   if(intent?.role==='host'&&old?.id!==remote?.id)dropFlight();
   offer();
  }
 }
 function accept({channel}){
  if(!isMuxFlight(channel.label))return;
  if(!alive||intent?.role!=='guest'||channel.label!==FLIGHT_PREFIX+intent.id||flight){channel.close();return;}
  assignFlight(channel);
 }
 const announce=()=>send({type:'control',intent:intent?{role:intent.role,id:intent.id}:null});
 function onOpen(){seen=clock();announce();}
 function lost(){close();onLost();}
 function close(){
  if(!alive)return;
  alive=false;control.removeEventListener('open',onOpen);control.removeEventListener('close',lost);
  control.removeEventListener('message',receive);peer.removeEventListener('datachannel',accept);
  clear(timer);dropFlight();
 }
 control.addEventListener('message',receive);control.addEventListener('open',onOpen);control.addEventListener('close',lost);
 peer.addEventListener('datachannel',accept);
 const timer=every(()=>{
  if(control.readyState==='open'&&clock()-seen>26000){lost();return;}
  announce();
 },1800);
 if(control.readyState==='open')onOpen();
 return {
  set(role,open,id=makeId()){
   if(!alive||!['host','guest'].includes(role)||typeof open!=='function'||!isPilotId(id))return ()=>{};
   const owner={role,open,id};
   intent=owner;attempted=null;dropFlight();announce();offer();
   return ()=>{
    if(intent!==owner)return;
    intent=null;dropFlight();attempted=null;announce();
   };
  },
  close,
 };
}
