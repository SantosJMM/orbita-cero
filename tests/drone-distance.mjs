import assert from 'node:assert/strict';
import {test} from 'node:test';
import {droneDistance} from '../dist/drone-distance.js';

test('centres determine distance; the indicator respects both exact thresholds',()=>{
 const player={x:0,y:0,hp:100};
 const measure=(x,y=0)=>droneDistance(player,{x,y,hp:160});
 assert.equal(measure(3,4).units,5);
 assert.equal(measure(405).zone,'outside');
 assert.equal(measure(404.999).zone,'detect');
 assert.equal(measure(285.001).zone,'detect');
 assert.equal(measure(285).zone,'fire');
 assert.equal(measure(285).text,'285.00 u');
});
test('there is no line to the wreck or from a dead or missing pilot',()=>{
 const player={x:0,y:0,hp:100},drone={x:100,y:100,hp:160};
 assert.equal(droneDistance(player,{...drone,hp:0}),null);
 assert.equal(droneDistance({...player,hp:0},drone),null);
 assert.equal(droneDistance(undefined,drone),null);
});

test('canvas range line and label are drawn only while the drone is the live target',async()=>{
 const {paintDistance}=await import('../dist/phaser-arena.js');
 let lines=0,dots=0;
 const g={
  lineStyle(){return this;},lineBetween(){lines++;},
  fillStyle(){return this;},fillCircle(){dots++;},
 };
 const label={visible:false,text:'',style:{},setVisible(v){this.visible=v;},
  setPosition(){},setText(v){this.text=v;},setColor(c){this.style.color=c;}};
 const readout={zone:null,next:0};
 const pilot={x:0,y:0,hp:100},drone={x:100,y:100,hp:160};
 const v={id:'pilot',motion:{pilot,drone},measurement:droneDistance(pilot,drone),ts:10};
 paintDistance(g,{...v,target:null},label,readout);
 assert.deepEqual([lines,dots,label.visible],[0,0,false]);
 paintDistance(g,{...v,target:'drone'},label,readout);
 assert.deepEqual([lines,dots,label.visible],[2,2,true]);
 assert.equal(label.text,'141.42 u');
 paintDistance(g,{...v,target:'another-pilot'},label,readout);
 assert.deepEqual([lines,dots,label.visible,readout.zone],[2,2,false,null]);
 paintDistance(g,{...v,target:'drone',measurement:null},label,readout);
 assert.deepEqual([lines,dots,label.visible],[2,2,false]);
});
