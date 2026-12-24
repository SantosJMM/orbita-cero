import {isPilotId} from './rtc-peer.js?v=96';
const prefix='orbita-cero:removed-room:';
export function rememberRemoved(storage,ids){
 for(const id of ids)if(isPilotId(id)){try{storage.setItem(prefix+id,'yes');}catch{}}
}
export function isRemoved(storage,id){
 if(!isPilotId(id))return false;
 try{return storage.getItem(prefix+id)==='yes';}catch{return false;}
}
