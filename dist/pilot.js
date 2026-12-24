import {decodeCode,isPilotId} from './rtc-peer.js?v=92';
import {multiLink} from './cells/multi/identity.mjs?v=92';
import {parseMatchLink} from './match-links.js?v=92';
const PROFILE='orbita-cero:pilot:v1';
const localRoom=/^[a-f0-9]{8}-[a-f0-9]{3}$/;

export function normalizedName(value){
 if(typeof value!=='string'||/[\p{Cc}\p{Cf}\p{Cs}\r\n]/u.test(value))return null;
 const name=value.normalize('NFC').trim().replace(/\s+/gu,' ');
 const size=[...name].length;
 return size>=2&&size<=24&&/[\p{L}\p{N}]/u.test(name)?name:null;
}
export function readPilot(storage){
 try{
  const p=JSON.parse(storage.getItem(PROFILE)),name=normalizedName(p?.name);
  if(isPilotId(p?.id)&&name)return {id:p.id,name};
 }catch{}
 return null;
}
export function savePilot(storage,value,makeId=()=>crypto.randomUUID()){
 const name=normalizedName(value);
 if(!name)return null;
 try{
  const p={id:readPilot(storage)?.id??makeId(),name};
  if(!isPilotId(p.id))return null;
  storage.setItem(PROFILE,JSON.stringify(p));
  const saved=readPilot(storage);
  return saved?.id===p.id&&saved.name===p.name?saved:null;
 }catch{return null;}
}
export function homeURL(href){
 return new URL('./',href);
}
export function parseFlight(href){
 const u=new URL(href),p=parseMatchLink(href),mode=u.searchParams.get('modo');
 let offer=null,answer=null;
 for(const [code,type] of [[p.offer,'offer'],[p.answer,'answer']]){
  if(code!==null){try{
   const value=decodeCode(code,type);
   if(p.id&&value.match&&p.id!==value.match)return {invalid:true};
   if(type==='offer')offer=code;else answer=code;
  }catch{return {invalid:true};}}
 }
 if(offer&&answer)return {invalid:true};
 const local=!p.id&&!offer&&!answer&&(mode==='practica'||localRoom.test(u.searchParams.get('sala')??''));
 const lab=!p.id&&!offer&&!answer&&!local&&mode==='laboratorio';
 const cells=!p.id&&!offer&&!answer&&!local&&mode==='celdas';
 const create=!p.id&&!offer&&!answer&&!local&&mode==='crear';
 return {id:p.id,offer,answer,local,create,lab,cells,autoJoin:!!p.id&&mode==='jugar',requested:!!(p.id||offer||answer||local||create||lab||cells)};
}
export function flightURL(href,mode=null){
 const u=new URL('arena.html',homeURL(href));
 if(mode)u.searchParams.set('modo',mode);
 else{
  const old=new URL(href);u.search=old.search;u.hash=old.hash;
 }
 return u;
}
export function roomFlightURL(href){
 const url=flightURL(href);
 url.searchParams.set('modo','jugar');
 return url;
}
export function roomHangarURL(href,playing=false){
 const old=new URL(href),url=homeURL(href);
 const room=parseFlight(old).id;
 if(room){
  url.searchParams.set('sala',room);
  if(playing)url.searchParams.set('modo','jugar');
 }
 if(old.searchParams.get('controles')==='tactiles')url.searchParams.set('controles','tactiles');
 return url;
}
export function previewURL(href){
 const old=new URL(href),url=homeURL(href);
 url.search=old.search;if(!multiLink(old.href))url.searchParams.delete('modo');url.hash=old.hash;
 return url;
}
export function safeInvitation(raw,base){
 if(typeof raw!=='string'||raw.length>36000)return null;
 try{
  const u=new URL(raw.trim(),base),root=homeURL(base);
  if(u.origin!==root.origin||u.username||u.password||
    ![root.pathname,...['arena.html','index.html'].map(file=>new URL(file,root).pathname)].includes(u.pathname))return null;
  const intent=parseFlight(u.href);
  return !intent.invalid&&!intent.answer&&(intent.id||intent.offer||multiLink(u.href))?flightURL(u.href):null;
 }catch{return null;}
}
