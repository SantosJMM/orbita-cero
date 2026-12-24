import {decodeCode,isPilotId} from './rtc-peer.js?v=92';

export function matchLink(href,id,mode=null,code=null){
 if(!isPilotId(id))throw TypeError('Invalid match id');
 const url=new URL(href);
 if(url.pathname.endsWith('/arena.html'))url.pathname=url.pathname.slice(0,-'arena.html'.length);
 url.searchParams.delete('modo');
 url.searchParams.delete('sala');
 url.searchParams.set('sala',id);
 url.hash=mode?new URLSearchParams({[mode]:code}).toString():'';
 return url.href;
}
export function parseMatchLink(href){
 const url=new URL(href),id=url.searchParams.get('sala');
 const fragment=new URLSearchParams(url.hash.slice(1));
 return {id:isPilotId(id)?id:null,offer:fragment.get('invitacion'),answer:fragment.get('respuesta')};
}
const RECENT='orbita-cero:phaser:recent:v1';
export function recentMatches(storage){
 function list(){
  try{
   const data=JSON.parse(storage.getItem(RECENT));
   if(Array.isArray(data))return data.filter(r=>isPilotId(r?.id)&&Number.isFinite(r?.at)).slice(0,10);
  }catch{}
  return [];
 }
 return {list,remember(id,at=Date.now()){
  if(!isPilotId(id))return;
  try{storage.setItem(RECENT,JSON.stringify([{id,at},...list().filter(r=>r.id!==id)].slice(0,10)));}catch{}
 },clearReviewed(records){
  const approved=new Map(records.map(r=>[r.id,r.at]));
  try{
   const before=list(),remaining=before.filter(r=>approved.get(r.id)!==r.at);
   const cleared=before.length-remaining.length;
   if(!cleared)return {ok:true,cleared:0};
   if(remaining.length)storage.setItem(RECENT,JSON.stringify(remaining));
   else storage.removeItem(RECENT);
   return {ok:true,cleared};
  }catch{return {ok:false,cleared:0};}
 }};
}
const mailboxName=room=>'orbita-cero:respuesta:v1:'+room;
const defaultChannel=name=>new BroadcastChannel(name);

// This mailbox never creates a peer connection. It only moves the response
// between tabs of the host's browser; the host panel must approve it.
export function listenReply(room,onRequest,{openChannel=defaultChannel}={}){
 if(!isPilotId(room))throw TypeError('Invalid room');
 const channel=openChannel(mailboxName(room));
 function receive(e){
  const msg=e.data;
  if(msg?.type!=='request'||!isPilotId(msg.id)||typeof msg.code!=='string'||msg.code.length>32000)return;
  let reply;
  try{reply=decodeCode(msg.code,'answer',room);}catch{return;}
  const state=onRequest(reply,msg.id);
  if(state==='received'||state==='busy')channel.postMessage({type:state,id:msg.id});
 }
 channel.addEventListener('message',receive);
 return ()=>{channel.removeEventListener('message',receive);channel.close();};
}

export function forwardReply(code,{openChannel=defaultChannel,id=crypto.randomUUID(),timeout=2600,signal}={}){
 const {room}=decodeCode(code,'answer');
 if(signal?.aborted)return Promise.resolve('cancelled');
 return new Promise(resolve=>{
  const ch=openChannel(mailboxName(room));let finished=false;
  const packet={type:'request',id,code:code.replace(/\s/g,'')};
  function done(outcome){
   if(finished)return;
   finished=true;clearTimeout(timer);clearInterval(retry);
   signal?.removeEventListener('abort',abort);
   ch.removeEventListener('message',receive);ch.close();resolve(outcome);
  }
  function abort(){done('cancelled');}
  function receive({data:m}){
   if(m?.id===id&&['received','busy'].includes(m.type))done(m.type);
  }
  const timer=setTimeout(()=>done('not-found'),timeout);
  const retry=setInterval(()=>ch.postMessage(packet),350);
  ch.addEventListener('message',receive);
  signal?.addEventListener('abort',abort,{once:true});
  try{ch.postMessage(packet);}
  catch{done('not-found');}
 });
}
