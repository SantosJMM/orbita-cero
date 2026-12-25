import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPilotCombat,pilotFireCommand} from '../dist/cells/pvp/domain/combat.mjs';
import {multiSimulation,multiCommand} from '../dist/cells/multi/simulation.mjs';
import {newFit,stepFit,weaponOf,gearLevel} from '../dist/cells/ships/loadout.mjs';
import {BOUNTY_CREDITS,bountyFor,bountyOn,claimBounty,creditsOf,readProgress} from '../dist/cells/ships/economy.mjs';
import {collectLoot,dropCargo,salvageGoal} from '../dist/cells/pvp/domain/loot.mjs';
import {HOLD} from '../dist/sim.js';
import {isWorld} from '../dist/cells/multi/checkpoint.mjs';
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
 q.hp=20;q.fit.shield=0;q.fit.shieldModule='reinforced';q.progress={kills:5,delivered:4,lastLife:{A:5},cores:[{slot:'A',life:5,x:q.x,y:q.y,carried:true}]};
 const roster=[{id:a,name:'A',weapon:'laser',online:true},{id:b,name:'B',weapon:'laser',online:true}];
 const sim=multiSimulation({instance:a,clock,restore:{pilots}});sim.members(roster);
 const fire={seq:1,command:{kind:'fire',target:b,life:1,attackerLife:1}};
 assert.ok(sim.input(a,fire));
 const saved=sim.save();assert.equal(saved.pilots[b].hp,0);assert.equal(saved.pilots[b].back,3500);
 assert.deepEqual(saved.pilots[a].pvp,{kills:1,deaths:0,bounties:1});assert.deepEqual(saved.pilots[b].pvp,{kills:0,deaths:1,claimed:4});
 assert.deepEqual(saved.pilots[b].progress.cores,[]);assert.equal(creditsOf(saved.pilots[b]),50);assert.equal(creditsOf(saved.pilots[a]),50);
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
test('a destroyed carrier drops its core for any pilot, once, also after a takeover',()=>{
 let now=1000;const clock=()=>now;
 const {a,b,pilots}=fixture();const q=pilots[b];
 q.hp=20;q.fit.shield=0;q.progress={kills:1,delivered:0,lastLife:{A:1},cores:[{slot:'A',life:1,x:q.x,y:q.y,carried:true}]};
 const roster=[a,b].map(id=>({id,name:'P',weapon:'laser',online:true})),seq={[a]:0,[b]:0};
 const start=(leader,restore)=>{const s=multiSimulation({instance:leader,clock,restore});s.members(roster);return s;};
 let sim=start(a,{pilots});
 const send=(id,command)=>sim.input(id,{seq:++seq[id],command}),me=()=>sim.view().sectors[1].pilots[a];
 const until=done=>{for(let i=0;i<300&&!done();i++){now+=50;sim.step();}assert.ok(done());};
 assert.match(projectCombatReadout({cells:true,own:pilots[a],targetId:b,target:q,pilotTarget:true}).brief,/Núcleos a bordo: 1/);
 assert.ok(send(a,{kind:'fire',target:b,life:1,attackerLife:1}));
 const [item]=sim.view().sectors[1].loot;
 assert.deepEqual([item.x,item.y,item.until],[1700,250,56000]);
 assert.deepEqual(salvageGoal(me(),[item]),item);
 const saved=JSON.parse(JSON.stringify(sim.save()));assert.ok(isWorld(saved));
 sim=start(b,saved);
 send(a,{kind:'waypoint',x:item.x,y:item.y});until(()=>me().progress?.cores.length);
 assert.equal(sim.view().sectors[1].loot.length,0);
 assert.deepEqual(readProgress(me().progress),me().progress);
 assert.equal(creditsOf(me()),0);
 assert.ok(isWorld(JSON.parse(JSON.stringify(sim.save()))));
 // The core itself pays; keep the drones that wake up out of the fixture.
 const route=JSON.parse(JSON.stringify(sim.save()));route.pve={};Object.assign(route.pilots[a],{x:1600,y:880});
 sim=start(a,route);now+=50;sim.step();
 assert.equal(me().progress.looted,1);assert.equal(me().progress.delivered,0);assert.equal(creditsOf(me()),50);
});
test('dropped cores expire, need a free hold and go to the nearest pilot',()=>{
 const p=ship(100,100),far=ship(140,100),full=ship(101,100);
 full.progress={kills:8,delivered:0,lastLife:{A:8},cores:Array.from({length:HOLD},(_,i)=>({slot:'A',life:i+1,x:0,y:0,carried:true}))};
 const item={slot:'B',life:2,x:100,y:100,until:5000};
 assert.deepEqual(collectLoot([item],{full},4999),[item]);
 assert.deepEqual(collectLoot([item],{full},5000),[]);
 assert.deepEqual(collectLoot([item],{full,far,p},2000),[]);
 assert.equal(p.progress.cores[0].looted,true);assert.equal(far.progress,undefined);
 // The whole hold falls around the wreck.
 const wreck=[];assert.equal(dropCargo(wreck,full,0),true);
 assert.equal(new Set(wreck.map(c=>c.x+':'+c.y)).size,HOLD);assert.deepEqual(full.progress.cores,[]);
 const loot=[],waiting=ship(0,0);
 waiting.progress={kills:1,delivered:0,lastLife:{A:1},cores:[{slot:'A',life:1,x:9,y:9,carried:false}]};
 assert.equal(dropCargo(loot,waiting,0),false);assert.equal(waiting.progress.cores.length,1);assert.deepEqual(loot,[]);
});
test('points follow the difference in equipment and a beginner keeps their bounty',()=>{
 const make=(shield,weapon,profile='vigia')=>{
  const q=ship(1000,1000);
  if(shield)q.fit.shieldModule='reinforced'+(shield>1?'-'+shield:'');
  if(weapon)q.fit.weaponModule='amplifier'+(weapon>1?'-'+weapon:'');
  Object.assign(q.fit,{profile,...(profile==='vigia'?{}:{ships:[profile]})});
  q.progress={kills:1,delivered:1,lastLife:{A:1},cores:[]};return q;
 };
 const full=make(3,3,'bastion');assert.equal(gearLevel(full),8);assert.equal(gearLevel(make(1,0,'saeta')),2);
 const novice=()=>make(0,0);
 for(const [loser,points] of [[novice(),1],[make(1,0),1],[make(1,1),2],[make(2,1),2],[make(2,2),3],[full,3]])assert.equal(bountyFor(novice(),loser),points);
 for(const [loser,points] of [[novice(),0],[make(2,2),0],[make(3,2),1],[make(3,3),1],[full,1]])assert.equal(bountyFor(full,loser),points);
 const prey=novice();assert.equal(claimBounty(full,prey),false);assert.equal(prey.pvp,undefined);assert.equal(bountyOn(prey),true);
 const hero=novice(),before=creditsOf(hero);
 assert.ok(claimBounty(hero,full));assert.equal(hero.pvp.bounties,3);assert.equal(creditsOf(hero)-before,3*BOUNTY_CREDITS);
 assert.equal(bountyFor(novice(),full),0,'only once until the next delivery');
});
test('a bounty needs a delivery since the last one, so traded defeats pay nothing',()=>{
 const {a,b,pilots,combat,command}=fixture(),p=pilots[a],q=pilots[b];
 const defeat=()=>{Object.assign(q,{hp:20});q.fit.shield=0;p.fit.weaponWait=0;assert.ok(combat.fire(a,command(),1000));assert.equal(q.hp,0);};
 defeat();assert.equal(creditsOf(p),0);assert.equal(bountyOn(q),false);
 q.progress={kills:1,delivered:1,lastLife:{A:1},cores:[]};assert.equal(bountyOn(q),true);
 defeat();assert.equal(creditsOf(p),BOUNTY_CREDITS);
 defeat();assert.equal(creditsOf(p),BOUNTY_CREDITS);assert.equal(p.pvp.kills,3);
 q.progress.looted=1;defeat();assert.equal(p.pvp.bounties,2);
 assert.equal(creditsOf(q),100,'the loser keeps every credit');
});
