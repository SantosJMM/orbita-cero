import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCellNode,P01,P02,P03,P04} from '../dist/cells/cells-node.mjs';

function pair(playable=false,combat=false,managed=false,fits={}){
 let t=10000,online=false,queue=[],A,B;
 const clock=()=>t,session=crypto.randomUUID();
 const disconnect=()=>{online=false;queue=[];A.detach();B.detach();};
 A=createCellNode({side:'A',session,instance:crypto.randomUUID(),clock,playable,combat,managed,loadout:fits.A,callsign:"Piloto Azul",onCut:disconnect});
 B=createCellNode({side:'B',session,instance:crypto.randomUUID(),clock,playable,combat,managed,loadout:fits.B,callsign:"Piloto Ámbar"});
 const send=(to)=>(packet)=>{if(!online)return false;queue.push([to,structuredClone(packet)]);return true;};
 function connect(){online=true;A.attach(send(B));B.attach(send(A));}
 function frames(n){
  for(let i=0;i<n;i++){
   t+=50;A.step();B.step();
   const due=queue;queue=[];
   for(const [to,p] of due){if(online)to.receive(p);}
   assert.ok(Number(A.inspect().owns)+Number(B.inspect().owns)<=1);
  }
 }
 const ship=node=>node.world().sectors[1].pilots[P01];
 return {A,B,connect,disconnect,frames,ship,clock};
}
test('independent simulators publish their own ships and transfer P01 with one hit',()=>{
 const {A,B,connect,frames,ship}=pair();
 assert.equal(A.begin(),false);connect();frames(22);
 assert.equal(A.inspect().ready,true);assert.equal(B.inspect().ready,true);
 for(const n of [A,B])assert.deepEqual(Object.keys(n.world().sectors[1].pilots).sort(),[P01,P02,P03,P04].sort());
 assert.equal(A.begin(),true);assert.equal(A.begin(),false);
 frames(100);
 assert.equal(A.inspect().owns,false);assert.equal(B.inspect().owns,true);
 assert.equal(A.inspect().commitAck,true);assert.equal(B.inspect().hits,1);
 assert.equal(ship(A).hp,80);assert.equal(ship(B).hp,80);
 assert.equal(A.resend(),true);frames(8);
 assert.equal(ship(B).hp,80);assert.equal(B.inspect().duplicates,1);
});
test('disconnect after A retires holds last known position, then reconnect replays commit and impact',()=>{
 const {A,B,connect,frames,ship}=pair();
 connect();frames(20);
 assert.equal(A.armCut(),true);A.begin();frames(100);
 assert.equal(A.inspect().stage,'transit');assert.equal(A.inspect().ready,false);
 assert.equal(A.inspect().owns,false);assert.equal(B.inspect().owns,false);
 const x=ship(A).x;
 assert.equal(ship(A).hp,100);assert.equal(ship(B).hp,100);
 frames(200);assert.equal(ship(A).x,x);
 connect();frames(100);
 assert.equal(B.inspect().owns,true);assert.equal(A.inspect().commitAck,true);
 assert.equal(ship(A).hp,80);assert.equal(ship(B).hp,80);
 assert.ok(ship(B).x>x);
 assert.ok(A.resend());frames(20);assert.equal(B.inspect().hits,1);
});
test('a new browser cannot replace the peer that already participated in a handoff',()=>{
 const session=crypto.randomUUID(),hard=crypto.randomUUID(),node=createCellNode({side:'A',session,instance:crypto.randomUUID()});
 node.attach(()=>true);
 node.receive({v:1,session,side:'B',instance:hard,type:'hello',data:{}});
 assert.equal(node.inspect().ready,true);
 node.detach();node.attach(()=>true);
 node.receive({v:1,session,side:'B',instance:crypto.randomUUID(),type:'hello',data:{}});
 assert.equal(node.inspect().ready,false);
 assert.match(node.inspect().events[0],/Identidad distinta/);
});

