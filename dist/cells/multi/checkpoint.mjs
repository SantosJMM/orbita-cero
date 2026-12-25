// Shape and size limits of a stored flight. The Worker rejects a checkpoint
// that a later simulator could not load; browsers apply the same check before
// they restore one. These rules protect the format, not fair play.
import {readContracts} from '../missions/contracts.mjs?v=98';
import {readDanger} from '../missions/danger.mjs?v=107';
import {isCareer} from '../ships/career.mjs?v=107';
import {MAX_HOLD,MAX_HULL,hullOf,readFit} from '../ships/loadout.mjs?v=107';

// Frame numbers advance about 20 times per second and are saved twice per
// second, so an honest step stays far below this limit.
export const MAX_SEQ_STEP=10_000;
export const MAX_COMMAND_SEQ=2**40;

const PILOT=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ENEMY_SLOT=/^[AB][234]?$/;
const CELL=/^[AB]$/;
const COUNT_LIMIT=1e9;

const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const optional=check=>v=>v===undefined||v===null||check(v);
const between=(min,max)=>v=>Number.isFinite(v)&&v>=min&&v<=max;
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=COUNT_LIMIT;
const life=v=>count(v)&&v>0;
const flag=v=>typeof v==='boolean';
const text=max=>v=>typeof v==='string'&&v.length<=max;
const pilotId=v=>typeof v==='string'&&PILOT.test(v);
const list=(check,max)=>v=>Array.isArray(v)&&v.length<=max&&v.every(check);
const map=(key,check)=>v=>isRecord(v)&&Object.entries(v).every(([k,x])=>key.test(k)&&check(x));
const shape=fields=>v=>isRecord(v)&&Object.entries(fields).every(([k,check])=>check(v[k]));
const number=Number.isFinite;

const place={x:between(0,3200),y:between(0,2000)};
const point=shape(place);
const route=optional(list(point,256));
const contact={...place,id:pilotId,life};
const lives=map(ENEMY_SLOT,life);

const core=shape({slot:v=>ENEMY_SLOT.test(v),life,...place,carried:flag,escorted:optional(flag),looted:optional(flag)});
const progress=v=>shape({
 kills:count,delivered:count,lastLife:lives,
 // `core` comes from checkpoints made before ships had a hold.
 cores:optional(list(core,MAX_HOLD+6)),core:optional(core),
 looted:optional(count),
 escort:v=>v===undefined||shape({count,lastCore:lives})(v),
 escortedDeliveries:optional(count),
})(v)&&readContracts(v)!==null&&readDanger(v)!==null;
const vessel=shape({
 ...place,slot:v=>v==='a'||v==='b',a:number,hp:between(0,MAX_HULL),life,
 x2:optional(place.x),y2:optional(place.y),route,routeGoal:optional(point),
 seen:optional(number),steerUntil:optional(number),cool:optional(number),hurt:optional(number),back:optional(number),
 fit:v=>readFit(v)!==null,
 progress:v=>v===undefined||progress(v),
 career:v=>v===undefined||shape({claim:life,base:isCareer})(v),
 pvp:v=>v===undefined||shape({kills:count,deaths:count,bounties:optional(count),claimed:optional(count)})(v),
});
const ship=v=>vessel(v)&&v.hp<=hullOf(v);
const enemy=shape({
 ...place,a:number,hp:between(0,1000),life,home:optional(point),route,
 patrol:optional(v=>[0,1,2,3].includes(v)),owner:optional(v=>CELL.test(v)),handoff:optional(count),
 offered:optional(flag),reported:optional(flag),mode:optional(text(16)),tracking:optional(pilotId),
 alert:optional(pilotId),alertLife:optional(life),
 scan:optional(shape({...contact,at:number})),aim:optional(shape({...contact,at:number})),
 report:optional(shape(contact)),escape:optional(point),
 ...Object.fromEntries(['cool','back','hurt','downAt','routeAt','alertUntil','scanAfter','searchUntil','escapeAt']
  .map(k=>[k,optional(number)])),
});
const clocks=optional(map(CELL,optional(number)));
const units=optional(map(ENEMY_SLOT,enemy));
const world=shape({
 pilots:map(PILOT,ship),
 parked:optional(map(PILOT,ship)),
 acks:optional(map(PILOT,v=>Number.isSafeInteger(v)&&v>=0&&v<=MAX_COMMAND_SEQ)),
 pve:v=>v===undefined||shape({
  army:units,replica:units,waves:clocks,remoteWaves:clocks,gates:clocks,remoteGates:clocks,seq:optional(count),
 })(v),
 loot:optional(list(shape({...place,slot:v=>ENEMY_SLOT.test(v),life,until:number}),50)),
 pvpSeq:optional(count),
 pvpShots:optional(list(shape({
  seq:text(64),...place,x2:place.x,y2:place.y,slot:text(8),blocked:flag,until:number,
  shooter:pilotId,target:pilotId,kind:v=>v===undefined||v==='heavy',
 }),32)),
});
export const isWorld=v=>world(v);
