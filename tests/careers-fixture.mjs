// Shared by the career and ranking tests: a real Worker with an empty database.
import '../scripts/build-worker.mjs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';
import {NEW_CAREER} from '../dist/cells/ships/career.mjs';
const {default:site}=await import('../dist/server/index.js');
const origin='https://orbita.test';
export const key=()=>randomBytes(32).toString('hex');
export const career=(changes={},pvp={})=>({...NEW_CAREER,...changes,pvp:{...NEW_CAREER.pvp,...pvp}});
export const pilot=name=>({name,weapon:'laser',career:{id:crypto.randomUUID(),key:key(),name}});
export function fixture(){
 const {db,adapter}=localDatabase();
 const post=(path,body)=>site.fetch(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}),{DB:adapter});
 const enter=async(p,id=crypto.randomUUID(),invite=key(),op='create')=>{
  const seat={id,pilot:crypto.randomUUID(),key:key(),connection:crypto.randomUUID(),name:p.name,weapon:p.weapon};
  const call=async(op,extra={})=>{const res=await post('/api/cells-v2',{...seat,op,...extra});return {code:res.status,...await res.json()};};
  assert.equal((await call(op,{invite,career:p.career})).code,200);
  return {...seat,invite,call,sync:(extra={})=>call('sync',{epoch:1,...extra})};
 };
 // Saves one checkpoint whose only relevant content is the careers map.
 const save=(seat,seq,careers)=>seat.sync({checkpoint:{epoch:1,seq,world:{pilots:{},acks:{}}},careers});
 const stored=p=>{const row=db.prepare('SELECT state FROM cell_careers WHERE id=?').get(p.career.id);return row?.state?JSON.parse(row.state):null;};
 const ranking=async p=>(await post('/api/ranking',p?{id:p.career.id,key:p.career.key}:{})).json();
 return {db,post,enter,save,stored,ranking};
}