test('playable mode follows real pilot inputs across handoff and keeps both pilots flying',()=>{
 const {A,B,connect,frames,ship}=pair(true);
 assert.equal(A.input({kind:'waypoint',x:1750,y:582}),false);
 connect();frames(20);
 assert.ok(A.begin());frames(25);
 assert.equal(ship(A).x,1365,'A must move the ship, not a script');
 const b=()=>B.world().sectors[1].pilots[P03];
 const xb=b().x;assert.ok(B.input({kind:'waypoint',x:xb+80,y:b().y}));frames(20);
 assert.ok(b().x>xb+50);
 assert.ok(A.input({kind:'waypoint',x:1800,y:582}));frames(100);
 assert.equal(A.inspect().current,'B');
 assert.equal(B.inspect().hits,1);
 assert.ok(ship(B).x>=1795,'the route survives handoff');
 assert.ok(A.input({kind:'waypoint',x:2000,y:582}));frames(35);
 assert.ok(ship(A).x>=1990,'A can keep flying a ship simulated by B');
 assert.equal(B.inspect().hits,1);
 assert.equal(A.input({kind:'fire',target:P03}),false);
 assert.ok(A.input({kind:'waypoint',x:1520,y:582}));frames(55);
 assert.equal(A.inspect().current,'A','the same pilot can return to A');
});

test('prepares B before crossing and keeps commands issued while the transfer is in flight',()=>{
 let t=10000,queue=[],held=[],holdCommit=false;
 const session=crypto.randomUUID(),clock=()=>t;
 const A=createCellNode({side:'A',session,instance:crypto.randomUUID(),clock,playable:true});
 const B=createCellNode({side:'B',session,instance:crypto.randomUUID(),clock,playable:true});
 A.attach(msg=>{(holdCommit&&msg.type==='commit'?held:queue).push([B,structuredClone(msg)]);return true;});
 B.attach(msg=>{queue.push([A,structuredClone(msg)]);return true;});
 function advance(){
  t+=50;A.step();
  // B has no regular timer. Incoming events drive its housekeeping.
  while(queue.length){
   const [target,msg]=queue.shift();target.receive(msg);
   if(target===B)B.step();
   assert.ok(Number(A.inspect().owns)+Number(B.inspect().owns)<=1);
  }
 }
 function until(predicate){
  for(let i=0;i<180&&!predicate();i++)advance();
  assert.ok(predicate());
 }
 until(()=>A.inspect().ready&&B.inspect().ready);
 assert.ok(A.begin());
 until(()=>B.inspect().stage==='prepared');
 for(let i=0;i<20;i++)advance();
 holdCommit=true;
 assert.ok(A.input({kind:'waypoint',x:1800,y:582}));
 until(()=>held.length>0);
 assert.equal(A.inspect().stage,'transit');
 assert.equal(B.inspect().owns,false);
 assert.ok(A.input({kind:'waypoint',x:2000,y:582}));
 holdCommit=false;queue.push(...held);
 advance();
 assert.equal(A.inspect().current,'B');
 const b=()=>B.world().sectors[1].pilots[P01];
 assert.equal(b().routeGoal?.x,2000,'a newer command replaces the inherited route');
 until(()=>A.world().sectors[1].pilots[P01].x>1970);
 assert.equal(B.inspect().hits,1);
});

test('the first tab draws the remote steering line downward after crossing and clears it on stop',()=>{
 const {A,B,connect,frames,ship}=pair(true);
 connect();frames(15);assert.ok(A.begin());frames(20);
 assert.ok(A.input({kind:'waypoint',x:2050,y:582}));frames(120);
 assert.equal(A.inspect().current,'B');
 const {x,y}=ship(A);
 assert.ok(A.input({kind:'steer',x,y:y+200}));
 frames(7);
 const projected=ship(A);
 assert.ok(projected.y>y,'the remote node moved the ship down');
 assert.equal(projected.x2,ship(B).x2);
 assert.equal(projected.y2,y+200);
 assert.ok(projected.y2>projected.y,'the displayed route also points down');
 assert.ok(A.input({kind:'stop'}));frames(7);
 assert.equal(ship(A).x2,null);
 assert.equal(ship(A).y2,null);
});

