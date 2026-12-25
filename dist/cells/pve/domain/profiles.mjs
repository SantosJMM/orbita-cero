// Stable slot IDs and balance data shared by simulation and replication.
import {DRONE_HP} from '../../../sim.js?v=106';

export const WAVE_DELAY=7500,HUNT_DELAY=8000,HUNT_LEVEL=2;
export const SPAWN_GAP=1100,MAX_DOWN=3600000,ALERT_MS=6500,ESCAPE_REPLAN=650;
export const MODES=['patrol','chase','aim','retreat','return','scan','investigate','withdraw'];
const interceptor=Object.freeze(
 {kind:'interceptor',name:'Interceptor',role:'Respuesta rápida',art:'interceptor',searchMs:9500,maxHP:110,speed:211,detect:300,range:245,stand:185,wind:430,leads:true,cadence:1430,damage:8,baseReturn:0});
const guard=Object.freeze({kind:'guard',name:'Guardia',role:'Defensa territorial',art:'guardia',maxHP:DRONE_HP,speed:102,detect:395,leash:590,range:285,stand:230,wind:530,leads:true,cadence:1920,damage:10,baseReturn:3300,previousReturn:7200});
const scout=Object.freeze({kind:'scout',name:'Explorador',role:'Reconocimiento',art:'explorador',mobile:true,scanMs:1450,scanCooldown:13000,retreatFraction:.25,maxHP:80,speed:159,detect:450,leash:630,range:245,stand:190,wind:385,cadence:1530,damage:5,baseReturn:4400,previousReturn:8800});
export const enemyProfiles=Object.freeze({guard,scout,interceptor});
export const SCAN_MS=scout.scanMs,SCAN_COOLDOWN=scout.scanCooldown,SEARCH_MS=interceptor.searchMs;
export function enemyBrief(kind,damage=enemyProfiles[kind]?.damage){
 const p=enemyProfiles[kind];if(!p)return '';
 const detail={
  scout:'Escanea '+p.scanMs/1000+' s, pide refuerzos y se retira al '+Math.round(p.retreatFraction*100)+'% de casco.',
  guard:'Defiende su puesto; dispara primero si invades su territorio.',
  interceptor:'Acude a la señal del Explorador y busca durante '+p.searchMs/1000+' s.',
 }[kind];
 return p.role+' · '+p.maxHP+' casco · '+damage+' daño. '+detail;
}

// Slot IDs are stable for existing flights; no character in an ID selects a
// behavior. The explicit berth record owns enemy type, home cell and spawn rule.
export const spawnSlots=Object.freeze(Object.fromEntries(Object.entries({
 A:{cell:'A',type:'guard',arrival:'initial'},
 A2:{cell:'A',type:'scout',arrival:'wave'},
 A3:{cell:'A',type:'interceptor',arrival:'dispatch'},
 A4:{cell:'A',type:'interceptor',arrival:'hunt'},
 B:{cell:'B',type:'guard',arrival:'initial'},
 B2:{cell:'B',type:'scout',arrival:'wave'},
 B3:{cell:'B',type:'interceptor',arrival:'dispatch'},
 B4:{cell:'B',type:'interceptor',arrival:'hunt'},
}).map(([key,value])=>[key,Object.freeze(value)])));
export const slots=Object.freeze(Object.keys(spawnSlots));
export const ENEMIES=Object.freeze(slots.map(k=>'enemy-'+k));
const berth=k=>Object.hasOwn(spawnSlots,k)?spawnSlots[k]:undefined;
export const cell=k=>berth(k)?.cell;
export function stats(k){return enemyProfiles[berth(k)?.type];}
export const slotFor=(home,type)=>slots.find(k=>cell(k)===home&&spawnSlots[k].type===type);

const order=['initial','wave','dispatch','hunt'];
const simSlots=Object.freeze(Object.fromEntries(['A','B'].map(home=>[home,Object.freeze(
 slots.filter(k=>stats(k).mobile||cell(k)===home)
  .sort((a,b)=>order.indexOf(spawnSlots[a].arrival)-order.indexOf(spawnSlots[b].arrival))
)])));
export const slotsForSimulation=home=>simSlots[home];
