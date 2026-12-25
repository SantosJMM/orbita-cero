import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newFit,stepFit} from '../dist/cells/ships/loadout.mjs';
import {salvage,settleSalvage,creditsOf,readProgress} from '../dist/cells/ships/economy.mjs';
import {cellCombat} from '../dist/cells/cells-pve.mjs';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {escortTarget} from '../dist/cells/missions/escort.mjs';
import {projectEscortReadout} from '../dist/ui/escort-readout.mjs';
import {sectorOf} from '../dist/sectors.js';
import {dropCargo} from '../dist/cells/pvp/domain/loot.mjs';
import {LAB_SECTOR} from '../dist/lab-geometry.js';

const P01=crypto.randomUUID(),P03=crypto.randomUUID();
const fit={profile:'vigia',weapon:'laser'},dock=sectorOf(LAB_SECTOR).dock;
const ship=(x,y,slot='a')=>({x,y,a:0,hp:100,life:1,slot,fit:newFit(fit)});
const hostile=(x,y,hp=160)=>({x,y,a:0,hp,life:1,cool:1000,back:0,hurt:0,home:{x,y}});
const fire=(slot,life=1)=>({kind:'fire',target:'enemy-'+slot,life});
function carry(p,slot='A',life=1){
 assert.ok(salvage(p,slot,{x:p.x,y:p.y,life}));
 assert.equal(settleSalvage(p),0);
 assert.ok(p.progress.cores[0].carried);
}
function deliver(p){
 Object.assign(p,{x:dock.x,y:dock.y});
 assert.ok(settleSalvage(p));assert.equal(settleSalvage(p),0);
}
function scene(){
 const carrier=ship(1090,995),escort=ship(1250,1000,'b'),pilots={[P01]:carrier,[P03]:escort};
 carry(carrier);
 const nest=cellCombat({side:'A',instance:crypto.randomUUID(),restore:{army:{A2:hostile(1080,820,80)},waves:{A:9000}}});
 nest.step(pilots,0,1000,['A']);
 const scout=nest.view(1000,['A']).enemies['enemy-A2'];
 assert.equal(scout.scan.id,P01,'scout actually scans the carrier, not the escort');
 return {carrier,escort,pilots,local:{pilots},nest};
}

test('same nearby co-pilot earns zero when idle and 25 only for a real interrupted extraction threat',()=>{
 const idle=scene();
 assert.equal(creditsOf(idle.escort),0);
 deliver(idle.carrier);
 assert.equal(creditsOf(idle.carrier),50);
 assert.equal(creditsOf(idle.escort),0);
 const live=scene();
 const {carrier,escort,pilots,local,nest}=live;
 assert.equal(escortTarget({pilots,id:P03,enemies:nest.view(1010,['A']).enemies,now:1010}),'enemy-A2');
 const before=projectEscortReadout({state:{pilots,enemies:nest.view(1010,['A']).enemies},own:escort,id:P03,now:1010});
 assert.equal(before.canLock,true);assert.match(before.line,/Amenaza activa/);
 escort.fit.weaponWait=10;
 assert.equal(escortTarget({pilots,id:P03,enemies:nest.view(1010,['A']).enemies,now:1010}),null);
 escort.fit.weaponWait=0;
 const blockedPosition={...escort,x:1420,y:725};
 const guardBehindRock={...hostile(1250,725),cell:'A',detect:395,aim:{id:P01,life:1,at:2200,x:carrier.x,y:carrier.y}};
 assert.equal(escortTarget({pilots:{[P01]:carrier,[P03]:blockedPosition},id:P03,enemies:{'enemy-A':guardBehindRock},now:1010}),null);
 assert.ok(nest.fire(local,P03,fire('A2'),1050,['A']));
 assert.equal(nest.view(1050,['A']).enemies['enemy-A2'].scan,null);
 assert.equal(escort.progress.escort.count,1);
 assert.equal(creditsOf(escort),25);
 assert.equal(creditsOf(carrier),0);
 assert.equal(carrier.progress.cores[0].escorted,true);
 assert.match(projectEscortReadout({state:{pilots,enemies:{}},own:carrier,id:P01,now:1050}).line,/75 cr/);
 assert.match(projectEscortReadout({state:{pilots,enemies:{}},own:escort,id:P03,now:1050}).count,/Escoltas 1/);
 // Another valid hit interrupts another live threat, but cannot credit this cargo twice.
 const guard=hostile(1100,820);
 guard.aim={id:P01,life:carrier.life,at:2500,x:carrier.x,y:carrier.y};
 nest.save().army.A=guard;
 stepFit(escort,.55);
 assert.ok(nest.fire(local,P03,fire('A'),1700,['A']));
 assert.equal(guard.aim,null);
 assert.equal(escort.progress.escort.count,1);assert.equal(creditsOf(escort),25);
 deliver(carrier);
 assert.equal(creditsOf(carrier),75);
 assert.equal(carrier.progress.escortedDeliveries,1);
 // The first transportist can become the second escort.
 Object.assign(carrier,{x:1250,y:1000});
 Object.assign(escort,{x:1090,y:995});
 carry(escort,'B',1);
 guard.aim={id:P03,life:escort.life,at:3000,x:escort.x,y:escort.y};
 assert.ok(nest.fire(local,P01,fire('A'),2500,['A']));
 assert.equal(creditsOf(carrier),100);
 deliver(escort);
 assert.equal(creditsOf(escort),100);
 assert.equal(carrier.progress.escort.count,1);
 assert.equal(escort.progress.escortedDeliveries,1);
});

