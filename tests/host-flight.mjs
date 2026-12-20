import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hostFlight} from '../dist/host-flight.js';

const pilot=(x,{life=1,hp=100,a=0}={})=>({x,y:0,a,life,hp});
test('the display covers equal distance per frame despite irregular simulation intervals',()=>{
 const flight=hostFlight(),out={};
 let i=0;
 const ticks=[0,55,95,150,207,254,291,353,410,456,498,550];
 for(let frame=84;frame<540;frame+=16){
  while(ticks[i]<=frame){const ts=ticks[i++];flight.push(ts,pilot(ts*.29),1);}
  assert.equal(flight.sample(frame,out),true);
  assert.ok(Math.abs(out.x-(frame-75)*.29)<1e-8);
 }
});
test('it never extrapolates through a stall, nor eases across a jump or respawn',()=>{
 const flight=hostFlight(),out={};
 flight.push(0,pilot(9),1);flight.push(50,pilot(24),1);
 flight.sample(300,out);assert.equal(out.x,24);
 flight.push(320,pilot(1020),2);
 flight.sample(320,out);assert.equal(out.x,1020);
 flight.push(370,pilot(400,{life:2}),2);
 flight.sample(370,out);assert.equal(out.x,400);
 flight.push(400,null,2);
 assert.equal(flight.sample(420,out),false);
});
test('turn angles cross the seam without spinning and the input object is not retained',()=>{
 const flight=hostFlight({delay:70}),out={};
 const p=pilot(0,{a:Math.PI-.1});
 flight.push(0,p,1);p.x=800;
 flight.push(50,pilot(10,{a:-Math.PI+.1}),1);
 flight.sample(95,out);
 assert.equal(out.x,5);assert.ok(Math.abs(out.a-Math.PI)<1e-8);
});
