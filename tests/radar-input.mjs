import test from 'node:test';
import assert from 'node:assert/strict';
import {bindRadarInput} from '../dist/radar-input.js';

function setup(){
 class Surface extends EventTarget {
  rect={left:310,top:80,width:160,height:90};
  captured=new Set();
  getBoundingClientRect(){return this.rect;}
  setPointerCapture(id){this.captured.add(id);}
  hasPointerCapture(id){return this.captured.has(id);}
  releasePointerCapture(id){this.captured.delete(id);}
  emit(type,props={}){
   this.dispatchEvent(Object.assign(new Event(type),{
    pointerType:'touch',isPrimary:true,pointerId:4,button:0,clientX:350,clientY:125,...props
   }));
  }
 }
 const el=new Surface(),points=[];
 const status={enabled:true,touches:0};
 const cancel=bindRadarInput(el,{onWaypoint:point=>points.push(point),onTouch:()=>status.touches++,canUse:()=>status.enabled});
 return {el,points,status,cancel};
}

test('tap on the radar itself routes once, independently of the canvas or a compatibility click',()=>{
 const {el,points,status}=setup();
 el.emit('pointerdown');
 assert.equal(points.length,0);
 assert.equal(el.hasPointerCapture(4),true);
 el.emit('pointerup');
 el.emit('click');
 assert.deepEqual(points,[{x:.25,y:.5}]);
 assert.equal(status.touches,1);
 assert.equal(el.hasPointerCapture(4),false);
});

test('mouse uses the same coordinates and ignores right-click',()=>{
 const {el,points,status}=setup();
 el.emit('pointerdown',{pointerType:'mouse',button:2});el.emit('pointerup',{pointerType:'mouse',button:2});
 el.emit('pointerdown',{pointerType:'mouse'});el.emit('pointerup',{pointerType:'mouse'});
 assert.deepEqual(points,[{x:.25,y:.5}]);assert.equal(status.touches,0);
});

test('ignores drag, cancellation, lost capture, secondary pointer and release outside',()=>{
 const {el,points,cancel}=setup();
 el.emit('pointerdown');el.emit('pointermove',{clientX:400});el.emit('pointerup');
 el.emit('pointerdown');el.emit('pointercancel');el.emit('pointerup');
 el.emit('pointerdown');el.emit('lostpointercapture');el.emit('pointerup');
 el.emit('pointerdown',{isPrimary:false});el.emit('pointerup',{isPrimary:false});
 el.emit('pointerdown',{clientX:312});el.emit('pointerup',{clientX:308});
 el.emit('pointerdown');cancel();el.emit('pointerup');
 assert.deepEqual(points,[]);
});

test('reads current layout and checks gameplay state again at release',()=>{
 const {el,points,status}=setup();
 el.emit('pointerdown');status.enabled=false;el.emit('pointerup');
 status.enabled=true;el.rect={left:325,top:80,width:100,height:90};
 el.emit('pointerdown');el.emit('pointerup');
 assert.deepEqual(points,[{x:.25,y:.5}]);
});
