// A scout's callsign belongs to its birth slot, but its simulation belongs to
// its current cell. An offered scout is frozen until the destination adopts it.
import {LAB_CELL} from '../../../lab-geometry.js?v=2-v40';
import {cell,stats} from './profiles.mjs?v=3-v72';

export const mobile=k=>stats(k)?.mobile===true;
export const unitCell=(k,d)=>mobile(k)?d?.owner??cell(k):cell(k);
export const otherCell=c=>c==='A'?'B':'A';
export const transferAge=d=>(d?.handoff??0)*2+(d?.offered?0:1);
export const newest=(own,peer)=>!own||peer&&transferAge(peer)>transferAge(own)?peer:own;
export const seam=LAB_CELL.w;
export const scoutBounds=c=>c==='A'?[36,seam]:[seam,3164];

export function adoptScout(k,d){
 const owner=otherCell(unitCell(k,d));
 return {...d,owner,offered:false,travel:false,x:seam+(owner==='A'?-16:16),
  home:{x:seam+(owner==='A'?-95:95),y:d.y},route:null,patrol:0};
}

export function offerScout(d){
 d.handoff=(d.handoff??0)+1;
 d.offered=true;
 d.route=null;
}
