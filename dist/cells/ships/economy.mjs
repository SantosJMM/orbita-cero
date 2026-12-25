// Private-flight salvage. Only the simulator that owns a seat can change it.
// The same pilot record carries cargo, receipts and fitting through a handoff.
import {distance,docked} from '../../sim.js?v=108';
import {LAB_SECTOR} from '../../lab-geometry.js?v=2-v40';
import {slots} from '../pve/domain/profiles.mjs?v=108';
import {contractCredits,readContracts} from '../missions/contracts.mjs?v=98';
import {dangerCredits,readDanger} from '../missions/danger.mjs?v=108';
import {MAX_HOLD,MODULES,REINFORCED_SHIELD,SHIP_PROFILES,boardShip,gearLevel,holdOf,isModule,isShip,moduleLevel,ownsShip,shipsPrice} from './loadout.mjs?v=108';

export const CORE_CREDITS=50;
export const ESCORT_CREDITS=25;
// Paid for each PvP point. `pvp.bounties` counts points, not defeats.
export const BOUNTY_CREDITS=50,MAX_POINTS=3;
export const ESCORTED_DELIVERY_BONUS=25;
const MAX=1_000_000;
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;
const coord=(n,max)=>Number.isFinite(n)&&n>=34&&n<=max;
const ownSlot=slot=>slots.includes(slot);

