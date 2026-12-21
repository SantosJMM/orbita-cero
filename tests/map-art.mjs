import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mapPaint,asteroidStyle,preloadMapArt} from '../dist/render/map-art.mjs';
import {sectorOf} from '../dist/sectors.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';

test('all four terrain textures preload as transparent PNGs',async()=>{
 const images=new Map();preloadMapArt({image:(key,url)=>images.set(key,url)});
 assert.equal(images.size,4);
 for(const path of images.values()){
  const data=await readFile(new URL(path));
  assert.equal(data.subarray(1,4).toString(),'PNG');
  assert.equal(data.readUInt32BE(16),192);assert.equal(data.readUInt32BE(20),192);assert.equal(data[25],6);
 }
});
test('rock design is deterministic and stays attached to the original obstacle',()=>{
 for(const id of [1,2,LAB_SECTOR]){
  const sector=sectorOf(id),before=structuredClone(sector);
  const painted=sector.rocks.map((rock,i)=>asteroidStyle(rock,i,id));
  assert.equal(new Set(painted.map(a=>a.key)).size,3);
  assert.deepEqual(painted,sector.rocks.map((rock,i)=>asteroidStyle(rock,i,id)));
  for(const [i,r] of sector.rocks.entries())assert.equal(painted[i].size,2.10*r.r);
  assert.deepEqual(sector,before);
 }
});
test('terrain art does not alter sector state, and invisible sectors stop dock tweening',()=>{
 const objects=[],events=[];
 function stub(x,y,key){
  const o={x,y,key,vis:true};
  for(const fn of ['setDisplaySize','setRotation','setDepth','setTint','setStrokeStyle'])o[fn]=()=>o;
  o.setVisible=v=>{o.vis=v;return o;};objects.push(o);return o;
 }
 const scene={textures:{exists:()=>true},add:{image:stub,circle:stub},
  tweens:{add(config){assert.equal(config.targets.length,4);return {resume(){events.push('resume');},pause(){events.push('pause');}}}}};
 const s=sectorOf(LAB_SECTOR),before=structuredClone(s),art=mapPaint(scene,s,{reducedMotion:false});
 assert.ok(art.station());assert.ok(art.asteroid(s.rocks[0],0));
 assert.equal(objects.length,6);assert.deepEqual([objects[0].x,objects[0].y],[s.dock.x,s.dock.y]);
 assert.deepEqual([objects[5].x,objects[5].y],[s.rocks[0].x,s.rocks[0].y]);
 art.setVisible(true);art.setVisible(true);art.setVisible(false);
 assert.deepEqual(events,['resume','pause']);assert.ok(objects.every(o=>!o.vis));
 assert.deepEqual(s,before);
});
