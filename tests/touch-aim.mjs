import assert from 'node:assert/strict';
import {test} from 'node:test';
import {touchAim} from '../dist/touch-aim.js';
const press=(at,key='drone:1',extra={})=>({at,key,x:50,y:70,moved:false,...extra});
const up=(at,x=50,y=70)=>({at,x,y});
test('tap locks and a separated tap clears',()=>{
 const a=touchAim(null,press(0),up(100),false);
 assert.equal(a.kind,'lock');
 assert.equal(touchAim(a.previous,press(600),up(690),true).kind,'clear');
});
test('double tap attacks the same life and a third tap does not cancel it',()=>{
 const a=touchAim(null,press(0),up(100),false);
 const b=touchAim(a.previous,press(200),up(280),true);
 assert.equal(b.kind,'attack');
 assert.equal(touchAim(b.previous,press(440),up(500),true).kind,'ignore');
 assert.equal(touchAim(a.previous,press(200,'drone:2'),up(280),false).kind,'lock');
});
test('a drag, long press or distant second touch never fires an aimed shot',()=>{
 const a=touchAim(null,press(0),up(100),false);
 assert.deepEqual(touchAim(a.previous,press(175,'drone:1',{moved:true}),up(200),true),{kind:'ignore',previous:null});
 assert.equal(touchAim(a.previous,press(175),up(205,79),true).kind,'ignore');
 assert.equal(touchAim(a.previous,press(175),up(670),true).kind,'ignore');
 const distant=press(175,'drone:1',{x:105});
 assert.equal(touchAim(a.previous,distant,up(200,105),true).kind,'clear');
});
