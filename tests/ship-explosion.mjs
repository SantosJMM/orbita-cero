import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {destructionHistory,shipExplosions,preloadDestruction,EXPLOSION_ANIM,EXPLOSION_SHEET} from '../dist/render/ship-explosion.mjs';

test('one destruction per visible life: no effect for repeats, late join, or withdrawal',()=>{
 const events=[],tracker=destructionHistory((...v)=>events.push(v)),pos={x:22,y:39};
 tracker.enter(3);
 const observe=(id,hp,life,retired=false)=>tracker.observe(id,{hp,life,retired},pos,'scout');
 observe('ghost',0,1); observe('ghost',20,1);observe('ghost',0,1);
 observe('retreat',20,1);observe('retreat',0,1,true);
 observe('scout',80,3);observe('scout',0,3);observe('scout',0,3);
 observe('scout',33,3);observe('scout',0,3);
 observe('scout',80,4);observe('scout',0,3);observe('scout',0,4);
 assert.deepEqual(events,[[22,39,'scout'],[22,39,'scout']]);
 tracker.enter(4);observe('scout',0,4);
 assert.equal(events.length,2);
});

test('Phaser Sprite uses the whole one-shot animation, reuses finished objects and caps bursts',()=>{
 const made=[],anims=new Map();
 const scene={textures:{exists:k=>k===EXPLOSION_SHEET},anims:{
  exists:k=>anims.has(k),create:cfg=>anims.set(cfg.key,cfg),
  generateFrameNumbers:(key,{start,end})=>Array.from({length:end-start+1},(_,i)=>({key,frame:start+i})),
 },add:{sprite(x,y,key,frame){
  const seen=new EventEmitter();
  const sprite={key,frame,
   setDepth(){return this;},setVisible(v){this.visible=v;return this;},
   setPosition(x,y){this.pos=[x,y];return this;},setScale(n){this.scale=n;return this;},
   on(n,f){seen.on(n,f);return this;},play(name){this.animation=name;return this;},
   finish(){seen.emit('animationcomplete',{key:this.animation});},destroy(){this.cleaned=true;},
  };made.push(sprite);return sprite;
 }}};
 const fx=shipExplosions(scene,false),cfg=anims.get(EXPLOSION_ANIM);
 assert.equal(cfg.frames.length,12);assert.equal(cfg.repeat,0);assert.equal(cfg.frameRate,24);
 fx.play(5,15,'scout');assert.equal(made[0].scale,.86);
 made[0].finish();assert.equal(made[0].visible,false);
 fx.play(20,40,'guard');assert.equal(made.length,1);assert.deepEqual(made[0].pos,[20,40]);
 for(let i=0;i<40;i++)fx.play(i,i,'guard');
 assert.equal(made.length,8);
 fx.destroy();assert.ok(made.every(x=>x.cleaned));
 shipExplosions(scene,true).play(1,1,'pilot');assert.equal(made.length,8);
});

test('the sprite sheet has exactly twelve transparent frames',async()=>{
 let arg;preloadDestruction({spritesheet:(...a)=>arg=a});
 assert.equal(arg[0],EXPLOSION_SHEET);
 const data=await readFile(new URL(arg[1]));
 assert.equal(data.readUInt32BE(16),6*arg[2].frameWidth);
 assert.equal(data.readUInt32BE(20),2*arg[2].frameHeight);
 assert.equal(arg[2].endFrame,11);assert.equal(data[25],6);
});
