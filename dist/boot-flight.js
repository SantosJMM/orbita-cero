import {flightURL,homeURL,parseFlight,readPilot,roomHangarURL,previewURL} from './pilot.js?v=5-v45';
import {creatorCall} from './creator-client.js?v=1';
import {signalHangar} from './hangar-client.js?v=2';
const here=location.href,intent=parseFlight(here);
function backFromInvalid(message){
 try{if(parent!==window&&parent.orbitaRoomBridge?.room===intent.id){parent.orbitaRoomBridge.back(message);return;}}catch{}
 location.replace(previewURL(here));
}
let pilot;
try{pilot=readPilot(localStorage);}catch{}
if(intent.lab){
 try{if((await creatorCall('session')).authorized)start();else location.replace('./creator.html');}
 catch{location.replace('./creator.html');}
}else if(intent.id&&!intent.offer&&!intent.answer){
 let embedded=false;
 try{embedded=parent!==window&&parent.orbitaRoomBridge?.room===intent.id;}catch{}
 if(intent.autoJoin&&!embedded)location.replace(roomHangarURL(here,true));
 else if(!pilot||!intent.autoJoin||!embedded)backFromInvalid();
 else{
  try{
   const status=await signalHangar('inspect',intent.id);
   if(status.member&&status.state==='known')start();
   else backFromInvalid('No se pudo abrir este vuelo. Revisa si el servidor sigue disponible.');
  }catch{backFromInvalid('No se pudo comprobar el servidor. Intenta entrar de nuevo.');}
 }
}else if(!pilot||!intent.requested||intent.invalid){
 const target=homeURL(here),arena=flightURL(here);
 if(!pilot&&intent.requested&&!intent.invalid){target.search=arena.search;target.hash=arena.hash;}
 location.replace(target);
}else start();
function start(){
 const script=document.createElement('script');
 script.src='./vendor/phaser-4.3.0.min.js';
 const failed=()=>{
  const message='No se pudo cargar el motor de vuelo. Intenta entrar de nuevo.';
  if(parent!==window)backFromInvalid(message);
  else{document.documentElement.dataset.flightReveal='failed';document.getElementById('status').textContent=message;}
 };
 script.onload=()=>void import('./game.js?v=ph58-v77').catch(error=>{ console.error('Error al iniciar el vuelo',error);failed(); });
 script.onerror=failed;
 document.head.append(script);
}