export function emptyProgress(){return {kills:0,delivered:0,lastLife:{},cores:[]};}
// Cores of defeated drones wait on the map for their own pilot. The oldest
// one is lost when too many are left behind.
const WAITING=6;
export const cargoOf=ship=>(ship?.progress?.cores??[]).filter(c=>c.carried);
export const waitingOf=ship=>(ship?.progress?.cores??[]).filter(c=>!c.carried);
// Checkpoints made before ships had a hold keep their single core.
export function upgradeProgress(progress){
 if(progress&&!progress.cores){progress.cores=progress.core?[progress.core]:[];delete progress.core;}
}
function readLives(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length>slots.length)return null;
 const result={};
 for(const [slot,life] of Object.entries(raw)){
  if(!ownSlot(slot)||!Number.isSafeInteger(life)||life<1)return null;
  result[slot]=life;
 }
 return result;
}
function readEscort(raw){
 if(!raw||!amount(raw.count)||raw.count<1)return null;
 const lastCore=readLives(raw.lastCore);
 if(!lastCore||Object.keys(lastCore).length===0||raw.count<Object.keys(lastCore).length||
  raw.count>Object.values(lastCore).reduce((sum,life)=>sum+life,0))return null;
 return {count:raw.count,lastCore};
}
export function readProgress(raw){
 if(!raw||!amount(raw.kills)||!amount(raw.delivered)||raw.delivered>raw.kills)return null;
 const lastLife=readLives(raw.lastLife);
 if(!lastLife)return null;
 const escort=raw.escort===undefined?undefined:readEscort(raw.escort);
 if(raw.escort!==undefined&&!escort)return null;
 const escorted=raw.escortedDeliveries;
 if(escorted!==undefined&&(!amount(escorted)||escorted>raw.delivered))return null;
 if(raw.looted!==undefined&&!amount(raw.looted))return null;
 const missions=readContracts(raw),risk=readDanger(raw);
 if(!missions||!risk)return null;
 const cores=raw.cores;
 if(!Array.isArray(cores)||cores.length>MAX_HOLD+WAITING||cores.filter(c=>c?.carried).length>MAX_HOLD)return null;
 const own=cores.filter(c=>!c?.looted);
 if(raw.delivered+own.length>raw.kills||new Set(own.map(c=>c?.slot+':'+c?.life)).size<own.length)return null;
 for(const c of cores)if(!c||!ownSlot(c.slot)||!Number.isSafeInteger(c.life)||c.life<1||
  (c.looted!==undefined&&(c.looted!==true||!c.carried||c.escorted))||
  // Dropped cargo came from another pilot, so it has no defeat of its own.
  (!c.looted&&(!Object.hasOwn(lastLife,c.slot)||c.life>lastLife[c.slot]))||
  !coord(c.x,3166)||!coord(c.y,1966)||typeof c.carried!=='boolean'||
  (c.escorted!==undefined&&(c.escorted!==true||!c.carried)))return null;
 return {...missions,...risk,kills:raw.kills,delivered:raw.delivered,lastLife,
  cores:cores.map(c=>({slot:c.slot,life:c.life,x:c.x,y:c.y,carried:c.carried,...(c.escorted?{escorted:true}:{}),...(c.looted?{looted:true}:{})})),
  ...(raw.looted!==undefined?{looted:raw.looted}:{}),...(escort?{escort}:{}),...(escorted!==undefined?{escortedDeliveries:escorted}:{})};
}
export function salvage(ship,slot,enemy){
 if(!ship?.fit||!ship.hp||!ownSlot(slot)||!Number.isSafeInteger(enemy?.life)||enemy.life<1||
  !coord(enemy.x,3166)||!coord(enemy.y,1966))return false;
 const progress=ship.progress??emptyProgress();
 if(enemy.life<=(progress.lastLife[slot]??0)||progress.kills>=MAX)return false;
 progress.kills++;progress.lastLife[slot]=enemy.life;
 progress.cores.push({slot,life:enemy.life,x:Math.round(enemy.x),y:Math.round(enemy.y),carried:false});
 const waiting=progress.cores.filter(c=>!c.carried);
 if(waiting.length>WAITING)progress.cores.splice(progress.cores.indexOf(waiting[0]),1);
 ship.progress=progress;
 return true;
}
// Picks up what is in reach and sells the whole hold at the station. Returns
// the number of cores sold.
export function settleSalvage(ship){
 const p=ship.progress;
 if(!p?.cores.length||!ship.hp)return 0;
 let room=holdOf(ship)-cargoOf(ship).length;
 for(const c of p.cores)if(!c.carried&&room>0&&distance(ship,c)<=58){c.carried=true;room--;}
 if(!docked(ship,LAB_SECTOR))return 0;
 const sold=cargoOf(ship);
 for(const c of sold){
  if(c.looted){p.looted=(p.looted??0)+1;continue;}
  p.delivered++;
  if(c.escorted)p.escortedDeliveries=(p.escortedDeliveries??0)+1;
 }
 p.cores=waitingOf(ship);
 return sold.length;
}
// The next core aboard that an escort can still protect, oldest first.
export function escortable(carrier,lastCore={}){
 return cargoOf(carrier).filter(c=>!c.escorted&&!c.looted&&c.life>(lastCore[c.slot]??0)).sort((a,b)=>a.life-b.life)[0];
}
export const cargoValue=ship=>cargoOf(ship).reduce((sum,c)=>sum+CORE_CREDITS+(c.escorted?ESCORTED_DELIVERY_BONUS:0),0);
// A cargo life can pay the other seat once. Both pilots are mutated together
// by the same simulator; the cargo marker and receipt move with their seats.
export function creditEscort(escort,carrier){
 if(escort===carrier||!escort?.hp||!escort.fit||!carrier?.hp||!carrier.fit)return false;
 if(!readProgress(carrier.progress))return false;
 const p=escort.progress??emptyProgress();
 if(!readProgress(p))return false;
 const previous=p.escort??{count:0,lastCore:{}};
 const c=escortable(carrier,previous.lastCore);
 if(!c||previous.count>=MAX)return false;
 p.escort={count:previous.count+1,lastCore:{...previous.lastCore,[c.slot]:c.life}};
 escort.progress=p;
 c.escorted=true;
 return true;
}
// An installed level includes the price of every level below it. Bought ships stay bought.
export const spentCredits=fit=>Object.values(MODULES).reduce((total,item)=>
 total+(item.level<=moduleLevel(fit,item.field)?item.price:0),shipsPrice(fit?.ships));
