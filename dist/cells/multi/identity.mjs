import {isPilotId} from '../../rtc-peer.js?v=96';
const PREFIX='orbita-cero:cells:v2:';
const validKey=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const randomKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
export function multiLink(href){
 const h=new URLSearchParams(new URL(href).hash.slice(1)),id=h.get('vuelo2'),invite=h.get('acceso'),pilot=h.get('piloto');
 return isPilotId(id)&&validKey(invite)?{id,invite}:isPilotId(id)&&isPilotId(pilot)?{id,pilot}:null;
}
// Links and saved seats of the two-seat flights that existed before v2.
export const isRetiredLink=href=>/^#(?:vuelo|reanudar)=/.test(new URL(href).hash);
export function forgetRetiredFlights(storage){
 try{
  for(let i=storage.length-1;i>=0;i--){
   const key=storage.key(i);
   if(key?.startsWith('orbita-cero:cells:recovery:v1:'))storage.removeItem(key);
  }
 }catch{}
}
export function multiURL(href,{id,pilot,invite}){
 const u=new URL('arena.html',new URL('./',href));u.searchParams.set('modo','celdas');
 u.hash=new URLSearchParams({vuelo2:id,...(invite?{acceso:invite}:{piloto:pilot})}).toString();return u.href;
}
export function multiRecovery(storage,clock=Date.now){
 const good=r=>isPilotId(r?.id)&&isPilotId(r.pilot)&&validKey(r.key)&&validKey(r.invite)&&r.expires>clock();
 const key=(id,pilot)=>PREFIX+id+':'+pilot;
 return {
  get(id,pilot){try{const r=JSON.parse(storage.getItem(key(id,pilot)));return good(r)?r:null;}catch{return null;}},
  save(r){try{if(!good(r))return false;storage.setItem(key(r.id,r.pilot),JSON.stringify(r));return true;}catch{return false;}},
  list(){const list=[];try{for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(PREFIX))continue;const r=JSON.parse(storage.getItem(k));if(good(r))list.push(r);}}catch{}return list.sort((a,b)=>b.savedAt-a.savedAt);},
  remove(id,pilot){try{storage.removeItem(key(id,pilot));}catch{}}
 };
}
// The pilot's permanent identity for careers. It is separate from the seats of
// each flight, never reaches other pilots, and is lost with the browser data
// unless a transfer code took it to another device first.
const CAREER='orbita-cero:career:v1';
export function readCareer(storage){
 try{const c=JSON.parse(storage.getItem(CAREER));return isPilotId(c?.id)&&validKey(c.key)?{id:c.id,key:c.key}:null;}catch{return null;}
}
export function replaceCareer(storage,career){
 try{storage.setItem(CAREER,JSON.stringify({id:career.id,key:career.key}));}catch{}
 return readCareer(storage)?.id===career.id;
}
export function openCareer(storage){
 const saved=readCareer(storage);
 if(saved)return saved;
 try{storage.setItem(CAREER,JSON.stringify({id:crypto.randomUUID(),key:randomKey()}));}catch{}
 return readCareer(storage);
}