test('firing on a stale, obstructed or absent target cannot generate escort credit',()=>{
 for(const variant of ['expired','wrong-life','not-carried','absent','cross-cell','already-dodged','blocked']){
  const s=scene(),{carrier,escort,local,nest}=s;
  const guard=hostile(1100,820);
  guard.aim={id:P01,life:carrier.life,at:2300,x:carrier.x,y:carrier.y};
  if(variant==='expired')guard.aim.at=1050;
  if(variant==='wrong-life')guard.aim.life=7;
  if(variant==='not-carried')carrier.progress.cores[0].carried=false;
  if(variant==='cross-cell')carrier.x=1620;
  if(variant==='already-dodged'){carrier.y+=100;guard.aim.at=1150;}
  if(variant==='blocked'){
   Object.assign(guard,{x:1250,y:725});
   Object.assign(escort,{x:1375,y:725});
   Object.assign(carrier,{x:1200,y:700});
   Object.assign(guard.aim,{x:1200,y:700});
  }
  nest.save().army.A=guard;
  assert.ok(nest.fire(local,P03,fire('A'),1050,['A'],variant==='absent'?P01:null),variant);
  assert.equal(creditsOf(escort),0,variant);
  assert.equal(carrier.progress.cores[0].escorted,undefined,variant);
 }
});

test('a lossy extraction does not pay a carrier, and valid receipts are copied and bounded',()=>{
 const {carrier,escort,local,nest}=scene();
 assert.ok(nest.fire(local,P03,fire('A2'),1050,['A']));
 const proof=readProgress(escort.progress);
 assert.deepEqual(proof,escort.progress);
 assert.notEqual(proof.escort.lastCore,escort.progress.escort.lastCore);
 assert.equal(readProgress({...proof,escort:{count:3,lastCore:{A:1}}}),null);
 assert.equal(readProgress({...proof,escort:{count:1,lastCore:{invalid:1}}}),null);
 assert.equal(readProgress({...proof,escortedDeliveries:1}),null);
 assert.equal(readProgress({...carrier.progress,cores:[{...carrier.progress.cores[0],carried:false}]}),null);
 assert.equal(readProgress({...carrier.progress,cores:[{...carrier.progress.cores[0],slot:'B'}]}),null);
 carrier.hp=0;assert.ok(dropCargo([],carrier,1000));
 assert.equal(creditsOf(carrier),0);
 assert.equal(creditsOf(escort),25);
 assert.deepEqual(carrier.progress.cores,[]);
});

test('an escort reward is paid once and survives delivery, crossing and takeover',()=>{
 let t=10000;
 const clock=()=>t,crew=[P01,P03].map(id=>({id,name:'Piloto',weapon:'laser',online:true})),seq={[P01]:0,[P03]:0};
 const start=(leader,restore)=>{const s=multiSimulation({instance:leader,clock,restore});s.members(crew);return s;};
 let sim=start(P01);
 const world=JSON.parse(JSON.stringify(sim.save()));
 const carrier=world.pilots[P01]=ship(1090,995);world.pilots[P03]=ship(1250,1000,'b');
 for(const p of [carrier,world.pilots[P03]])Object.assign(p,{x2:null,y2:null,seen:t});
 carry(carrier);
 world.pve.army={A:{...hostile(1100,820),tracking:P01,mode:'aim',aim:{id:P01,life:1,x:carrier.x,y:carrier.y,at:t+5000}}};
 world.pve.waves={A:t+60000};
 sim=start(P01,world);
 const pilot=id=>sim.view().sectors[1].pilots[id],send=(id,command)=>sim.input(id,{seq:++seq[id],command});
 const until=done=>{for(let i=0;i<300&&!done();i++){t+=50;sim.step();}assert.ok(done());};
 assert.ok(send(P03,fire('A')));
 assert.equal(creditsOf(pilot(P03)),25);assert.equal(pilot(P01).progress.cores[0].escorted,true);
 // The same command again, before and after the weapon recharges, adds nothing.
 assert.equal(send(P03,fire('A')),false);
 until(()=>pilot(P03).fit.weaponWait===0);assert.ok(send(P03,fire('A')));
 assert.equal(creditsOf(pilot(P03)),25);
 send(P01,{kind:'dock'});until(()=>pilot(P01).progress.delivered===1);
 assert.equal(creditsOf(pilot(P01)),75);
 send(P03,{kind:'waypoint',x:1840,y:1000});until(()=>sim.cellOf(P03)==='B');
 sim=start(P03,JSON.parse(JSON.stringify(sim.save())));t+=50;sim.step();
 assert.equal(creditsOf(pilot(P01)),75);assert.equal(creditsOf(pilot(P03)),25);
});
