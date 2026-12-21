import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cellCombat} from '../dist/cells/cells-pve.mjs';

const id='pilot';
const hero={x:1880,y:1280,hp:100,life:1,slot:'b'};
const snapshot=(n,t,owns)=>JSON.parse(JSON.stringify(n.packet(t,owns)));
const scout=(x=1596)=>({x,y:1280,a:0,hp:60,life:3,cool:0,back:0,hurt:0,home:{x:1250,y:1280},patrol:3,travel:true});
function node(side,army={}){
 return cellCombat({side,instance:crypto.randomUUID(),restore:{army,waves:{A:999999,B:999999}}});
}
function exchange(from,to,t,origin,destination){
 const payload=snapshot(from,t,[origin]);
 to.receive(payload,t,[origin],v=>v===id,[destination]);
 return payload;
}
test('the same scout crosses A to B and returns, without duplicate simulation or a new life',()=>{
 const a=node('A',{A2:scout()}),b=node('B');
 a.step({},.05,1000,['A']);assert.equal(a.save().army.A2.offered,true);
 const first=exchange(a,b,1050,'A','B');
 assert.equal(b.save().army.A2.owner,'B');
 assert.equal(b.save().army.A2.hp,60);
 assert.equal(b.save().army.A2.life,3);
 b.step({},.1,1100,['B']);
 b.receive(first,1150,['A'],()=>true,['B']);
 assert.ok(b.save().army.A2.x>1600);
 exchange(b,a,1200,'B','A');
 assert.equal(a.save().army.A2,undefined);
 assert.deepEqual(Object.keys(a.view(1200,['A']).enemies),['enemy-A2']);
 assert.equal(a.view(1200,['A']).enemies['enemy-A2'].cell,'B');
 // Advance the patrol normally until the scout reaches A again.
 let t=1200;
 for(let i=0;i<3000&&!a.save().army.A2;i++){
  t+=50;b.step({},.05,t,['B']);
  exchange(b,a,t,'B','A');exchange(a,b,t,'A','B');
 }
 assert.equal(a.save().army.A2?.owner,'A');
 assert.equal(a.save().army.A2?.handoff,2);
 assert.equal(a.save().army.A2?.life,3);
 assert.equal(a.save().army.A2?.hp,60);
 assert.equal(b.save().army.A2,undefined);
 b.receive(first,t+50,['A'],()=>true,['B']);
 assert.equal(b.save().army.A2,undefined);
});

test('after a dropped offer either survivor can continue the same scout from its last state',()=>{
 const a=node('A',{A2:scout()}),b=node('B');
 const early=snapshot(a,950,['A']);
 b.receive(early,950,['A'],()=>true,['B']);
 a.step({},.05,1000,['A']);
 assert.ok(a.save().army.A2.offered);
 // First exercise the source surviving with its frozen offer.
 a.takeAll(1100,false);
 assert.equal(a.save().army.A2.owner,'B');
 assert.equal(a.save().army.A2.offered,false);
 assert.equal(a.save().army.A2.life,3);
 // Then exercise the destination surviving before it received the offer.
 b.takeAll(1100,false);b.step({},.05,1150,['A','B']);
 assert.equal(b.save().army.A2.owner,'B');
 assert.equal(b.save().army.A2.life,3);
 assert.equal(b.save().army.A2.hp,60);
});

test('a destination can adopt an offered scout with remaining scan time and relay its new authority',()=>{
 const a=node('A',{A2:{...scout(1600),handoff:1,offered:true,
  scan:{x:hero.x,y:hero.y,id,life:1,at:1900},mode:'scan'}});
 const b=node('B');
 const p=snapshot(a,1000,['A']);
 b.receive(p,3000,['A'],v=>v===id,['B']);
 assert.equal(b.save().army.A2.scan.at,3900);
 b.step({[id]:{...hero}},0,3800,['B']);
 assert.equal(b.view(3800,['B']).enemies['enemy-A2'].mode,'scan');
 assert.equal(b.save().army.B3,undefined);
 b.step({[id]:{...hero}},0,3900,['B']);
 assert.equal(b.save().army.B3.report.id,id);
 const joined=node('A');
 joined.receive(snapshot(b,3900,['A','B']),3900,['A','B'],v=>v===id);
 joined.takeAll(3900,true);
 assert.equal(joined.save().army.A2.handoff,1);
 assert.equal(joined.save().army.B3.life,1);
});
