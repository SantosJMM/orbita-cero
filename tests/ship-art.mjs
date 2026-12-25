import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {artFor,preloadShipArt} from '../dist/render/ship-art.mjs';
import {SHIP_PROFILES} from '../dist/cells/ships/loadout.mjs';
import {enemyBrief,enemyProfiles} from '../dist/cells/pve/domain/profiles.mjs';

test('ship art maps all profiles and pilot liveries to transparent preloaded PNGs',async()=>{
 const files=new Map();preloadShipArt({image:(id,url)=>files.set(id,url)});
 const keys=[...['a','b','labA','labB'].map(s=>artFor('pilot',s,'vigia')),
  ...['saeta','bastion'].flatMap(p=>['a','b'].map(s=>artFor('pilot',s,p))),
  ...Object.keys(enemyProfiles).map(k=>artFor(k))];
 assert.equal(new Set(keys).size,11);assert.equal(files.size,11);
 for(const k of keys){
  const uri=new URL(files.get(k));assert.equal(uri.search,'?v=2');
  const b=await readFile(uri);
  assert.equal(b.subarray(1,4).toString(),'PNG');
  assert.equal(b.readUInt32BE(16),128);
  assert.equal(b.readUInt32BE(20),128);
  assert.equal(b[25],6); // RGBA, not an opaque card
 }
 assert.equal(artFor('drone'),artFor('guard'));
});
test('the profile data expresses distinct, authoritative mechanics',()=>{
 const {scout,guard,interceptor}=enemyProfiles;
 assert.equal(SHIP_PROFILES.vigia.weaponSlots,1);
 assert.ok(guard.maxHP>interceptor.maxHP&&interceptor.speed>scout.speed);
 assert.ok(scout.mobile&&scout.scanMs>0&&scout.retreatFraction===.25);
 assert.ok(interceptor.searchMs>scout.scanMs);
 for(const p of [scout,guard,interceptor])assert.ok(enemyBrief(p.kind).includes(String(p.damage)+' daño'));
});