export const deliveriesOf=ship=>(ship?.progress?.delivered??0)+(ship?.progress?.looted??0);
// A defeated pilot is worth a bounty only after a delivery since the last
// one, so two pilots cannot trade defeats for credits.
export const bountyOn=ship=>Boolean(ship)&&deliveriesOf(ship)>(ship.pvp?.claimed??0);
// A bounty is worth 0 to 3 points, by how much better or worse equipped the
// loser is. Beating a beginner pays nothing and does not use up their bounty.
export function bountyFor(winner,loser){
 if(!bountyOn(loser))return 0;
 const gap=gearLevel(loser)-gearLevel(winner);
 return gap>=4?3:gap>=2?2:gap>-4?1:0;
}
export function claimBounty(winner,loser){
 const points=bountyFor(winner,loser);
 if(!points)return false;
 loser.pvp={...(loser.pvp??{kills:0,deaths:0}),claimed:deliveriesOf(loser)};
 winner.pvp={...(winner.pvp??{kills:0,deaths:0}),bounties:Math.min(MAX,(winner.pvp?.bounties??0)+points)};
 return true;
}
export const earnedCredits=progress=>((progress?.delivered??0)+(progress?.looted??0))*CORE_CREDITS+
 (progress?.escort?.count??0)*ESCORT_CREDITS+(progress?.escortedDeliveries??0)*ESCORTED_DELIVERY_BONUS+contractCredits(progress)+dangerCredits(progress);
const flightCredits=ship=>earnedCredits(ship?.progress)+(ship?.pvp?.bounties??0)*BOUNTY_CREDITS;
export const creditsOf=ship=>Math.max(0,(ship?.career?.base.earned??0)+flightCredits(ship)-spentCredits(ship?.fit));
export const pvpOf=ship=>Object.fromEntries(['kills','deaths','bounties'].map(k=>[k,(ship?.career?.base.pvp[k]??0)+(ship?.pvp?.[k]??0)]));
// The career to save: what the pilot brought plus what this flight added.
export const careerOf=ship=>({
 earned:ship.career.base.earned+flightCredits(ship),
 kills:ship.career.base.kills+(ship.progress?.kills??0),
 delivered:ship.career.base.delivered+deliveriesOf(ship),
 shield:moduleLevel(ship.fit,'shieldModule'),weapon:moduleLevel(ship.fit,'weaponModule'),
 ...(ship.fit.ships?{ships:ship.fit.ships,ship:ship.fit.profile}:{}),
 pvp:pvpOf(ship),
});

// Single eligibility rule for the simulator and its read-only shop projection.
export function moduleOffer(ship,id){
 if(!isModule(id)||!ship?.fit)return 'unavailable';
 const item=MODULES[id];
 const level=moduleLevel(ship.fit,item.field);
 if(item.level<=level)return 'equipped';
 if(item.level>level+1)return 'unavailable';
 if(!ship.hp)return 'defeated';
 if(creditsOf(ship)<item.price)return 'funds';
 if(!docked(ship,LAB_SECTOR))return 'station';
 return 'ready';
}
export function purchaseModule(ship,id){
 if(moduleOffer(ship,id)!=='ready')return false;
 ship.fit[MODULES[id].field]=id;
 return true;
}
// Buying a ship boards it at once; changing to an owned one is free. Both need
// the station, where the hold has already been sold.
export function shipOffer(ship,id){
 if(!isShip(id)||!ship?.fit)return 'unavailable';
 if(ship.fit.profile===id)return 'active';
 const owned=ownsShip(ship.fit.ships,id);
 if(!ship.hp)return 'defeated';
 if(!owned&&creditsOf(ship)<SHIP_PROFILES[id].price)return 'funds';
 if(!docked(ship,LAB_SECTOR))return 'station';
 return owned?'owned':'ready';
}
export function takeShip(ship,id){
 const offer=shipOffer(ship,id);
 if(offer!=='ready'&&offer!=='owned')return false;
 if(offer==='ready')ship.fit.ships=Object.keys(SHIP_PROFILES).filter(x=>x===id||ship.fit.ships?.includes(x));
 settleSalvage(ship);
 boardShip(ship,id);
 return true;
}
export const purchaseShield=ship=>purchaseModule(ship,REINFORCED_SHIELD);
