// Stable slot IDs and balance data shared by simulation and replication.
import {DRONE_HP} from '../../../sim.js?v=waypoint1-v40';

export const WAVE_DELAY=7500;
export const SPAWN_GAP=1100,MAX_DOWN=3600000,ALERT_MS=6500,ESCAPE_REPLAN=650;
export const SCAN_MS=1450;
export const SEARCH_MS=9500,SCAN_COOLDOWN=13000;
export const MODES=['patrol','chase','aim','retreat','return','scan','investigate','withdraw'];
export const slots=['A','A2','A3','B','B2','B3'];
export const ENEMIES=slots.map(k=>'enemy-'+k);
export const cell=k=>k[0];
const interceptor=Object.freeze(
 {kind:'interceptor',maxHP:110,speed:211,detect:300,range:245,stand:185,wind:430,cadence:1430,damage:8,baseReturn:0});
const guard=Object.freeze({kind:'guard',maxHP:DRONE_HP,speed:102,detect:395,leash:590,range:285,stand:230,wind:530,cadence:1920,damage:10,baseReturn:3300,previousReturn:7200});
const scout=Object.freeze({kind:'scout',maxHP:80,speed:159,detect:450,leash:630,range:245,stand:190,wind:385,cadence:1530,damage:5,baseReturn:4400,previousReturn:8800});
export const stats=k=>k.endsWith('3')?interceptor:k.length===1?guard:scout;
