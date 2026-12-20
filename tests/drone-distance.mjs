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
