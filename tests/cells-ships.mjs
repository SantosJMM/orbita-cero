import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newFit,readFit,resetFit,startBoost,SHIP_PROFILES} from '../dist/cells/ships/loadout.mjs';
import {cargoOf,careerOf,creditsOf,settleSalvage,shipOffer,takeShip} from '../dist/cells/ships/economy.mjs';
import {NEW_CAREER,acceptCareer,enlist,isCareer} from '../dist/cells/ships/career.mjs';
import {multiCommand,multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {isWorld} from '../dist/cells/multi/checkpoint.mjs';
import {mayTakeShip,projectStationShop,shipStats} from '../dist/ui/station-shop.mjs';
import {projectFlightReadout} from '../dist/ui/flight-readout.mjs';
import {cruiseSpeed} from '../dist/sim.js';
import {sectorOf} from '../dist/sectors.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';

const {x,y,r}=sectorOf(LAB_SECTOR).dock;
const pilot=(earned=0,extra={})=>enlist({x,y,hp:100,life:1,fit:newFit({profile:'vigia',weapon:'laser'}),...extra},{claim:1,state:{...NEW_CAREER,earned}});
const cores=n=>Array.from({length:n},(_,i)=>({slot:'A',life:i+1,x:600,y:1500,carried:true}));

test('a ship is bought once at the station and changing back is free',()=>{
 const p=pilot(6000);
 assert.equal(shipOffer(p,'vigia'),'active');assert.equal(shipOffer(p,'bastion'),'funds');assert.equal(shipOffer(p,'otra'),'unavailable');
 p.x+=r+1;assert.equal(shipOffer(p,'saeta'),'station');assert.equal(takeShip(p,'saeta'),false);p.x-=r+1;
 assert.equal(takeShip(p,'bastion'),false);
 assert.ok(takeShip(p,'saeta'));assert.equal(creditsOf(p),1000);assert.equal(takeShip(p,'saeta'),false);
 assert.ok(takeShip(p,'vigia'));assert.ok(takeShip(p,'saeta'));assert.equal(creditsOf(p),1000);
 assert.deepEqual(p.fit.ships,['saeta']);assert.ok(readFit(p.fit));
 p.hp=0;assert.equal(shipOffer(p,'vigia'),'defeated');
 resetFit(p);assert.equal(p.fit.profile,'saeta');assert.deepEqual(p.fit.ships,['saeta']);
});
test('damage and shield follow the pilot, so changing ship never repairs',()=>{
 const p=pilot(20000);p.fit.shieldModule='reinforced';p.hp=50;p.fit.shield=30;
 assert.ok(takeShip(p,'bastion'));
 assert.equal(p.hp,90);assert.equal(p.fit.shield,40);assert.equal(p.fit.shieldModule,'reinforced');
 assert.ok(takeShip(p,'vigia'));assert.equal(p.hp,50);assert.equal(p.fit.shield,30);
});
test('hold, speed and boost depend on the ship',()=>{
 const p=pilot(30000);
 for(const [id,full] of [['vigia',8],['saeta',6],['bastion',14]]){
  if(p.fit.profile!==id)assert.ok(takeShip(p,id));
  p.progress={kills:20,delivered:0,lastLife:{A:20},cores:cores(20).map(c=>({...c,carried:false}))};
  Object.assign(p,{x:600,y:1500});settleSalvage(p);
  assert.equal(cargoOf(p).length,full);
  assert.ok(Math.abs(cruiseSpeed(p)-200*SHIP_PROFILES[id].speed)<1e-9);
  Object.assign(p,{x,y,x2:x+300});p.progress.cores=[];p.fit.boostWait=0;
  assert.ok(startBoost(p));assert.equal(p.fit.boostWait,id==='saeta'?4000:6000);
 }
 assert.ok(cruiseSpeed(pilot())===290);
});
test('ships without payment are refused in fittings, careers and checkpoints',()=>{
 const free=newFit({profile:'bastion',weapon:'laser'});
 assert.equal(readFit(free),null);assert.ok(readFit({...free,ships:['bastion']}));
 for(const ships of [[],['vigia'],['saeta','saeta'],['otra'],'saeta'])assert.equal(readFit({...newFit({profile:'vigia',weapon:'laser'}),ships}),null);
 const own={...NEW_CAREER,earned:5000,ships:['saeta'],ship:'saeta'};
 assert.ok(isCareer(own));assert.equal(isCareer({...own,ship:'bastion'}),false);assert.equal(isCareer({...NEW_CAREER,ship:'saeta'}),false);
 const accept=(next,saved={...NEW_CAREER,earned:5000})=>acceptCareer({next,saved,base:saved,elapsed:60000,rivals:false});
 assert.deepEqual(accept(own),own);
 assert.equal(accept({...own,earned:4999},{...NEW_CAREER,earned:4999}),null);
 assert.equal(accept({...NEW_CAREER,earned:6000},own),null,'a bought ship cannot disappear');
});
test('the simulator sells ships and a new flight starts in the last one used',()=>{
 let t=1000;const id=crypto.randomUUID();
 const start=(career,restore)=>{const s=multiSimulation({instance:id,clock:()=>t,restore});s.members([{id,name:'Ana',weapon:'laser',online:true,career}]);return s;};
 let sim=start({claim:1,state:{...NEW_CAREER,earned:12000}});
 const world=JSON.parse(JSON.stringify(sim.save()));Object.assign(world.pilots[id],{x,y});
 sim=start(undefined,world);
 assert.equal(multiCommand({kind:'take-ship',ship:'otra'}),null);
 assert.ok(sim.input(id,{seq:1,command:{kind:'take-ship',ship:'bastion'}}));
 const saved=JSON.parse(JSON.stringify(sim.save()));
 assert.equal(saved.pilots[id].hp,180);assert.ok(isWorld(saved));
 const {state}=sim.careers()[id];
 assert.deepEqual([state.ships,state.ship],[['bastion'],'bastion']);assert.deepEqual(careerOf(saved.pilots[id]),state);
 const next=start({claim:2,state}).save().pilots[id];
 assert.equal(next.fit.profile,'bastion');assert.equal(next.hp,180);assert.equal(next.fit.shield,60);assert.equal(creditsOf(next),0);
 saved.pilots[id].hp=181;assert.equal(isWorld(saved),false);
 saved.pilots[id]={...saved.pilots[id],hp:101,fit:newFit({profile:'vigia',weapon:'laser'})};assert.equal(isWorld(saved),false);
});
test('the station shows what each ship offers and the hull reads as a percentage',()=>{
 const own=pilot(5000),context={playableCells:true,own,sector:LAB_SECTOR,demo:{run:true,leaseOK:true,ready:true,side:'A'}};
 const view=projectStationShop(context);
 assert.equal(view.text.takeVigia,'Nave en uso');assert.equal(view.text.takeSaeta,'Comprar · 5000 cr.');assert.equal(view.disabled.takeSaeta,false);
 assert.equal(view.text.bastionHint,'Faltan 7000 cr.');assert.equal(mayTakeShip(context,'bastion'),false);
 assert.equal(shipStats('saeta'),'Casco 80 · Escudo 40 · Bodega 6 · Velocidad +20 %');
 assert.match(shipStats('bastion'),/−12 %$/);
 takeShip(own,'saeta');own.hp=40;
 const after=projectStationShop(context);
 assert.equal(after.text.saetaBadge,'En uso');assert.equal(after.text.takeVigia,'Usar esta nave');assert.equal(after.text.saetaPrice,'Tuya');
 const hud=projectFlightReadout({state:{score:{a:0,b:0},pilotCount:1,drone:{hp:0},enemies:{}},own,id:'p',sector:{id:3,w:1,h:1},playableCells:true,launch:{},now:0});
 assert.equal(hud.text.hullText,'50%');assert.equal(hud.value.hp,50);
});
