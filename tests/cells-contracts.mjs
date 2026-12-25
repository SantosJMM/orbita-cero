import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CONTRACTS,contractCredits,contractEvent,contractFall,contractOf,defeatEvent,readContracts,skipContract} from '../dist/cells/missions/contracts.mjs';
import {creditsOf,emptyProgress,readProgress} from '../dist/cells/ships/economy.mjs';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {isWorld} from '../dist/cells/multi/checkpoint.mjs';

test('contracts pay once, rotate, and a fall only resets the delivery streak',()=>{
 const p=emptyProgress();
 assert.equal(contractOf(undefined).kind,'streak');
 assert.equal(contractEvent(p,'interceptor'),false);
 contractEvent(p,'delivery');contractEvent(p,'delivery');
 assert.equal(contractOf(p).count,2);
 contractFall(p);assert.equal(contractOf(p).count,0);
 for(let i=0;i<2;i++)assert.equal(contractEvent(p,'delivery'),false);
 assert.equal(contractEvent(p,'delivery'),true);
 assert.equal(contractOf(p).kind,'scout');assert.equal(contractCredits(p),60);
 contractFall(p);assert.equal(contractOf(p).kind,'scout');
 assert.equal(contractEvent(p,defeatEvent('scout',{reported:true})),false);
 assert.equal(contractEvent(p,defeatEvent('scout',{})),true);
 assert.equal(contractEvent(p,defeatEvent('guard',{})),false);
 assert.equal(contractEvent(p,defeatEvent('interceptor',{})),true);
 assert.equal(contractOf(p).kind,CONTRACTS[0].kind);
 assert.equal(creditsOf({progress:p}),140);
 assert.deepEqual(readProgress(p),p);
});
test('skipping never pays and drops partial progress; malformed records are refused',()=>{
 const p=emptyProgress();
 contractEvent(p,'delivery');
 for(let i=0;i<CONTRACTS.length;i++)skipContract(p);
 assert.deepEqual(contractOf(p).count,0);assert.equal(contractCredits(p),0);
 for(const raw of [{contract:null},{contract:{kind:'gift',count:0}},{contract:{kind:'streak',count:3}},{contract:{kind:'scout',count:-1}},
  {contracts:{gift:1}},{contracts:[]},{contracts:{scout:1.5}}])assert.equal(readContracts(raw),null,JSON.stringify(raw));
 assert.deepEqual(readContracts({}),{});
});
test('the simulator reports defeats and deliveries, and takeover keeps the contract',()=>{
 let t=10000;
 const id=crypto.randomUUID(),clock=()=>t,crew=[{id,name:'P',weapon:'laser',online:true}];
 const start=restore=>{const s=multiSimulation({instance:id,clock,restore});s.members(crew);return s;};
 let sim=start(),seq=0;
 const send=command=>sim.input(id,{seq:++seq,command}),me=()=>sim.view().sectors[1].pilots[id];
 const scout={x:2300,y:1200,a:0,hp:10,life:1,cool:t,back:0,hurt:0,home:{x:2300,y:1200}};
 const duel=(slot,extra={})=>{
  const world=JSON.parse(JSON.stringify(sim.save()));
  world.pve={army:{[slot]:{...scout,...extra}},waves:{A:t+60000,B:t+60000}};
  Object.assign(world.pilots[id],{x:2150,y:1200});world.pilots[id].fit.weaponWait=0;
  assert.ok(isWorld(world));sim=start(world);
  assert.ok(send({kind:'fire',target:'enemy-'+slot,life:extra.life??1}));
 };
 assert.ok(send({kind:'skip-contract'}));assert.equal(contractOf(me().progress).kind,'scout');
 duel('B2',{reported:true});assert.equal(creditsOf(me()),0);
 duel('B2',{life:2});assert.equal(creditsOf(me()),40);
 assert.equal(contractOf(me().progress).kind,'interceptor');
 duel('B3',{searchUntil:t+9000});assert.equal(creditsOf(me()),80);
 // Three deliveries through the station complete the streak.
 for(let i=0;i<3;i++){
  const world=JSON.parse(JSON.stringify(sim.save())),p=world.pilots[id];
  Object.assign(p,{x:1600,y:900});p.progress.kills=9;p.progress.lastLife={A:9};p.progress.cores=[{slot:'A',life:9,x:1600,y:900,carried:true}];
  sim=start(world);t+=50;sim.step();
 }
 assert.equal(creditsOf(me()),80+150+60);assert.ok(isWorld(JSON.parse(JSON.stringify(sim.save()))));
});
