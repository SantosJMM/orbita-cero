import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dangerDefeat,dangerLevel,enemyDamage,pendingCredits,readDanger,stepDanger} from '../dist/cells/missions/danger.mjs';
import {creditsOf,emptyProgress,readProgress} from '../dist/cells/ships/economy.mjs';
import {enemyProfiles} from '../dist/cells/pve/domain/profiles.mjs';
import {createCombat} from '../dist/cells/pve/domain/combat.mjs';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {isWorld} from '../dist/cells/multi/checkpoint.mjs';

const pilot=()=>({x:600,y:1500,hp:100,progress:emptyProgress()});
test('danger starts with a defeat, rises with time and defeats, and pays only at the station',()=>{
 const p=pilot();
 stepDanger(p,60);assert.equal(dangerLevel(p),0);
 dangerDefeat(p);stepDanger(p,29);assert.equal(dangerLevel(p),0);
 stepDanger(p,1);assert.equal(dangerLevel(p),1);
 // Three quick defeats raise one level without waiting: 30+30+30 credits.
 for(let i=0;i<3;i++)dangerDefeat(p);
 assert.equal(dangerLevel(p),2);assert.equal(pendingCredits(p),90);
 stepDanger(p,30);assert.equal(dangerLevel(p),3);
 dangerDefeat(p);dangerDefeat(p);assert.equal(p.progress.danger.ms,90000);
 assert.equal(pendingCredits(p),270);assert.equal(creditsOf(p),0);
 assert.equal(enemyDamage(enemyProfiles.guard,p),25);
 assert.deepEqual(readProgress(p.progress),p.progress);
 stepDanger(p,.05,true);
 assert.equal(creditsOf(p),270);assert.equal(dangerLevel(p),0);assert.equal(p.progress.danger,undefined);
 const lost=pilot();lost.progress.danger={ms:90000,units:9};lost.hp=0;stepDanger(lost,.05);
 assert.equal(creditsOf(lost),0);assert.equal(lost.progress.danger,undefined);
 for(const raw of [{danger:null},{danger:{ms:90001,units:0}},{danger:{ms:1,units:-1}},{banked:1.5}])assert.equal(readDanger(raw),null);
});
test('from level 2 one interceptor hunts the pilot and returns eight seconds after it is gone',()=>{
 const fight=ms=>{
  const army={},pilots={p:{...pilot(),life:1,fit:null}};pilots.p.progress.danger={ms,units:0};
  const rules=createCombat({army,waves:{A:Infinity},gates:{A:0},readReplica:()=>undefined,onBeam(){}});
  army.A={x:1010,y:520,home:{x:1010,y:520},a:0,hp:0,life:1,back:Infinity,downAt:Infinity,cool:0,hurt:0};
  return {army,run:(from,to)=>{for(let t=from;t<=to;t+=50){pilots.p.hp=100;rules.step(pilots,.05,t,['A']);}}};
 };
 const calm=fight(59000);calm.run(1000,3000);assert.equal(calm.army.A4,undefined);
 const hot=fight(60000);hot.run(1000,1000);
 assert.equal(hot.army.A4.report.id,'p');assert.equal(hot.army.A3,undefined);
 hot.run(1050,1100);assert.equal(hot.army.A4.life,1);
 Object.assign(hot.army.A4,{x:hot.army.A4.home.x,y:hot.army.A4.home.y,report:null});
 hot.run(1150,1150);assert.equal(hot.army.A4.hp,0);
 hot.run(1200,9100);assert.equal(hot.army.A4.life,1);
 hot.run(9150,9200);assert.equal(hot.army.A4.life,2);
});
test('a takeover keeps the danger and the hunter',()=>{
 let t=10000;const id=crypto.randomUUID(),crew=[{id,name:'P',weapon:'laser',online:true}];
 const start=restore=>{const s=multiSimulation({instance:id,clock:()=>t,restore});s.members(crew);return s;};
 let world=JSON.parse(JSON.stringify(start().save()));
 Object.assign(world.pilots[id],{x:600,y:1500,progress:{...emptyProgress(),danger:{ms:70000,units:2}}});
 const sim=start(world);for(let i=0;i<40;i++){t+=50;sim.step();}
 world=JSON.parse(JSON.stringify(sim.save()));
 assert.ok(isWorld(world));assert.ok(world.pve.army.A4.hp);
 const next=start(world).view().sectors[1];
 assert.equal(dangerLevel(next.pilots[id]),2);assert.equal(pendingCredits(next.pilots[id]),60);
 assert.equal(next.enemies['enemy-A4'].kind,'interceptor');
});
