import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settleOpacity} from '../dist/scene-motion.js';

const nextTurn=()=>new Promise(r=>setImmediate(r));
const style=()=>({opacity:'1'});
test('an absent or completed transition does not delay the scene',async()=>{
 await settleOpacity({getAnimations:()=>[{transitionProperty:'opacity',playState:'finished'}]},{style});
 await settleOpacity({}, {style});
});
test('a scene waits for opacity, but not for ambient animation',async()=>{
 let finish,switched=false;
 const opacity={transitionProperty:'opacity',playState:'running',finished:new Promise(r=>{finish=r;})};
 const beacon={animationName:'beacon',playState:'running',finished:new Promise(()=>{})};
 const pending=settleOpacity({getAnimations:()=>[opacity,beacon]},{style}).then(()=>{switched=true;});
 await nextTurn();assert.equal(switched,false);
 finish();await pending;assert.equal(switched,true);
});
test('a cancelled transition or a suspended animation cannot trap the pilot',async()=>{
 const elem={getAnimations:()=>[{transitionProperty:'opacity',finished:Promise.reject(new Error('cancelled'))}]};
 await settleOpacity(elem,{style});
 const stuck={getAnimations:()=>[{transitionProperty:'opacity',finished:new Promise(()=>{})}]};
 await settleOpacity(stuck,{style,deadline:5});
});
