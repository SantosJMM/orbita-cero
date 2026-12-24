import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cellCombat,WAVE_DELAY} from '../dist/cells/cells-pve.mjs';
import {distance,docked} from '../dist/sim.js';
import {leadPoint} from '../dist/cells/pve/domain/arena.mjs';
import {LAB_SECTOR} from '../dist/lab-geometry.js';
const id=crypto.randomUUID();
function scenario(){
 const nest=cellCombat({side:'A',instance:crypto.randomUUID()});
 const local={pilots:{[id]:{x:1365,y:582,hp:100,life:1,slot:'a'}}};
 let t=1000;
 const units=()=>nest.view(t,['A']).enemies;
 function step(){nest.step(local.pilots,.05,t+=50,['A']);}
 function until(f,limit=240){for(let n=0;n<limit&&!f();n++)step();assert.ok(f());}
 return {nest,local,hero:local.pilots[id],units,step,until,clock:()=>t};
}
test('only one guard spawns initially; a scout joins later with different stats and safe separation',()=>{
 const {hero,units,step,until,clock}=scenario();
 step();
 assert.deepEqual(Object.keys(units()),['enemy-A']);
 const age=clock();until(()=>clock()-age>=WAVE_DELAY-50);
 assert.equal(units()['enemy-A2'],undefined);
 until(()=>!!units()['enemy-A2']);
 const a=units()['enemy-A'],b=units()['enemy-A2'];
 assert.equal(a.maxHP,160);assert.equal(b.maxHP,80);
 assert.ok(b.detect>a.detect&&b.range<a.range);
 for(const d of [a,b]){
  assert.ok(d.x<1600&&!docked(d,LAB_SECTOR));
 }
 assert.ok(distance(hero,b)>=175&&distance(a,b)>100);
});
test('a pilot can dodge the telegraph, while staying in the marked area takes damage',()=>{
 const {hero,units,until,nest,clock}=scenario();
 until(()=>Boolean(units()['enemy-A']?.aim));
 const mark=units()['enemy-A'].aim;
 hero.y+=83;
 until(()=>clock()>mark.at);
 assert.equal(hero.hp,100);
 assert.ok(nest.view(clock(),['A']).shots.some(s=>s.kind==='guard'));
 until(()=>Boolean(units()['enemy-A']?.aim));
 const second=units()['enemy-A'].aim;
 until(()=>clock()>second.at);
 assert.equal(hero.hp,90);
});
test('guards mark the course ahead: a straight flight is hit, a turn or a stop is not',()=>{
 const fly=change=>{
  const {hero,units,until,nest,clock}=scenario();
  let from=clock();
  Object.assign(hero,{x:1010,y:760,x2:1010,y2:1100});
  const advance=()=>{
   const passed=(clock()-from)/1000;from=clock();
   if(hero.x2===null)return;
   const d=distance(hero,{x:hero.x2,y:hero.y2}),step=Math.min(1,290*passed/(d||1));
   hero.x+=(hero.x2-hero.x)*step;hero.y+=(hero.y2-hero.y)*step;
  };
  // Hold the course flag still until the guard starts to charge.
  until(()=>{from=clock();return Boolean(units()['enemy-A']?.aim);});
  const mark=units()['enemy-A'].aim;
  assert.ok(mark.y-hero.y>140&&Math.abs(mark.x-hero.x)<1,'mark is ahead of the ship');
  change(hero);
  until(()=>{advance();return clock()>mark.at+50;});
  return hero.hp;
 };
 assert.equal(fly(()=>{}),90);
 assert.equal(fly(p=>Object.assign(p,{x2:1400,y2:760})),100);
 assert.equal(fly(p=>Object.assign(p,{x2:null,y2:null})),100);
});
test('the predicted point follows route legs and stops before an asteroid',()=>{
 assert.deepEqual(leadPoint({x:100,y:900,x2:null,y2:null},.5),{x:100,y:900});
 const turn=leadPoint({x:100,y:900,x2:200,y2:900,route:[{x:200,y:900},{x:200,y:1100}]},.5);
 assert.ok(Math.abs(turn.x-200)<1e-6&&Math.abs(turn.y-945)<1e-6);
 const rock=leadPoint({x:260,y:240,x2:700,y2:240},.5);
 assert.ok(rock.x>260&&rock.x<303);
});
test('empty cells avoid spawning; guards patrol when the pilot is out of contact',()=>{
 const {hero,units,step}=scenario();
 hero.x=2200;
 for(let n=0;n<220;n++)step();
 assert.deepEqual(units(),{});
 hero.x=555;hero.y=1270;step();
 assert.deepEqual(Object.keys(units()),['enemy-A']);
 const first=units()['enemy-A'];
 assert.equal(first.tracking,null);
 for(let n=0;n<16;n++)step();
 assert.ok(distance(first,units()['enemy-A'])>15);
});

