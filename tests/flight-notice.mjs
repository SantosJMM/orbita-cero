import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFlightNotice} from '../dist/ui/flight-notice.mjs';

function harness(){
 let t=0,id=0;const timers=new Map(),changes=[];
 const notice=createFlightNotice({clock:()=>t,onChange:change=>changes.push(change),
  schedule:(fn,delay)=>{timers.set(++id,{fn,at:t+delay});return id;},cancel:key=>timers.delete(key)});
 return {notice,changes,advance(delta){
  const aim=t+delta;
  for(;;){
   const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
   if(!next||next[1].at>aim)break;
   const [key,{fn,at}]=next;t=at;timers.delete(key);fn();
  }
  t=aim;
 }};
}
test('notice expires after three seconds without any game frames',()=>{
 const {notice,changes,advance}=harness();
 assert.equal(notice.show('Destino marcado'),true);
 advance(2999);assert.equal(changes.at(-1).visible,true);
 advance(1);assert.deepEqual(changes.at(-1),{line:'Destino marcado',visible:false});
});
test('new notices replace the current one and restart the deadline',()=>{
 const {notice,changes,advance}=harness();
 notice.show('Destino marcado');advance(2500);notice.show('Blanco fijado');advance(500);
 assert.deepEqual(changes.at(-1),{line:'Blanco fijado',visible:true});
 advance(2500);assert.deepEqual(changes.at(-1),{line:'Blanco fijado',visible:false});
});
test('continuous identical warning cannot stick around; quiet interval permits it again',()=>{
 const {notice,changes,advance}=harness();
 notice.show('Fuera de alcance');
 for(let n=0;n<40;n++){advance(100);assert.equal(notice.show('Fuera de alcance'),false);}
 assert.equal(changes.length,2);assert.equal(changes.at(-1).visible,false);
 advance(1000);assert.ok(notice.show('Fuera de alcance'));
 assert.equal(changes.at(-1).visible,true);
 notice.clear();advance(3000);
 assert.equal(changes.at(-1).visible,false);assert.equal(changes.length,4);
});
