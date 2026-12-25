import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectLab} from '../dist/lab-room.js';
import {CELL_PILOTS,DEMO_PILOT} from '../dist/lab-flight-demo.js';

function fixture(){
 const id='e558e854-3d44-4a72-ae10-1593986e4dd8';
 let now=10000,state,fn,eventCount=0;
 const room=connectLab({id,clock:()=>now,timers:{every(tick){fn=tick;return 1;},clear(){}},
  onState(next){state=next;eventCount++;},onCredits(){}});
 return {room,id,get arena(){return state.sectors[1];},get eventCount(){return eventCount;},
  ticks(n){for(let i=0;i<n;i++){now+=50;fn();}}};
}

test('Mundo vivo uses native pilot movement, combat, NPC respawn, cargo and station delivery',()=>{
 const f=fixture(),{room,id}=f;
 room.reset('world');
 const x=f.arena.pilots[id].x, wingX=f.arena.pilots[DEMO_PILOT].x;
 assert.ok(f.arena.pilots[DEMO_PILOT].hp);
 assert.equal(room.input({kind:'dock'}),false);
 f.ticks(16);
 assert.notEqual(f.arena.pilots[id].x,x);
 assert.notEqual(f.arena.pilots[DEMO_PILOT].x,wingX);
 let fired=false,carried=false;
 for(let i=0;i<700;i++){
  f.ticks(1);
  fired||=f.arena.shots.some(s=>s.slot==='a'&&!s.blocked);
  carried||=f.arena.cores.some(c=>c.carrier===id);
 }
 assert.ok(fired&&carried);
 assert.ok(f.arena.droneKills>=2,JSON.stringify(room.snapshot()));
 assert.ok(f.arena.deliveries>=2,JSON.stringify(room.snapshot()));
 assert.equal(room.snapshot().credits,f.arena.deliveries*50);
 assert.ok(room.snapshot().demo.waves>=2);
 room.reset('combat');
 assert.equal(room.snapshot().demo,null);
 assert.equal(f.arena.pilots[DEMO_PILOT],undefined);
 assert.equal(room.snapshot().credits,0);
 assert.equal(room.input({kind:'dock'}),true);
});

test('crossing preserves a single flying ship and applies one actual native hit; pause freezes clock',()=>{
 const f=fixture(),{room,id}=f;
 room.reset('crossing');
 assert.equal(Object.keys(f.arena.pilots).length,4);
 const a=f.arena.pilots[CELL_PILOTS.A],b=f.arena.pilots[CELL_PILOTS.B];
 const beforeA=a.x,beforeB=b.x;
 const setup=room.snapshot().demo;
 assert.deepEqual(Object.values(setup.roles).map(r=>r.label),['P01 · CRUZA','P02 · SIM A','P03 · SIM B','P04 · ATACA']);
 assert.equal(setup.authority,CELL_PILOTS.A);
 f.ticks(10);
 assert.notEqual(a.x,beforeA);assert.notEqual(b.x,beforeB);
 assert.equal(room.snapshot().demo.cell,'A');
 const old=f.arena.pilots[id],x=old.x,time=room.now(),frames=f.eventCount;
 assert.equal(room.togglePause(),true);
 f.ticks(60);
 assert.equal(old.x,x);assert.equal(room.now(),time);assert.equal(f.eventCount,frames);
 assert.equal(room.togglePause(),false);
 let beam=false;
 for(let i=0;i<100;i++){f.ticks(1);beam||=f.arena.shots.some(s=>s.slot==='b'&&!s.blocked);}
 assert.equal(f.arena.pilots[id],old);
 assert.ok(old.x>room.snapshot().demo.border);
 assert.ok(beam);
 assert.equal(old.hp,80);
 assert.equal(room.snapshot().demo.authority,CELL_PILOTS.B);
 assert.equal(f.arena.pilots[CELL_PILOTS.A],a);assert.equal(f.arena.pilots[CELL_PILOTS.B],b);
 f.ticks(400);
 assert.equal(Object.keys(f.arena.pilots).length,4);
 assert.equal(old.hp,80);
 assert.deepEqual([room.snapshot().demo.cell,room.snapshot().demo.handoffs,room.snapshot().demo.hits],['B',1,1]);
 assert.equal(f.arena.drone.hp,0);
 room.reset();
 assert.equal(room.snapshot().demo.handoffs,0);
 assert.equal(f.arena.pilots[id].hp,100);
 room.reset('world');
 assert.equal(Object.keys(f.arena.pilots).length,2);
 room.reset('combat');
 assert.equal(Object.keys(f.arena.pilots).length,1);
});

