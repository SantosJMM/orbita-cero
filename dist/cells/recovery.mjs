import {isPilotId} from '../rtc-peer.js?v=92';
const prefix='orbita-cero:cells:recovery:v1:';
const roleOK=r=>r==='A'||r==='B';
const keyOK=k=>/^[a-f0-9]{64}$/.test(k??'');
const good=(r,now)=>r?.v===1&&r.node?.v===1&&isPilotId(r.instance)&&isPilotId(r.seat?.id)&&
 roleOK(r.seat.role)&&keyOK(r.seat.key)&&keyOK(r.seat.invite)&&r.seat.expires>now;
export function flightRecovery(storage,clock=Date.now){
 const key=(id,role)=>prefix+id+':'+role;
 return {
  get(id,role){
   try{const r=JSON.parse(storage.getItem(key(id,role)));return good(r,clock())?r:null;}catch{return null;}
  },
  save(r){
   if(!good(r,clock()))return false;
   try{storage.setItem(key(r.seat.id,r.seat.role),JSON.stringify(r));return true;}catch{return false;}
  },
  remove(id,role){
   try{storage.removeItem(key(id,role));}catch{}
  },
  list(){
   const result=[];
   try{
    for(let i=storage.length-1;i>=0;i--){
     const k=storage.key(i);if(!k?.startsWith(prefix))continue;
     let r;try{r=JSON.parse(storage.getItem(k));}catch{}
     if(!good(r,clock()))storage.removeItem(k);else result.push(r);
    }
   }catch{}
   return result.sort((a,b)=>b.savedAt-a.savedAt).slice(0,8);
  }
 };
}
export function recoveryRef(href){
 const q=new URLSearchParams(new URL(href).hash.slice(1));
 const id=q.get('reanudar'),role=q.get('plaza');
 return isPilotId(id)&&roleOK(role)?{id,role}:null;
}
export function recoveryURL(href,id,role){
 const url=new URL(href);
 url.hash=new URLSearchParams({reanudar:id,plaza:role}).toString();
 return url.href;
}
