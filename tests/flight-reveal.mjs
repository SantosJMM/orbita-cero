import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flightReveal} from '../dist/flight-reveal.js';

test('embedded entry reveals only a painted frame containing the real pilot',()=>{
 let opened=0;
 const gate=flightReveal({needsEntry:true,show(){opened++;}});
 assert.equal(gate.frame(true),false,'the lobby decision has not resolved');
 gate.resolveEntry();
 assert.equal(gate.frame(false),false,'no placeholder world for a waiting guest');
 assert.equal(gate.frame(true),true);
 assert.equal(gate.frame(true),false,'recovery does not replay the intro');
 assert.equal(opened,1);
});
test('an explicit entry error reveals working recovery controls without a ship',()=>{
 let opened=0;
 const gate=flightReveal({needsEntry:true,show(){opened++;}});
 gate.resolveEntry({blocked:true});
 assert.equal(gate.frame(false),true);assert.equal(opened,1);
});
test('a flight without a lobby does not wait for a lobby request',()=>{
 const gate=flightReveal({show(){}});
 assert.equal(gate.frame(false),false);assert.equal(gate.frame(true),true);
});

test('parent can distinguish a playable reveal from a blocked launch',()=>{
 const events=[];
 for(const blocked of [false,true]){
  const gate=flightReveal({needsEntry:true,show(result){events.push(result);}});
  gate.resolveEntry({blocked});
  assert.equal(gate.frame(!blocked),true);
 }
 assert.deepEqual(events,[{blocked:false},{blocked:true}]);
});