test('the same ship can cross A to B, return to A, and cross again without resetting or duplicating it',()=>{
 const {A,B,connect,disconnect,frames,ship}=pair(true);
 connect();frames(20);assert.ok(A.begin());frames(20);
 assert.ok(A.input({kind:'waypoint',x:1860,y:582}));frames(100);
 assert.equal(A.inspect().epoch,1);assert.equal(B.inspect().current,'B');
 assert.equal(ship(A).hp,80);
 assert.ok(A.input({kind:'waypoint',x:1400,y:582}));frames(110);
 assert.equal(A.inspect().epoch,2);assert.equal(B.inspect().epoch,2);
 assert.equal(A.inspect().owns,true);assert.equal(B.inspect().owns,false);
 assert.ok(ship(A).x<1430);
 assert.equal(ship(A).hp,80);
 disconnect();frames(20);connect();frames(30);
 assert.ok(A.input({kind:'waypoint',x:1870,y:582}));frames(110);
 assert.equal(A.inspect().epoch,3);assert.equal(B.inspect().epoch,3);
 assert.equal(B.inspect().owns,true);assert.equal(A.inspect().current,'B');
 assert.equal(ship(A).hp,80);assert.equal(B.inspect().hits,1);
 assert.ok(ship(A).x>1840);
});

test('both pilots can cross in opposite directions together, then each can return',()=>{
 const {A,B,connect,disconnect,frames,ship}=pair(true);
 const guest=n=>n.world().sectors[1].pilots[P03];
 connect();frames(20);assert.ok(A.begin());frames(20);
 assert.ok(A.input({kind:'waypoint',x:1840,y:582}));
 assert.ok(B.input({kind:'waypoint',x:1400,y:420}));
 for(let i=0;i<120;i++){
  frames(1);
  assert.ok(Number(A.inspect().guest.owns)+Number(B.inspect().guest.owns)<=1);
 }
 assert.equal(A.inspect().current,'B');
 assert.equal(B.inspect().guest.owner,'A');
 assert.ok(guest(B).x<1430);
 assert.equal(guest(B).hp,100);
 disconnect();frames(20);connect();frames(30);
 assert.ok(A.input({kind:'waypoint',x:1400,y:582}));
 assert.ok(B.input({kind:'waypoint',x:1910,y:420}));
 for(let i=0;i<120;i++){
  frames(1);
  assert.ok(Number(A.inspect().guest.owns)+Number(B.inspect().guest.owns)<=1);
 }
 assert.equal(A.inspect().current,'A');
 assert.equal(B.inspect().guest.owner,'B');
 assert.equal(B.inspect().guest.epoch,2);
 assert.ok(guest(B).x>1870);
 assert.equal(ship(A).hp,80);
 assert.equal(guest(B).hp,100);
});

test('beta spawns only real enemies: both peers see them, damage and respawn agree, and old targets cannot shoot the new life',()=>{
 const {A,B,connect,frames,ship}=pair(true,true);
 const units=n=>n.world().sectors[1].enemies;
 connect();frames(20);assert.ok(A.begin());frames(15);
 for(const n of [A,B]){
  assert.deepEqual(Object.keys(n.world().sectors[1].pilots).sort(),[P01,P03].sort());
  assert.deepEqual(Object.keys(units(n)).sort(),['enemy-A','enemy-B']);
 }
 const initial=units(A)['enemy-A'].life;
 assert.ok(A.input({kind:'fire',target:'enemy-A',life:initial}));
 frames(12);
 assert.equal(units(B)['enemy-A'].hp,140);
 frames(12);
 assert.ok(ship(A).hp<100,'the hostile returns fire');
 assert.ok(!A.input({kind:'fire',target:'enemy-B',life:units(A)['enemy-B'].life}),'no cross-border attacks');
 for(let i=0;i<7;i++){
  assert.ok(A.input({kind:'fire',target:'enemy-A',life:initial}));
  frames(12);
 }
 assert.equal(units(A)['enemy-A'].hp,0);
 assert.equal(units(B)['enemy-A'].hp,0);
 for(let i=0;i<340&&units(B)['enemy-A'].life===initial;i++)frames(1);
 assert.equal(units(A)['enemy-A'].life,initial+1);
 assert.equal(units(B)['enemy-A'].life,initial+1);
 assert.ok(!A.input({kind:'fire',target:'enemy-A',life:initial}));
 assert.ok(A.input({kind:'waypoint',x:1840,y:620}));frames(75);
 assert.equal(A.inspect().current,'B');assert.equal(A.inspect().hits,0,'no scripted impact');
 const drone=units(B)['enemy-B'];
 assert.ok(drone.hp>0);
 assert.ok(A.input({kind:'fire',target:'enemy-B',life:drone.life}),'input routes to B after the crossing');
 frames(12);
 assert.equal(units(B)['enemy-B'].hp,140);
 assert.equal(units(A)['enemy-B'].hp,140);
});

