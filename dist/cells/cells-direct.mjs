import {waitForGathering} from '../rtc-peer.js?v=92';
const LABEL='orbita-cero-cells-direct-v1';
const ICE=[{urls:'stun:stun.cloudflare.com:3478'}];
const signalOK=(d,type)=>d?.type===type&&typeof d.sdp==='string'&&d.sdp.length<=10000&&
 d.sdp.startsWith('v=0')&&/(^|\n)m=application .*webrtc-datachannel\r?\n/i.test(d.sdp)&&
 !/(^|\n)m=(?!application )/i.test(d.sdp)&&/(^|\n)a=candidate:/i.test(d.sdp);

// Just a reliable data channel. There are no media tracks or TURN servers.
export function openCellDirect({role,publish,onMail,onChannel,onLoss,
 newPeer=()=>new RTCPeerConnection({iceServers:ICE})}){
 const pc=newPeer(),abort=new AbortController();
 let dc=null,closed=false,handled=false;
 function close(){
  if(closed)return;
  closed=true;abort.abort();dc?.close();pc.close();onLoss();
 }
 function wire(channel){
  if(closed||dc||channel.label!==LABEL){channel.close();return;}
  dc=channel;
  const send=mail=>{
   if(closed||dc.readyState!=='open'||dc.bufferedAmount>65536)return false;
   const payload=JSON.stringify(mail);
   if(payload.length>24000)return false;
   try{dc.send(payload);return true;}catch{return false;}
  };
  dc.addEventListener('open',()=>onChannel(send),{once:true});
  dc.addEventListener('close',close,{once:true});
  dc.addEventListener('message',e=>{
   if(closed||typeof e.data!=='string'||e.data.length>24000)return;
   let msg;try{msg=JSON.parse(e.data);}catch{return;}
   onMail(msg);
  });
  if(dc.readyState==='open')onChannel(send);
 }
 pc.addEventListener('connectionstatechange',()=>{
  if(['failed','closed'].includes(pc.connectionState))close();
 });
 async function describe(type){
  await pc.setLocalDescription(type==='offer'?await pc.createOffer():await pc.createAnswer());
  // A blocked STUN request need not discard host candidates gathered on the LAN.
  try{await waitForGathering(pc,abort.signal,3500);}catch(e){if(abort.signal.aborted)throw e;}
  if(closed)return;
  const d={type,sdp:pc.localDescription?.sdp};
  if(!signalOK(d,type))throw Error('No hay rutas WebRTC directas.');
  publish(d);
 }
 if(role==='A'){
  wire(pc.createDataChannel(LABEL,{ordered:true}));
  void describe('offer').catch(close);
 }else pc.addEventListener('datachannel',e=>wire(e.channel));
 return {
  async remote(d){
   const type=role==='A'?'answer':'offer';
   if(closed||handled||!signalOK(d,type))return;
   handled=true;
   try{
    await pc.setRemoteDescription(d);
    if(role==='B'&&!closed)await describe('answer');
   }catch{close();}
  },
  close,
 };
}
