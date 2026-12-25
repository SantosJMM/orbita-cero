import {test} from 'node:test';
import assert from 'node:assert/strict';
import {career,fixture,pilot} from './careers-fixture.mjs';
import {careerLine,placeLine} from '../dist/ui/ranking-view.mjs';

test('the ranking sorts by points, marks the reader and keeps identifiers private',async()=>{
 const {db,post,enter,save,ranking}=fixture(),ana=pilot('Ana'),beto=pilot('Beto'),carla=pilot('Carla');
 assert.deepEqual(await ranking(),{top:[],me:null});
 const a=await enter(ana);
 assert.equal((await post('/api/ranking',{id:ana.career.id,key:'x'})).status,400);
 const crew=[];
 for(const p of [beto,carla]){
  const seat=await enter(p,a.id,a.invite,'join');crew.push(seat);
  assert.equal((await a.call('admission-decision',{target:seat.pilot,approve:true})).code,200);
 }
 const state=(earned,pvp)=>({claim:1,state:career({earned,kills:4,delivered:4},pvp)});
 await save(a,1,{[a.pilot]:state(200,{kills:5,deaths:2,bounties:1}),[crew[0].pilot]:state(350,{kills:3,deaths:4,bounties:3}),[crew[1].pilot]:state(200,{kills:0,deaths:2,bounties:0})});
 const seen=await ranking(ana);
 assert.deepEqual(seen.top,[
  {place:1,name:'Beto',points:3,kills:3,deaths:4,self:false},
  {place:2,name:'Ana',points:1,kills:5,deaths:2,self:true},
 ]);
 assert.deepEqual(seen.me,{place:2,name:'Ana',points:1,kills:5,deaths:2,credits:200,delivered:4,shield:0,weapon:0,ship:'vigia',ships:[]});
 assert.equal((await ranking(carla)).me.place,null);
 assert.ok(!JSON.stringify(seen).includes(ana.career.id)&&!JSON.stringify(seen).includes(beto.career.id));
 // Outside the visible list, the pilot still learns their place.
 const add=db.prepare("INSERT INTO cell_careers(id,key_hash,name,claimed,updated,points,kills) VALUES(?,'','P',0,0,9,9)");
 for(let i=0;i<25;i++)add.run(crypto.randomUUID());
 const low=await ranking(ana);
 assert.equal(low.top.length,20);assert.equal(low.me.place,27);assert.match(placeLine(low),/puesto 27 con 1 punto\./);
 assert.equal(careerLine(seen.me),'Nave Vigía I · 200 cr. · 4 núcleos vendidos · Escudo básico · Arma básica');
});
