import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPilotCombat,pilotFireCommand} from '../dist/cells/pvp/domain/combat.mjs';
import {multiSimulation,multiCommand} from '../dist/cells/multi/simulation.mjs';
import {newFit,stepFit,weaponOf} from '../dist/cells/ships/loadout.mjs';
import {creditsOf} from '../dist/cells/ships/economy.mjs';
import {projectCombatReadout} from '../dist/ui/combat-readout.mjs';
import {droneDistance} from '../dist/drone-distance.js';

const id=()=>crypto.randomUUID();
const ship=(x,y,weapon='laser')=>({x,y,hp:100,life:1,slot:'a',seen:1000,a:0,x2:null,y2:null,back:0,fit:newFit({profile:'vigia',weapon})});
const fixture=(positions=[[1500,250],[1700,250]])=>{
 const a=id(),b=id(),pilots={[a]:ship(...positions[0]),[b]:ship(...positions[1])},beams=[];
 const combat=createPilotCombat({pilots,onBeam:(...args)=>beams.push(args)});
 const command=(from=a,to=b,extra={})=>({kind:'fire',target:to,life:pilots[to].life,attackerLife:pilots[from].life,...extra});
 return {a,b,pilots,beams,combat,command};
};
test('cross-border PvP respects equipped weapon, shield and cooldown, with pilot IDs and life validation',()=>{
 const {a,b,pilots,beams,combat,command}=fixture(),p=pilots[a],q=pilots[b];
 assert.ok(pilotFireCommand(command()));assert.deepEqual(multiCommand(command()),command());
 assert.equal(pilotFireCommand({...command(),attackerLife:undefined}),null);
 assert.equal(combat.fire(a,command(a,a),1000),false);
 assert.equal(combat.fire(a,command(a,b,{life:2}),1000),false);
 assert.equal(combat.fire(a,command(a,b,{attackerLife:2}),1000),false);
 assert.ok(combat.fire(a,command(),1000));assert.equal(q.fit.shield,20);assert.equal(q.hp,100);
 assert.equal(beams[0].at(-2),a);assert.equal(beams[0].at(-1),b);
 assert.equal(combat.fire(a,command(),1001),false);assert.equal(q.fit.shield,20);
 stepFit(p,.520);assert.ok(combat.fire(a,command(),1520));assert.equal(q.fit.shield,0);
 stepFit(p,.520);assert.ok(combat.fire(a,command(),2040));assert.equal(q.hp,80);
 p.fit.weaponModule='amplifier';stepFit(p,.520);assert.ok(combat.fire(a,command(),2560));assert.equal(q.hp,55);
 assert.equal(weaponOf(p).damage,25);
});
test('station protects both sides; range and asteroid obstruction are authoritative',()=>{
 for(const points of [[[1600,900],[1400,900]],[[1400,900],[1600,900]],[[1500,250],[1931,250]]]){
  const {a,b,pilots,combat,command,beams}=fixture(points);
  assert.equal(combat.fire(a,command(),1000),false);assert.equal(pilots[b].fit.shield,40);assert.equal(beams.length,0);
 }
 const {a,b,pilots,combat,command,beams}=fixture([[1200,725],[1430,725]]);
 assert.ok(combat.fire(a,command(),1000));assert.equal(pilots[b].fit.shield,40);
 assert.equal(beams[0][4],true);assert.equal(pilots[a].fit.weaponWait,520);
});
test('kill, death, cargo, credits and modules are isolated and survive checkpoints and respawn',()=>{
 let now=1000;const clock=()=>now;
 const {a,b,pilots}=fixture();const p=pilots[a],q=pilots[b];
 q.hp=20;q.fit.shield=0;q.fit.shieldModule='reinforced';q.progress={kills:3,delivered:2,lastLife:{A:3},core:{slot:'A',life:3,x:q.x,y:q.y,carried:true}};
 const roster=[{id:a,name:'A',weapon:'laser',online:true},{id:b,name:'B',weapon:'laser',online:true}];
 const sim=multiSimulation({instance:a,clock,restore:{pilots}});sim.members(roster);
 const fire={seq:1,command:{kind:'fire',target:b,life:1,attackerLife:1}};
 assert.ok(sim.input(a,fire));
 const saved=sim.save();assert.equal(saved.pilots[b].hp,0);assert.equal(saved.pilots[b].back,3500);
 assert.deepEqual(saved.pilots[a].pvp,{kills:1,deaths:0});assert.deepEqual(saved.pilots[b].pvp,{kills:0,deaths:1});
 assert.equal(saved.pilots[b].progress.core,null);assert.equal(creditsOf(saved.pilots[b]),50);assert.equal(creditsOf(saved.pilots[a]),0);
 assert.ok(saved.pvpShots.length);assert.equal(sim.view().sectors[1].shots[0].shooter,a);
 const next=multiSimulation({instance:b,clock,restore:saved});next.members(roster);
 assert.equal(next.input(a,fire),false);assert.equal(next.input(b,{seq:1,command:{kind:'respawn'}}),false);
 now=3501;assert.ok(next.input(b,{seq:2,command:{kind:'respawn'}}));
 const r=next.save().pilots[b];assert.equal(r.life,2);assert.equal(r.hp,100);assert.equal(r.fit.shield,60);assert.equal(creditsOf(r),50);assert.equal(r.pvp.deaths,1);
 assert.equal(next.input(a,{seq:2,command:fire.command}),false);
 assert.equal(next.save().pilots[a].pvp.kills,1);
});
test('target HUD identifies a pilot rather than a drone and reports actual shield and range',()=>{
 const a=ship(0,0),b=ship(420,0);
 const view=projectCombatReadout({cells:true,own:a,targetId:id(),target:b,pilotTarget:true,targetName:'Minini'});
 assert.equal(view.target,'Blanco: Minini · 100/100');assert.equal(view.brief,'PvP · Escudo 40/40');
 assert.equal(droneDistance(a,b,{range:430,detect:430}).zone,'fire');
 b.x=431;assert.equal(droneDistance(a,b,{range:430,detect:430}).zone,'outside');
});