test('beta retains partially damaged enemies and promotes their replicas after a peer leaves',()=>{
 const {A,B,connect,disconnect,frames,clock}=pair(true,true,true);
 const units=n=>n.world().sectors[1].enemies;
 for(const n of [A,B])n.authority({epoch:0,solo:null,until:clock()+30000,peerPresent:true});
 connect();frames(20);assert.ok(A.begin());frames(25);
 assert.ok(A.input({kind:'fire',target:'enemy-A',life:1}));frames(8);
 assert.equal(units(B)['enemy-A'].hp,140);
 disconnect();
 A.authority({epoch:0,solo:null,until:clock(),peerPresent:true});
 B.authority({epoch:1,solo:'B',until:clock()+30000,peerPresent:false});
 assert.equal(units(B)['enemy-A'].hp,140);
 assert.equal(units(B)['enemy-A'].life,1);
 assert.equal(units(B)['enemy-B'].life,1);
 assert.deepEqual(Object.keys(B.visibleWorld().sectors[1].pilots),[P03]);
 assert.ok(B.input({kind:'waypoint',x:1430,y:430}));frames(70);
 assert.ok(B.world().sectors[1].pilots[P03].x<1500);
 assert.equal(units(B)['enemy-A'].life,1);
});

test('pilot names follow the ships, not the simulator, and survive a checkpoint',()=>{
 const {A,B,connect,frames,clock}=pair(true,true);
 const names=n=>Object.fromEntries(Object.entries(n.inspect().roles).map(([id,v])=>[id,v.label]));
 connect();frames(20);assert.ok(A.begin());frames(20);
 const expected={[P01]:'Piloto Azul',[P03]:'Piloto Ámbar'};
 assert.deepEqual(names(A),expected);assert.deepEqual(names(B),expected);
 assert.ok(A.input({kind:'waypoint',x:1830,y:582}));frames(90);
 assert.equal(A.inspect().current,'B');
 assert.deepEqual(names(A),expected);assert.deepEqual(names(B),expected);
 const saved=structuredClone(A.save());
 const resumed=createCellNode({side:'A',session:crypto.randomUUID(),instance:crypto.randomUUID(),
  clock,playable:true,combat:true,callsign:'Piloto Azul',restore:saved});
 assert.deepEqual(names(resumed),expected);
 assert.equal(createCellNode({side:'A',session:crypto.randomUUID(),instance:crypto.randomUUID(),
  playable:true,combat:true,callsign:'Name\u202e'}).inspect().roles[P01].label,'Piloto');
});

