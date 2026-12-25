// PvP ranking and saved career on the hangar page. Names come from other
// pilots, so they are only ever written as text.
import {DEFAULT_SHIP,SHIP_PROFILES} from '../cells/ships/loadout.mjs?v=106';

const levelName=(n,basic)=>[basic,'I','II','III'][n];
const cell=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
const plural=(n,one,many)=>n+' '+(n===1?one:many);
export const careerLine=me=>me?'Nave '+(SHIP_PROFILES[me.ship]??SHIP_PROFILES[DEFAULT_SHIP]).name+' · '+me.credits.toLocaleString('es')+' cr. · '+plural(me.delivered,'núcleo vendido','núcleos vendidos')+
 ' · Escudo '+levelName(me.shield,'básico')+' · Arma '+levelName(me.weapon,'básica'):'';
export function placeLine({top,me}){
 if(!top.length)return 'Aún no hay duelos. Derriba a otro piloto y serás el primero.';
 if(!me?.place)return 'Todavía no has derribado a ningún piloto.';
 return me.place>top.length?'Vas en el puesto '+me.place+' con '+plural(me.points,'punto','puntos')+'.':'';
}
export async function loadRanking(credential,request=fetch){
 const res=await request('/api/ranking',{method:'POST',mode:'same-origin',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify(credential?{id:credential.id,key:credential.key}:{})});
 if(!res.ok)throw Error('ranking');
 return res.json();
}
export function paintRanking(by,data){
 by('rankingTable').hidden=!data.top.length;
 by('rankingRows').replaceChildren(...data.top.map(x=>{
  const row=document.createElement('tr'),name=cell('th',x.name+(x.self?' · Tú':''));
  name.scope='row';row.classList.toggle('self',x.self);
  row.append(cell('td',x.place),name,cell('td',x.points),cell('td',x.kills),cell('td',x.deaths));
  return row;
 }));
 by('rankingNote').textContent=placeLine(data);
 by('careerLine').textContent=careerLine(data.me);
}
