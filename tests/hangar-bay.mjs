import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bayView,shipGauges} from '../dist/ui/hangar-bay.mjs';

const values=gauges=>gauges.map(g=>g.value);
test('a new pilot sees the first ship and the price of the others',()=>{
 const v=bayView(null);
 assert.equal(v.name,'Vigía I');assert.equal(v.money,'0 cr.');assert.equal(v.sold,'0 núcleos vendidos');
 assert.deepEqual(values(v.gauges),['100','40','8','Normal']);
 assert.deepEqual(v.fleet.map(s=>s.note),['En uso','5.000 cr.','12.000 cr.']);
 assert.deepEqual(v.modules.map(m=>m.text),['Sin mejoras','Sin mejoras']);
});
test('a career sets the ship, balance and modules, and other ships can be compared',()=>{
 const me={ship:'saeta',ships:['saeta'],credits:1390,delivered:1,shield:2,weapon:3};
 const v=bayView(me);
 assert.equal(v.id,'saeta');assert.equal(v.money,'1.390 cr.');assert.equal(v.sold,'1 núcleo vendido');
 assert.deepEqual(values(v.gauges),['80','80','6','+20 %']);
 assert.deepEqual(v.fleet.map(s=>s.note),['Tuya','En uso','12.000 cr.']);
 assert.match(bayView(me,'vigia').role,/Es tuya/);assert.match(bayView(me,'bastion').role,/Se compra/);
 assert.ok(shipGauges('bastion',3).every(g=>g.part>0&&g.part<=1));
});
test('an unknown ship falls back to the first one',()=>assert.equal(bayView({ship:'constructor',credits:0,delivered:0}).id,'vigia'));
test('the hangar uses the same drawings as the ship sources',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url));
 for(const [copy,source] of [['vigia.png','vigia-i-painted.png'],['saeta.svg','saeta.svg'],['bastion.svg','bastion.svg']])
  assert.ok(read('dist/art/hangar/'+copy).equals(read('art/ships/'+source)),copy);
});