test('the browser node protocol exchanges both directions of a live scout and carries it through lease takeover',()=>{
 const {A,B,connect,disconnect,frames,clock}=pair(true,true,true);
 const find=n=>n.world().sectors[1].enemies['enemy-A2'];
 const lease=()=>({until:clock()+60000,epoch:0,solo:null,peerPresent:true});
 connect();A.authority(lease());B.authority(lease());frames(20);A.begin();frames(5);
 A.input({kind:'waypoint',x:420,y:1770});
 B.input({kind:'waypoint',x:2840,y:1740});
 let sawB=false,sawReturn=false;
 let initial;
 for(let i=0;i<5000&&!sawReturn;i++){
  if(i%300===0){A.authority(lease());B.authority(lease());}
  frames(1);
  const a=find(A),b=find(B);
  initial??=a?.life;
  if(a?.cell==='B'&&b?.cell==='B'){
   sawB=true;assert.equal(a.life,initial);assert.equal(b.life,initial);
  }
  if(sawB&&a?.cell==='A'&&b?.cell==='A'&&a?.handoff>=2)sawReturn=true;
 }
 assert.ok(sawB,'A and B saw the same scout reach B');
 assert.ok(sawReturn,'A and B saw the same scout return to A');
 const before=find(B);
 disconnect();
 A.authority({...lease(),until:clock()});
 B.authority({...lease(),peerPresent:false,solo:'B',epoch:1});
 frames(15);
 assert.equal(find(B).life,before.life);
 assert.ok(find(B).handoff>=before.handoff);
});

test('both fitted pilots keep their unique selected weapons, spent shields and cooldown across cell handoffs',()=>{
 const fits={A:{profile:'vigia',weapon:'heavy'},B:{profile:'vigia',weapon:'laser'}};
 const {A,B,connect,frames}=pair(true,true,false,fits);
 connect();frames(20);assert.ok(A.begin());frames(14);
 const pilot=(n,id)=>n.world().sectors[1].pilots[id];
 const a=pilot(A,P01),b=pilot(B,P03);
 assert.equal(pilot(B,P01).fit.weapon,'heavy');
 assert.equal(pilot(A,P03).fit.weapon,'laser');
 Object.assign(a.fit,{shield:11,shieldWait:3400,weaponWait:1020});
 Object.assign(b.fit,{shield:21,shieldWait:3300,weaponWait:490});
 Object.assign(a,{x:1598,y:582});Object.assign(b,{x:1601,y:448});
 assert.ok(A.input({kind:'waypoint',x:1720,y:582}));
 assert.ok(B.input({kind:'waypoint',x:1500,y:448}));
 for(let i=0;i<24&&(!B.inspect().owns||!A.inspect().guest.owns);i++)frames(1);
 assert.ok(B.inspect().owns&&A.inspect().guest.owns);
 const arrivedA=pilot(B,P01).fit,arrivedB=pilot(A,P03).fit;
 assert.equal(arrivedA.shield,11);assert.equal(arrivedB.shield,21);
 assert.ok(arrivedA.shieldWait>0&&arrivedB.shieldWait>0);
 assert.equal(arrivedA.weapon,'heavy');assert.equal(arrivedB.weapon,'laser');
 assert.ok(arrivedA.weaponWait>0);assert.equal(arrivedA.shieldFlash,0);
});

test('lease takeover restores exact remaining equipment state from the last replicated pose',()=>{
 const fits={A:{profile:'vigia',weapon:'heavy'},B:{profile:'vigia',weapon:'laser'}};
 const {A,B,clock,frames,connect,disconnect}=pair(true,true,true,fits);
 const lease={epoch:0,solo:null,until:clock()+30000,peerPresent:true};
 A.authority(lease);B.authority(lease);connect();frames(20);assert.ok(A.begin());frames(12);
 const p=(node,id)=>node.world().sectors[1].pilots[id].fit;
 Object.assign(p(A,P01),{shield:7,shieldWait:3100,weaponWait:900,shieldFlash:120});
 frames(3);
 const beforeA=structuredClone(p(B,P01)),beforeB=structuredClone(p(B,P03));
 assert.equal(beforeA.shield,7);assert.ok(beforeA.weaponWait>0);
 disconnect();A.authority({...lease,until:clock()});
 B.authority({...lease,epoch:1,solo:'B',peerPresent:false});
 assert.deepEqual(p(B,P01),beforeA);assert.deepEqual(p(B,P03),beforeB);
});
