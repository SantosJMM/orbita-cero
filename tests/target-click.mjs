import assert from 'node:assert/strict';
import {test} from 'node:test';
import {targetClick} from '../dist/target-click.js';

const click=(previous,count,selected,key='drone:0')=>targetClick(previous,{key,count},selected);
test('separate clicks toggle immediately',()=>{
 const one=click(null,1,false);
 assert.equal(one.kind,'lock');
 assert.equal(click(one.previous,1,true).kind,'clear');
});
test('a native double-click starts attack from either starting state',()=>{
 for(const initial of [true,false]){
  const one=click(null,1,initial);
  const two=click(one.previous,2,!initial);
  assert.equal(two.kind,'attack');
  assert.equal(click(two.previous,3,true).kind,'ignore');
 }
});
test('the same canvas click count does not link different targets or lifetimes',()=>{
 const one=click(null,1,false);
 assert.equal(click(one.previous,2,false,'pilot:1').kind,'lock');
 assert.equal(click(one.previous,2,false,'drone:1').kind,'lock');
 assert.equal(click(null,2,false).kind,'lock');
});