const enemy=(x,y,hp=160)=>({x,y,a:0,hp,life:1,cool:0,back:0,hurt:0,home:{x,y}});
const dead=(x,y)=>({...enemy(x,y,0),downAt:1000,back:4300});
const testPilot=()=>({[id]:{x:590,y:1310,hp:100,life:1,slot:'a'}});
test('enemy respawn counts living drones across both cells and speeds up if the surviving wave is cleared',()=>{
 const busy=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{army:{
  A:dead(1010,520), A2:enemy(1080,820,80), B:enemy(1970,495), B2:enemy(2050,720,80),
 },waves:{A:9000,B:9000}}});
 const pilots=testPilot();
 busy.step(pilots,0,4300,['A','B']);
 assert.equal(busy.view(4300,['A','B']).enemies['enemy-A'].back,9200);
 assert.equal(busy.view(4300,['A','B']).enemies['enemy-A'].hp,0);
 const emptied=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{...busy.save(),
  army:{A:busy.save().army.A}}});
 emptied.step(pilots,0,4350,['A','B']);
 assert.equal(emptied.view(4350,['A','B']).enemies['enemy-A'].life,2);
 const noPilot=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{army:{A:dead(1010,520)}}});
 noPilot.step({},0,12000,['A']);
 assert.equal(noPilot.view(12000,['A']).enemies['enemy-A'].life,1);
});
test('a remote cell contributes to the delay and the age of a defeat survives a replica takeover',()=>{
 const source=cellCombat({side:'B',instance:crypto.randomUUID(),restore:{army:{B:{...enemy(1970,495),cool:3500},B2:{...enemy(2050,720,80),cool:3500}}}});
 const first=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{army:{A:dead(1010,520)}}});
 const t=3000;
 first.receive(source.packet(t,['B']),t,['B'],()=>true);
 first.step(testPilot(),0,t,['A']);
 assert.equal(first.view(t,['A']).enemies['enemy-A'].back,6300);
 const replacement=cellCombat({side:'B',instance:crypto.randomUUID(),restore:source.save()});
 replacement.receive(first.packet(t,['A']),t+50,['A'],()=>true);
 replacement.takeAll(t+50,false);
 assert.equal(replacement.save().army.A.downAt,1050);
 replacement.step(testPilot(),0,6050,['A','B']);
 assert.equal(replacement.view(6050,['A','B']).enemies['enemy-A'].life,1);
 replacement.step(testPilot(),0,6350,['A','B']);
 assert.equal(replacement.view(6350,['A','B']).enemies['enemy-A'].life,2);
});
test('two overdue defeats in one cell do not respawn in the same tick',()=>{
 const c=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{army:{A:dead(1010,520),A2:dead(1080,820)},waves:{A:8500}}});
 c.step(testPilot(),0,30000,['A']);
 assert.equal(c.view(30000,['A']).enemies['enemy-A'].life,2);
 assert.equal(c.view(30000,['A']).enemies['enemy-A2'].life,1);
 c.step(testPilot(),0,31000,['A']);
 assert.equal(c.view(31000,['A']).enemies['enemy-A2'].life,1);
 c.step(testPilot(),0,31100,['A']);
 assert.equal(c.view(31100,['A']).enemies['enemy-A2'].life,2);
});

test('an explorer scans without firing on a nearby pilot, retaliates when fired on, then breaks off its shot at critical hull',()=>{
 const origin=enemy(1080,820,80), c=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{
  army:{A2:{...origin}},waves:{A:9000},
 }});
 const p={x:1090,y:995,hp:100,life:1,slot:'a'},local={pilots:{[id]:p}};
 const scout=t=>c.view(t,['A']).enemies['enemy-A2'];
 c.step(local.pilots,0,1000,['A']);
 assert.equal(scout(1000).mode,'scan');assert.equal(scout(1000).tracking,null);
 assert.ok(c.fire(local,id,{kind:'fire',target:'enemy-A2',life:1},1050,['A']));
 c.step(local.pilots,0,1100,['A']);
 assert.equal(scout(1100).tracking,id);assert.ok(scout(1100).aim);
 assert.ok(c.fire(local,id,{kind:'fire',target:'enemy-A2',life:1},1600,['A']));
 assert.ok(c.fire(local,id,{kind:'fire',target:'enemy-A2',life:1},2150,['A']));
 const hp=p.hp;
 c.step(local.pilots,.05,2200,['A']);
 const fleeing=scout(2200);
 assert.equal(fleeing.hp,20);assert.equal(fleeing.mode,'retreat');
 assert.equal(fleeing.aim,null);
 c.step(local.pilots,.15,2800,['A']);
 assert.ok(distance(scout(2800),p)>distance(origin,p));
 assert.equal(p.hp,hp);
 const follower=cellCombat({side:'B',instance:crypto.randomUUID()});
 follower.receive(c.packet(2800,['A']),2800,['A'],v=>v===id);
 follower.takeAll(2800,false);
 assert.equal(follower.save().army.A2.mode,'retreat');
 assert.deepEqual(follower.save().army.A2.escape,scout(2800).escape);
 assert.equal(follower.save().army.A2.alert,id);
 follower.step(local.pilots,.05,3000,['A','B']);
 assert.equal(follower.save().army.A2.aim,null);
 assert.equal(p.hp,hp);
});

