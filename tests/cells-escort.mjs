import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newFit,stepFit} from '../dist/cells/ships/loadout.mjs';
import {salvage,settleSalvage,creditsOf,readProgress} from '../dist/cells/ships/economy.mjs';
import {cellCombat} from '../dist/cells/cells-pve.mjs';
import {createCellNode,P01,P03} from '../dist/cells/cells-node.mjs';
import {escortTarget} from '../dist/cells/missions/escort.mjs';
import {projectEscortReadout} from '../dist/ui/escort-readout.mjs';
import {sectorOf} from '../dist/sectors.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';

const fit={profile:'vigia',weapon:'laser'},dock=sectorOf(LAB_SECTOR).dock;
const ship=(x,y,slot='a')=>({x,y,a:0,hp:100,life:1,slot,fit:newFit(fit)});
const hostile=(x,y,hp=160)=>({x,y,a:0,hp,life:1,cool:1000,back:0,hurt:0,home:{x,y}});
const fire=(slot,life=1)=>({kind:'fire',target:'enemy-'+slot,life});
function carry(p,slot='A',life=1){
 assert.ok(salvage(p,slot,{x:p.x,y:p.y,life}));
 assert.equal(settleSalvage(p),false);
 assert.ok(p.progress.core.carried);
}
function deliver(p){
 Object.assign(p,{x:dock.x,y:dock.y});
 assert.ok(settleSalvage(p));assert.equal(settleSalvage(p),false);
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
 assert.equal(carrier.progress.core.escorted,true);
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
  if(variant==='not-carried')carrier.progress.core.carried=false;
  if(variant==='cross-cell')carrier.x=1620;
  if(variant==='already-dodged')carrier.y+=100;
  if(variant==='blocked'){
   Object.assign(guard,{x:1250,y:725});
   Object.assign(escort,{x:1375,y:725});
   Object.assign(carrier,{x:1200,y:700});
   Object.assign(guard.aim,{x:1200,y:700});
  }
  nest.save().army.A=guard;
  assert.ok(nest.fire(local,P03,fire('A'),1050,['A'],variant==='absent'?P01:null),variant);
  assert.equal(creditsOf(escort),0,variant);
  assert.equal(carrier.progress.core.escorted,undefined,variant);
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
 assert.equal(readProgress({...carrier.progress,core:{...carrier.progress.core,carried:false}}),null);
 assert.equal(readProgress({...carrier.progress,core:{...carrier.progress.core,slot:'B'}}),null);
 carrier.hp=0;assert.ok(settleSalvage(carrier));
 assert.equal(creditsOf(carrier),0);
 assert.equal(creditsOf(escort),25);
 assert.equal(carrier.progress.core,null);
});

test('remote escort action reaches the one cell owner, survives transfer, reload and survivor takeover',()=>{
 let t=10000,queue=[],A,B;
 const session=crypto.randomUUID(),instances={A:crypto.randomUUID(),B:crypto.randomUUID()};
 const spawn=(side,restore)=>createCellNode({side,session,instance:instances[side],clock:()=>t,
  playable:true,combat:true,managed:true,loadout:fit,restore});
 const connect=()=>{
  A.attach(p=>{queue.push([B,structuredClone(p)]);return true;});
  B.attach(p=>{queue.push([A,structuredClone(p)]);return true;});
 };
 const lease=()=>{for(const n of [A,B])n.authority({epoch:0,until:t+6500,peerPresent:true});};
 const frames=(n,renew=true)=>{
  for(let i=0;i<n;i++){
   t+=50;if(renew)lease();
   A.step();B.step();const due=queue;queue=[];
   for(const [to,p] of due)to.receive(p);
  }
 };
 const until=(done,limit=240)=>{
  for(let i=0;i<limit&&!done();i++)frames(1);
  assert.ok(done());
 };
 const pilot=(n,id)=>n.world().sectors[1].pilots[id];
 A=spawn('A');B=spawn('B');lease();connect();frames(15);
 assert.ok(A.begin());frames(10);
 assert.ok(B.input({kind:'waypoint',x:1250,y:1000}));
 until(()=>A.inspect().guest.owns&&!B.inspect().guest.owns);
 // Seed a deterministic scenario into a real saved flight, not into the
 // render replica. B remains the remote controller of the second seat.
 const sa=structuredClone(A.save()),sb=structuredClone(B.save());
 const carrier=Object.assign(sa.pilots[P01],ship(1090,995),{x2:null,y2:null,route:null,routeGoal:null,steerUntil:0});
 const escort=Object.assign(sa.pilots[P03],ship(1250,1000,'b'),{x2:null,y2:null,route:null,routeGoal:null,steerUntil:0});
 carry(carrier);
 const guard=hostile(1100,820);
 guard.tracking=P01;guard.mode='aim';guard.aim={id:P01,life:carrier.life,x:carrier.x,y:carrier.y,at:t+5000};
 sa.pve.army={A:guard};sa.pve.waves={A:t+60000};
 A=spawn('A',sa);B=spawn('B',sb);queue=[];lease();connect();frames(15);
 assert.equal(A.inspect().guest.owns,true);
 assert.equal(creditsOf(pilot(B,P03)),0);
 assert.ok(B.input(fire('A')));
 frames(6);
 assert.equal(creditsOf(pilot(B,P03)),25);
 assert.equal(pilot(A,P01).progress.core.escorted,true);
 // Repeat the command: no extra payout; the state belongs to both seats.
 assert.ok(B.input(fire('A')));frames(15);
 assert.equal(creditsOf(pilot(A,P03)),25);
 assert.ok(A.input({kind:'dock'}));
 until(()=>pilot(A,P01).progress?.delivered===1);
 assert.equal(creditsOf(pilot(A,P01)),75);
 assert.equal(creditsOf(pilot(B,P03)),25);
 // Take the paid escort across the seam and verify its receipt at the new node.
 assert.ok(B.input({kind:'waypoint',x:1840,y:1000}));
 until(()=>B.inspect().guest.owns&&!A.inspect().guest.owns);
 frames(10);
 assert.equal(creditsOf(pilot(B,P03)),25);
 assert.equal(creditsOf(pilot(A,P01)),75);
 const ca=JSON.parse(JSON.stringify(A.save())),cb=JSON.parse(JSON.stringify(B.save()));
 A=spawn('A',ca);B=spawn('B',cb);queue=[];lease();connect();frames(24);
 assert.equal(creditsOf(pilot(A,P01)),75);
 assert.equal(creditsOf(pilot(B,P03)),25);
 A.detach();B.detach();B.authority({epoch:1,until:t+6500,peerPresent:false,solo:'B'});frames(18,false);
 assert.equal(creditsOf(pilot(B,P01)),75);
 assert.equal(creditsOf(pilot(B,P03)),25);
});
