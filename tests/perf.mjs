import assert from 'node:assert/strict';
import {test} from 'node:test';
import {performanceWindow} from '../dist/perf.js';
test('FPS, time per frame and snapshot rate count different work',()=>{
 const p=performanceWindow(0);
 for(let i=1;i<=60;i++)p.frame(i*1000/60,2);
 for(let i=0;i<20;i++)p.sync();
 assert.equal(p.read(999),null);
 const m=p.read(1000);
 assert.equal(m.fps,60);assert.equal(m.statesPerSecond,20);
 assert.ok(Math.abs(m.frameMs-1000/60)<1e-8);
 assert.equal(m.callbackMs,2);
 assert.ok(Math.abs(m.worstGapMs-1000/60)<1e-8);
 for(let i=1;i<=5;i++)p.frame(1000+i*200,3);
 const slow=p.read(2000);
 assert.equal(slow.fps,5);assert.equal(slow.worstGapMs,200);
 assert.equal(slow.statesPerSecond,0);
});