test('link cut holds commit and impact; delayed impact buffers, and retries count once',()=>{
 const f=fixture(),{room,id}=f;
 room.reset('crossing');
 room.network('delay',900);
 // Pause the wire just after A retires, not the scenario's clock.
 for(let i=0;i<150&&room.snapshot().demo.phase!=='in-transit';i++)f.ticks(1);
 assert.deepEqual(room.snapshot().demo.net.owners,[]);
 assert.equal(room.snapshot().demo.phase,'in-transit');
 const point=f.arena.pilots[id].x;
 assert.equal(f.arena.pilots[id].hp,100);
 assert.equal(room.network('link'),false);
 assert.equal(room.network('retry'),true);
 f.ticks(20);
 assert.equal(f.arena.pilots[id].x,point);
 assert.equal(f.arena.pilots[id].hp,100);
 assert.deepEqual(room.snapshot().demo.net.owners,[]);
 assert.ok(room.snapshot().demo.net.pending>=3);
 assert.equal(room.network('link'),true);
 f.ticks(1);
 assert.deepEqual(room.snapshot().demo.net.owners,['B']);
 assert.equal(f.arena.pilots[id].hp,80);
 room.network('retry');
 f.ticks(30);
 const net=room.snapshot().demo.net;
 assert.equal(net.acknowledged,true);
 assert.equal(net.handoffs,1);
 assert.equal(net.hits,1);
 assert.equal(net.duplicates,2);
 assert.equal(f.arena.pilots[id].hp,80);
 assert.ok(f.arena.pilots[id].x>point);
});

test('impact may arrive ahead of commit without changing the displayed ship health',()=>{
 const f=fixture(),{room,id}=f;
 room.reset('crossing');
 for(let i=0;i<120&&!room.snapshot().demo.net.early;i++)f.ticks(1);
 assert.equal(room.snapshot().demo.net.early,1);
 assert.deepEqual(room.snapshot().demo.net.owners,[]);
 assert.equal(f.arena.pilots[id].hp,100);
 f.ticks(15);
 assert.deepEqual(room.snapshot().demo.net.owners,['B']);
 assert.equal(room.snapshot().demo.net.early,0);
 assert.equal(f.arena.pilots[id].hp,80);
});

test('lab matches the scale model without changing regular sectors',async()=>{
 const {MAP,VIEW}=await import('../dist/creator-lab/adaptive.mjs');
 const {LAB_MAP,LAB_CELL,LAB_VIEW,LAB_SECTOR,labViewport}=await import('../dist/lab-geometry.js');
 const {sectorOf}=await import('../dist/sectors.js');
 const {fresh,join,action,tick}=await import('../dist/sim.js');
 const {worldSnapshot}=await import('../dist/world.js');
 assert.deepEqual([LAB_MAP.w,LAB_MAP.h],[MAP.w,MAP.h]);
 assert.deepEqual([LAB_CELL.w,LAB_CELL.h],[1600,1000]);
 assert.deepEqual([LAB_VIEW.wide,LAB_VIEW.tablet,LAB_VIEW.h],[VIEW.widths.wide,VIEW.widths.tablet,VIEW.height]);
 assert.deepEqual([labViewport(1600,1000,'wide').w,labViewport(1600,1000,'wide').h],[1600,1000]);
 const tablet=labViewport(1200,900,'tablet');
 assert.equal(Math.round(tablet.w),1333);assert.equal(Math.round(tablet.h),1000);
 for(const sector of [1,2])assert.deepEqual([sectorOf(sector).w,sectorOf(sector).h],[3200,2000]);
 const f=fixture();
 f.room.reset('world');assert.equal(f.arena.sector,LAB_SECTOR);
 f.room.reset('crossing');assert.equal(f.room.snapshot().demo.border,1600);
 f.ticks(110);assert.ok(f.arena.pilots[f.id].x>1640);
 f.room.reset('combat');assert.equal(f.arena.sector,1);
 const large=fresh(LAB_SECTOR);
 assert.equal(worldSnapshot({sectors:{1:large,2:fresh(2)},transits:0}),false);
 join(large,f.id,1000);
 Object.assign(large.pilots[f.id],{x:2150,y:1450});
 action(large,f.id,{kind:'waypoint',x:2990,y:1450},1000);
 large.drone.hp=0;large.drone.back=Infinity;
 for(let i=1;i<=160;i++)tick(large,.05,1000+i*50);
 assert.ok(large.pilots[f.id].x>2900);
});
