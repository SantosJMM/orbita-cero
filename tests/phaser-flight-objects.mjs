import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {DRONE} from '../dist/sim.js';
import {flightObjects} from '../dist/render/phaser-flight-objects.js';

function fixture(reducedMotion=false){
 const events=new EventEmitter(),objects=[],keys=new Set(),bursts=[],tweenCalls=[];
 const object=(type,key)=>new Proxy({type,texture:{key},text:'',visible:true},{get(obj,member){
  if(member in obj)return obj[member];
  return (...args)=>{
   if(member==='generateTexture')keys.add(args[0]);
   if(member==='setTexture')obj.texture={key:args[0]};
   if(member==='setVisible')obj.visible=args[0];
   if(member==='setText')obj.text=args[0];
   if(member==='setPosition')obj.pos=args;
   if(member==='add')obj.children=args[0];
   if(member==='destroy'){obj.destroyed=true;for(const child of obj.children??[])child.destroy();}
   if(member==='explode')bursts.push(args);
   return obj.proxy;
  };
 },set(obj,key,val){obj[key]=val;return true;}});
 const create=(type,key)=>{const o=object(type,key);o.proxy=o;objects.push(o);return o;};
 const scene={events,textures:{exists:k=>keys.has(k)},add:{
  graphics:()=>create('graphics'),container:(x,y,children)=>create('container').add(children),image:(x,y,key)=>create('image',key),circle:()=>create('circle'),
  rectangle:()=>create('rectangle'),text:()=>create('text'),particles:()=>create('particles'),
 },tweens:{add(){tweenCalls.push('add');return Object.fromEntries(['pause','resume','remove'].map(k=>[k,()=>tweenCalls.push(k)]));}}};
 return {events,objects,bursts,tweenCalls,renderer:flightObjects(scene,{reducedMotion})};
}
function view(){
 const pilot={x:100,y:150,a:0,hp:100,life:1,slot:'a',x2:null};
 const drone={x:220,y:180,a:Math.PI,hp:160,life:1};
 return {id:'pilot',now:1000,ts:0,target:DRONE,motion:{pilot:pilot,[DRONE]:drone},state:{pilots:{pilot},drone,enemies:{},cores:[],shots:[]}};
}
test('flight updates reuse sprites and leave the simulation state untouched',()=>{
 const {renderer,objects}=fixture();
 const v=view();
 renderer.draw(v);
 const before=objects.length,drone=objects.find(o=>o.texture.key?.startsWith('flight-hull-drone'));
 v.motion[DRONE].x+=40;v.state.drone.hp=140;v.state.drone.hurt=1200;
 const unchanged=structuredClone(v);
 renderer.draw(v);
 assert.equal(objects.length,before);
 assert.deepEqual(drone.pos,[260,180]);
 assert.match(drone.texture.key,/-1$/);
 assert.deepEqual(v,unchanged);
});

test('blocked beams use reusable objects and one local burst per confirmed shot',()=>{
 const {renderer,objects,bursts}=fixture();
 const v=view(),shot={seq:1,slot:'a',x:100,y:150,x2:210,y2:180,until:1200,blocked:true};
 v.state.shots=[shot];renderer.draw(v);
 const before=objects.length;
 renderer.draw(v);
 assert.deepEqual(bursts,[[5,210,180]]);
 v.now=1300;v.state.shots=[];renderer.draw(v);
 v.state.shots=[{...shot,seq:2,until:1500,blocked:false}];renderer.draw(v);
 assert.equal(objects.length,before);
 assert.equal(bursts.length,1);
 v.state.drone.hp=0;renderer.draw(v);renderer.draw(v);
 assert.deepEqual(bursts[1],[12,220,180]);
 assert.equal(bursts.length,2);
});

test('pickup tween, retired objects and listeners follow the scene lifecycle',()=>{
 const {renderer,events,objects,tweenCalls}=fixture();
 const v=view();
 renderer.draw(v);
 v.state.cores=[{x:50,y:60}];renderer.draw(v);
 assert.deepEqual(tweenCalls,['add','resume']);
 delete v.state.pilots.pilot;
 v.state.cores=[];renderer.draw(v);
 assert.ok(objects.find(o=>o.type==='image'&&o.texture.key?.startsWith('flight-hull-pilot')).destroyed);
 events.emit('shutdown');
 assert.equal(events.listenerCount('orbita:flight-impact'),0);
 assert.deepEqual(tweenCalls,['add','resume','pause','remove']);
 assert.ok(objects.every(o=>o.destroyed));
});

test('every waiting core is drawn, and cores aboard show as one stack with their number',()=>{
 const {renderer,objects}=fixture(true),v=view();v.playableCells=true;
 const core=(x,carried)=>({slot:'A',life:x,x,y:60,carried});
 v.own=v.state.pilots.pilot;v.own.progress={cores:[core(50,false),core(90,false),core(1,true),core(2,true),core(3,true)]};
 renderer.draw(v);
 const shown=()=>objects.filter(o=>o.type==='image'&&o.texture.key==='orbita-core-pulse'&&o.visible).map(o=>o.pos);
 assert.deepEqual(shown(),[[50,60],[90,60],[130,179]]);
 assert.ok(objects.some(o=>o.text==='×3'&&o.visible));
 v.own.progress.cores=[];renderer.draw(v);assert.deepEqual(shown(),[]);
});

test('dropped cores reuse their sprites and disappear when taken',()=>{
 const {renderer,objects,events}=fixture(),v=view();
 const shown=()=>objects.filter(o=>o.text===''&&o.texture.key==='orbita-core-pulse'&&o.visible).map(o=>o.pos);
 v.state.loot=[{x:10,y:20},{x:30,y:40}];renderer.draw(v);
 assert.deepEqual(shown(),[[10,20],[30,40]]);
 const count=objects.length;
 v.state.loot=[{x:50,y:60}];renderer.draw(v);
 assert.deepEqual(shown(),[[50,60]]);assert.equal(objects.length,count);
 events.emit('shutdown');assert.ok(objects.every(o=>o.destroyed));
});

test('reduced motion skips particles and pickup tween, but still draws the world',()=>{
 const {renderer,objects,bursts,tweenCalls}=fixture(true);
 const v=view();v.state.cores=[{x:50,y:60}];
 v.state.shots=[{seq:1,slot:'a',x:100,y:150,x2:210,y2:180,until:1200,blocked:true}];
 renderer.draw(v);
 assert.deepEqual(tweenCalls,[]);assert.deepEqual(bursts,[]);
 assert.ok(!objects.some(o=>o.type==='particles'));
 assert.ok(objects.some(o=>o.texture.key==='orbita-core-pulse'&&o.visible));
});
