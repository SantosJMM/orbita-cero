import {viewOf} from '../dist/world.js?v=1';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {connectRoom} from '../dist/room.js';
import {DRONE,DOCK} from '../dist/sim.js';

function arena(){
 let now=100000,n=0,owner=null;
 const peers=new Map(),pending=[],timers=new Map(),messages=[],sent=[];
 function deliver(){
  while(messages.length){
   const [to,value]=messages.shift();
   for(const f of peers.get(to)?.handlers??[])f({data:structuredClone(value)});
  }
 }
 function acquire(){
  if(owner)return;
  while(pending.length){
   const q=pending.shift();if(q.signal.aborted)continue;
   owner=q;
   Promise.resolve(q.run()).then(()=>{
    if(owner===q){owner=null;acquire();}
    q.resolve();
   },q.reject);
   break;
  }
 }
 function peer(serial){
  const id='00000000-0000-4000-8000-'+String(serial).padStart(12,'0');
  const p={id,host:false,state:null,handlers:new Set(),errors:[]};peers.set(id,p);
  p.room=connectRoom({id,roomKey:'fixture',clock:()=>now,
   locks:{request(_key,{signal},run){
    return new Promise((resolve,reject)=>{pending.push({id,signal,run,resolve,reject});acquire();});
   }},
   scheduler:{every(fn,ms){timers.set(++n,{id,fn,ms,next:now+ms});return n;},clear(key){timers.delete(key);}},
   channel:{
    addEventListener(_type,f){p.handlers.add(f);},removeEventListener(_type,f){p.handlers.delete(f);},
    postMessage(value){const wire=structuredClone(value);sent.push(wire);for(const to of peers.keys())if(to!==id)messages.push([to,wire]);},
    close(){peers.delete(id);}
   },
   onState(s,host){p.state=structuredClone(viewOf(s,p.id));p.host=host;},
   onError(e){p.errors.push(e);}
  });
  deliver();
  return p;
 }
 function step(ms){
  for(let elapsed=0;elapsed<ms;elapsed+=50){
   now+=Math.min(50,ms-elapsed);
   for(const [id,timer] of timers)if(timers.has(id)&&now>=timer.next){
    timer.next+=timer.ms;timer.fn();
   }
   deliver();
  }
 }
 async function close(p,{crash=false}={}){
  if(crash){
   peers.delete(p.id);p.handlers.clear();
   for(const [k,t] of timers)if(t.id===p.id)timers.delete(k);
   if(owner?.id===p.id){owner=null;acquire();}
  }else p.room.close();
  deliver();await Promise.resolve();await Promise.resolve();deliver();
  step(100);
 }
 return {peer,step,close,sent,deliver,inject(to,m){messages.push([to.id,m]);deliver();}};
}
function enter(a,p){
 const amber=p.state.pilots[p.id].slot==='b';
 p.room.input({kind:'move',x:amber?957:713,y:485});a.step(2600);
 assert.ok(p.state.pilots[p.id].hp>0);
}
function landHit(a,p){
 const life=p.state.drone.life;
 p.room.input({kind:'target',target:DRONE,life});
 a.step(50);
 p.room.input({kind:'fire',target:DRONE,life});a.step(550);
}
function takeCore(a,p){
 for(let i=0;i<8;i++)landHit(a,p);
 assert.equal(p.state.drone.hp,0);
 assert.equal(p.state.pilots[p.id].target,null);
 const c=p.state.cores[0];
 p.room.input({kind:'move',x:c.x,y:c.y});a.step(2200);
 assert.equal(p.state.cores[0].carrier,p.id);
}
test('the survivor carries the same core through a normal host exit, then delivers once',async()=>{
 const a=arena(),blue=a.peer(1),amber=a.peer(2);
 assert.equal(blue.host,true);assert.equal(amber.host,false);
 enter(a,amber);takeCore(a,amber);
 await a.close(blue);
 assert.equal(amber.host,true);assert.equal(amber.state.cores[0].carrier,amber.id);
 assert.equal(Object.keys(amber.state.pilots).length,1);
 assert.equal(amber.state.droneKills,1);assert.equal(amber.state.deliveries,0);
 const newcomer=a.peer(3);assert.equal(newcomer.host,false);
 amber.room.input({kind:'dock'});a.step(3500);
 assert.equal(newcomer.state.deliveries,1);assert.equal(amber.state.deliveries,1);
 assert.deepEqual(amber.state.score,{a:0,b:0});
 assert.ok(Math.hypot(amber.state.pilots[amber.id].x-DOCK.x,amber.state.pilots[amber.id].y-DOCK.y)<2);
 a.step(4500);
 assert.equal(amber.state.drone.hp,160);assert.equal(newcomer.state.deliveries,1);
 assert.deepEqual(amber.errors,[]);
});
test('abrupt host loss drops the host cargo, never rolls back from a late snapshot',async()=>{
 const a=arena(),blue=a.peer(1),amber=a.peer(2);
 enter(a,blue);takeCore(a,blue);
 const old=a.sent.filter(m=>m.type==='snapshot'&&m.from===blue.id).at(-1);
 const c=structuredClone(amber.state.cores[0]);
 await a.close(blue,{crash:true});
 assert.equal(amber.host,true);
 assert.equal(amber.state.cores[0].carrier,null);
 assert.equal(amber.state.cores[0].x,c.x);assert.equal(amber.state.cores[0].y,c.y);
 const guest=a.peer(3);assert.equal(guest.host,false);
 a.inject(guest,old);
 assert.equal(guest.state.cores[0].carrier,null);
 assert.ok(!Object.hasOwn(guest.state.pilots,blue.id));
 assert.equal(guest.state.droneKills,1);
});
test('duplicates, wrong epoch, unknown input and late snapshots do not alter a room',()=>{
 const a=arena(),blue=a.peer(1),amber=a.peer(2);
 enter(a,amber);landHit(a,amber);
 const once=a.sent.filter(m=>m.type==='input'&&m.input.kind==='fire').at(-1);
 assert.equal(blue.state.drone.hp,140);
 a.inject(blue,once);
 a.inject(blue,{...once,serial:once.serial+100,term:once.term-1});
 a.inject(blue,{...once,serial:once.serial+101,input:{kind:'move',x:NaN,y:0}});
 a.step(600);
 assert.equal(blue.state.drone.hp,140);
 const old=a.sent.find(m=>m.type==='snapshot'&&m.from===blue.id);
 a.inject(amber,old);
 assert.equal(amber.state.drone.hp,140);
 landHit(a,amber);assert.equal(blue.state.drone.hp,120);
});
test('a guest releases the authoritative lock without another shot or canceling navigation',()=>{
 const a=arena(),blue=a.peer(1),amber=a.peer(2);
 enter(a,amber);landHit(a,amber);
 const life=amber.state.drone.life;
 amber.room.input({kind:'move',x:970,y:470});
 amber.room.input({kind:'clear-target',target:DRONE,life:life+1});a.step(100);
 assert.equal(blue.state.pilots[amber.id].target,DRONE);
 amber.room.input({kind:'clear-target',target:DRONE,life});a.step(100);
 assert.equal(blue.state.pilots[amber.id].target,null);
 assert.equal(amber.state.pilots[amber.id].target,null);
 assert.equal(blue.state.pilots[amber.id].x2,970);
 amber.room.input({kind:'fire',target:DRONE,life});a.step(600);
 assert.equal(blue.state.drone.hp,140);
});