test('a guard does not pursue a passing pilot outside its territory and drops a target that leaves',()=>{
 const c=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{army:{A:enemy(1010,520)}}});
 const p={x:1435,y:520,hp:100,life:1,slot:'a'},local={pilots:{[id]:p}};
 const guard=t=>c.view(t,['A']).enemies['enemy-A'];
 c.step(local.pilots,.05,1000,['A']);
 assert.equal(guard(1000).tracking,null);
 p.x=1290;
 c.step(local.pilots,.05,1050,['A']);
 assert.equal(guard(1050).tracking,id);
 assert.ok(guard(1050).aim);
 p.x=1510;
 c.step(local.pilots,.05,1150,['A']);
 assert.equal(guard(1150).tracking,null);
 assert.equal(guard(1150).aim,null);
 assert.equal(p.hp,100);
});

function dispatchScenario(){
 const nest=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{
  army:{A2:enemy(1080,820,80)},waves:{A:8500},
 }});
 const hero={x:1090,y:995,hp:100,life:1,slot:'a'};
 const local={pilots:{[id]:hero}};
 const step=(t,dt=0)=>nest.step(local.pilots,dt,t,['A']);
 const get=(t,k='A2')=>nest.view(t,['A']).enemies['enemy-'+k];
 return {nest,hero,local,step,get};
}

test('a completed scout scan launches one interceptor from a separate entry point',()=>{
 const {hero,step,get}=dispatchScenario();
 step(1000);assert.equal(get(1000).mode,'scan');
 step(2449);assert.equal(get(2449,'A3'),undefined);
 step(2450);
 const reinforcement=get(2450,'A3');
 assert.equal(reinforcement.kind,'interceptor');
 assert.equal(reinforcement.mode,'investigate');
 assert.ok(distance(reinforcement,hero)>=185);
 assert.deepEqual(reinforcement.report,{x:hero.x,y:hero.y,id,life:1});
 const lastReport=reinforcement.report;
 Object.assign(hero,{x:1470,y:1400});
 step(2500,.05);
 assert.deepEqual(get(2500,'A3').report,lastReport);
 step(11600);
 assert.equal(get(11600,'A3').life,1);
 step(12000,.05);
 assert.equal(get(12000,'A3').mode,'withdraw');
 step(22400);
 assert.equal(get(22400,'A3').hp,0);
});

test('breaking visual contact or hitting the scanner prevents its pending dispatch',()=>{
 const leave=dispatchScenario(), hit=dispatchScenario();
 leave.step(1000);leave.hero.x=2200;leave.step(2450);
 assert.equal(leave.get(2450,'A3'),undefined);
 hit.step(1000);
 assert.ok(hit.nest.fire(hit.local,id,{kind:'fire',target:'enemy-A2',life:1},2000,['A']));
 hit.step(2450);
 assert.equal(hit.get(2450,'A3'),undefined);
 assert.equal(hit.get(2450).scan,null);
});

test('authority takeover preserves the pending scan and then the single dispatched ship',()=>{
 const {nest,step,local}=dispatchScenario();
 step(1000);
 const b=cellCombat({side:'B',instance:crypto.randomUUID()});
 b.receive(nest.packet(1400,['A']),1400,['A'],v=>v===id);
 b.takeAll(1400,false);
 assert.equal(b.save().army.A2.scan.at,2450);
 b.step(local.pilots,0,2450,['A','B']);
 assert.equal(b.save().army.A3.life,1);
 const c=cellCombat({side:'B',instance:crypto.randomUUID()});
 c.receive(b.packet(2550,['A','B']),2550,['A','B'],v=>v===id);
 c.takeAll(2550,true);
 c.step(local.pilots,0,2650,['A','B']);
 assert.equal(c.save().army.A3.life,1);
 assert.deepEqual(c.save().army.A3.report,b.save().army.A3.report);
});
