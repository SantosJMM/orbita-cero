import {openCellDirect} from './cells-direct.mjs?v=1-v49';
import {isPilotId} from '../rtc-peer.js?v=4';
const recentTypes=new Set(['view','ping','pong']);
const hex=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
export function cellInvite(href){
 const u=new URL(href),f=new URLSearchParams(u.hash.slice(1)),id=f.get('vuelo'),invite=f.get('acceso');
 return isPilotId(id)&&/^[a-f0-9]{64}$/.test(invite??'')?{id,invite}:null;
}
export function cellRelay({onOpen,onMessage,onClose,onStatus,onPath=()=>{},onAdmission=()=>{},onExpired=()=>{},authority=null,checkpoint=()=>true,clock=Date.now,lock=seatLock,openDirect=opts=>typeof RTCPeerConnection==='function'?openCellDirect(opts):null,openLocal=name=>typeof BroadcastChannel==='function'?new BroadcastChannel(name):null,request=fetch,schedule=setTimeout,cancel=clearTimeout}){
 let active=null;
 async function call(payload,signal,keepalive=false){
  const res=await request('/api/cells',{method:'POST',mode:'same-origin',cache:'no-store',keepalive,
   headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal});
  if(!res.ok)throw Object.assign(new Error({
   401:'Inicia sesión para conectar.',403:'Este navegador no tiene acceso al vuelo.',
   404:'El enlace venció o ya lo abrió otro navegador.',409:'Llegaste al límite de vuelos activos. Cierra uno antes de crear otro.',
   410:'Este vuelo venció. Crea un vuelo nuevo para continuar.',
  }[res.status]??'No se pudo conectar al vuelo.'),{status:res.status});
  return res.json();
 }
 const mail=s=>({ack:s.inbox,frames:s.frames,telemetry:Object.values(s.telemetry)});
 function save(s){
  if(!s.registered)return true;
  return checkpoint({id:s.id,key:s.key,invite:s.invite,role:s.role,sequence:s.sequence,inbox:s.inbox,revision:s.revision,
   frames:s.frames,teleSeq:s.teleSeq,teleSeen:s.teleSeen,expires:s.expires,iceGen:s.gen})!==false;
 }
 function path(s){
  const age=clock();
  return s.rtcSend&&s.rtcSeen&&age-s.rtcSeen<1800?'rtc':
   s.localSeen&&age-s.localSeen<1800?'local':'internet';
 }
 function updatePath(s){
  const value=path(s);
  if(value!==s.lastPath){s.lastPath=value;onPath(value);}
 }
 function postFast(s){
  if(active!==s||!s.open||s.paused)return;
  const m={side:s.role,...mail(s)};
  if(s.rtcSend&&!s.rtcSend(m)){s.rtcSeen=0;updatePath(s);}
  if(!s.local||path(s)==='rtc')return;
  try{s.local.postMessage(m);}catch{}
 }
 function openRTC(s,gen,recovery){
  if(s.gen===gen)return;
  const prev=s.direct;s.gen=gen;s.signal=null;s.rtcSend=null;s.rtcSeen=0;s.direct=null;prev?.close();
  s.rtcStarted=clock();s.attempts++;
  try{s.direct=openDirect({role:s.role,
   publish(d){if(active===s&&s.gen===gen)s.signal={...d,gen,...(recovery?{recovery}:{})};},
   onChannel(send){if(active===s&&s.gen===gen){s.rtcSend=send;postFast(s);}},
   onMail(m){
    if(active!==s||s.gen!==gen||!s.open||s.paused||!s.rtcSend||m?.side!==(s.role==='A'?'B':'A')||!validMail(s,m))return;
    s.rtcSeen=clock();s.attempts=0;
    if(s.role==='B'){s.rejoin=null;s.requestIce=null;s.asked=s.rtcSeen;}
    updatePath(s);
    if(receiveMail(s,m))postFast(s);
   },
   onLoss(){if(active!==s||s.gen!==gen)return;s.rtcSend=null;s.rtcSeen=0;updatePath(s);},
  });}catch{}
 }
 function negotiate(s,m){
  if(path(s)==='local')return;
  const sig=m.signal,t=clock();
  if(s.role==='A'){
   const want=isPilotId(m.requestIce)&&s.remoteRequest!==m.requestIce;
   // The old connection may still look direct on A immediately after B reloads.
   // A new request from the same authenticated seat fences off that connection.
   const explicit=want&&t-s.rtcStarted>=650;
   const stale=s.attempts<3&&path(s)==='internet'&&t-s.rtcStarted>6500;
   if(!s.gen||explicit||stale){
    if(want)s.remoteRequest=m.requestIce;
    openRTC(s,crypto.randomUUID(),s.remoteRequest);
   }
   if(sig?.type==='answer'&&sig.gen===s.gen)void s.direct?.remote(sig);
  }else{
   const freshOffer=sig?.type==='offer'&&isPilotId(sig.gen)&&sig.gen!==s.oldIce;
   // Do not spend the new browser's handshake on the stored, already-used offer.
   // For an older A, accept a different untagged offer after a brief grace period.
   const intended=!s.rejoin||sig?.recovery===s.rejoin||t-s.pairedAt>1900;
   if(freshOffer&&intended){
    if(sig.gen!==s.gen)openRTC(s,sig.gen);
    if(sig.gen===s.gen)void s.direct?.remote(sig);
   }
   if(path(s)==='internet'&&t-(s.rtcStarted||s.pairedAt)>5000&&t-s.asked>5000&&(!s.requestIce||t-s.asked>15000)){
    s.requestIce=crypto.randomUUID();s.asked=t;
    if(s.rejoin)s.rejoin=s.requestIce;
   }
  }
 }
 function validMail(s,m){
  return Number.isSafeInteger(m?.ack)&&m.ack>=0&&m.ack<=s.sequence&&Array.isArray(m.frames)&&m.frames.length<=32;
 }
 function receiveMail(s,m){
  // Both paths share the same cursor: a retransmission cannot repeat an action.
  if(!validMail(s,m))return false;
  const priorCount=s.frames.length;
  s.frames=s.frames.filter(f=>f.n>m.ack);
  const prior=s.inbox;
  for(const f of m.frames){
   if(f?.n!==s.inbox+1||f.message?.session!==s.id||f.message?.side!==(s.role==='A'?'B':'A'))continue;
   const previous=s.inbox;s.inbox=f.n;onMessage(f.message);
   if(!save(s)){
    s.inbox=previous;s.paused=true;s.open=false;
    onClose();onStatus('No se pudo guardar el vuelo. Reabre desde tu último punto de recuperación.');return false;
   }
   if(active!==s||s.paused)break;
  }
  if(active===s&&!s.paused&&Array.isArray(m.telemetry)&&m.telemetry.length<=3){
   for(const f of m.telemetry){
    const packet=f?.message;
    if(!Number.isSafeInteger(f?.n)||!recentTypes.has(packet?.type)||packet.session!==s.id||packet.side!==(s.role==='A'?'B':'A')||f.n<=(s.teleSeen[packet.type]??0))continue;
    s.teleSeen[packet.type]=f.n;onMessage(packet);
   }
  }
  if(s.frames.length!==priorCount)save(s);
  return prior!==s.inbox;
 }
 function setupLocal(s){
  if(s.local)return;
  try{s.local=openLocal('orbita-cero:cells:local:v2:'+s.id+':'+s.invite);}catch{return;}
  if(!s.local)return;
  s.local.addEventListener('message',({data})=>{
   if(active!==s||!s.open||s.paused||data?.side!==(s.role==='A'?'B':'A'))return;
   s.localSeen=clock();updatePath(s);
   if(receiveMail(s,data))postFast(s);
  });
 }
 function start(s){
  if(s.timer!=null||s.busy)return;
  const poll=async()=>{
   s.timer=null;
   if(active!==s||s.paused)return;
   s.busy=true;
   const sent=s.revision,startedAt=Date.now();
   try{
    if(!s.registered){
     const response=await call({op:'join-status',id:s.id,key:s.key},s.abort.signal);
     if(active!==s)return;
     if(response.status==='denied'){close();onStatus('El anfitrión no aceptó la solicitud.');return;}
     if(response.status!=='approved'){onStatus('Esperando que aprueben tu cuenta…');return;}
     s.registered=true;save(s);
    }
    const data=path(s)==='internet'?mail(s):{ack:s.inbox,frames:[]};
    const r=await call({op:'sync',id:s.id,key:s.key,rev:sent,...(authority?{authority:1,canContinue:authority.canContinue(),...(authority.startSolo?{startSolo:true}:{})}:{}),mail:{...data,...(s.signal?{signal:s.signal}:{}),...(s.requestIce?{requestIce:s.requestIce}:{})}},s.abort.signal);
    if(active!==s||s.paused)return;
    if(Number.isSafeInteger(r.rev))s.revision=Math.max(s.revision,r.rev+1);
    if(Number.isSafeInteger(r.expires))s.expires=Math.max(s.expires,r.expires);
    if(s.role==='A')onAdmission(r.pending??null);
    if(authority&&r.authority)authority.receive({...r.authority,peerPresent:r.remoteLive===true,until:startedAt+r.authority.lease-180});
    if(!r.paired){
     if(authority?.startSolo&&r.authority?.solo==='A'){
      onStatus('Vuelo iniciado. Puedes invitar a otro piloto cuando quieras.');
      save(s);
     }else onStatus('Esperando que abran el enlace…');
     return;
    }
    s.paired=true;
    if(!s.open){
     s.open=true;setupLocal(s);
     onOpen((message,quiet)=>{
      if(active!==s||!s.open)return false;
      if(recentTypes.has(message.type)){
       s.telemetry[message.type]={n:++s.teleSeq,message};postFast(s);return true;
      }
      if(s.frames.length>=32||(quiet&&s.frames.length>=25))return false;
      const next={n:s.sequence+1,message};
      if(JSON.stringify([...s.frames,next]).length>8600)return false;
      s.sequence++;s.frames.push(next);
      if(!save(s)){s.frames.pop();s.sequence--;onStatus('No se pudo guardar el relevo.');return false;}
      postFast(s);return true;
     });
    }
    receiveMail(s,r.mail);
    // Give same-profile tabs time to discover their local connection before ICE.
    if(s.pairedAt===null)s.pairedAt=clock();
    if(clock()-s.pairedAt>=500||r.mail.signal||r.mail.requestIce)negotiate(s,r.mail);
    updatePath(s);postFast(s);
    s.errors=0;
   }catch(e){
    if(active!==s||s.paused)return;
    if(e.status===410){expire(s,e);return;}
    if([401,403,404].includes(e.status)){close();onStatus(e.message);return;}
    if(++s.errors>=3&&s.open&&path(s)==='internet'){s.open=false;onPath('internet');onClose();}
    onStatus('Red interrumpida. Reintentando…');
   }finally{
    s.busy=false;
    if(active===s&&!s.paused){
     s.revision=Math.max(s.revision,sent+1);
     s.timer=schedule(poll,s.errors?1000:path(s)!=='internet'?950:s.paired?240:850);
    }
   }
  };
  void poll();
 }
 function close({notify=true,leave=false}={}){
  const s=active;active=null;
  if(!s)return;
  const rev=s.revision+1;
  s.revision+=2;save(s);
  const release=leave&&s.registered?call({op:'leave',id:s.id,key:s.key,rev},undefined,true).catch(()=>null):null;
  cancel(s.timer);s.abort.abort();s.local?.close();s.direct?.close();s.release?.();
  if(notify)onClose();
  return release;
 }
 function expire(s,error){
  close({notify:false});
  onExpired({id:s.id,role:s.role,message:error.message});
 }
 async function enter(id,invite,role,resume=null){
  if(active)throw Error('Recarga ambos navegadores si quieres crear otro vuelo.');
  const rejoin=role==='B'&&resume?crypto.randomUUID():null;
  const s={id,invite,role,registered:false,local:null,localSeen:0,pairedAt:null,direct:null,gen:null,signal:null,
   rtcSeen:0,rtcSend:null,rtcStarted:0,attempts:0,requestIce:rejoin,asked:rejoin?clock():0,rejoin,oldIce:resume?.iceGen??null,remoteRequest:null,lastPath:'internet',
   key:resume?.key??hex(),sequence:resume?.sequence??0,inbox:resume?.inbox??0,revision:resume?resume.revision+4:1,
   frames:resume?.frames??[],telemetry:{},teleSeq:(resume?.teleSeq??0)+(resume?256:0),teleSeen:resume?.teleSeen??{},
   expires:resume?.expires??clock()+3600000,open:false,paused:false,paired:false,busy:false,timer:null,errors:0,abort:new AbortController()};
  active=s;
  try{
   s.release=await lock(id,role,!!resume);
   const j=await call({op:resume?'resume':role==='A'?'create':'join',id,invite,key:s.key},s.abort.signal);
   if(active!==s)throw Error('Vuelo cancelado.');
   if(j.status==='denied')throw Error('El anfitrión no aceptó la solicitud.');
   s.registered=j.status!=='pending';
   if(Number.isSafeInteger(j.expires))s.expires=j.expires;
  }catch(e){
   if(active===s){
    if(e.status===410)expire(s,e);
    else close({notify:false});
   }
   throw e;
  }
  return ()=>{save(s);start(s);};
 }
 return {
  async create(href){
   const id=crypto.randomUUID(),invite=hex(),begin=await enter(id,invite,'A');
   const url=new URL(href);url.hash=new URLSearchParams({vuelo:id,acceso:invite}).toString();
   return {id,href:url.href,begin};
  },
  join:(id,invite)=>enter(id,invite,'B'),
  resumeSaved:s=>enter(s.id,s.invite,s.role,s),
  save(){if(active)save(active);},
  async decide(request,approve){const s=active;if(s?.role==='A')await call({op:'decide',id:s.id,key:s.key,request,approve},s.abort.signal);},
  pause(){const s=active;if(!s||s.paused)return;s.paused=true;cancel(s.timer);s.timer=null;s.open=false;onClose();},
  resume(){const s=active;if(!s||!s.paused)return;s.paused=false;start(s);},
  close,
 };
}

function seatLock(id,role,resume){
 if(!globalThis.navigator?.locks)return resume?
  Promise.reject(Error('Este navegador no permite reanudar una plaza de forma segura.')):Promise.resolve(()=>{});
 return new Promise((resolve,reject)=>{
  const timer=AbortSignal.timeout(2500);
  navigator.locks.request('orbita-cero-seat:'+id+':'+role,{signal:timer},lock=>{
   if(!lock){reject(Error('Esta plaza ya está abierta en otra pestaña.'));return;}
   return new Promise(release=>resolve(release));
  }).catch(()=>reject(Error('Esta plaza ya está abierta en otra pestaña.')));
 });
}
