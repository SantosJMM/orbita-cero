import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ShipView} from '../dist/render/ship-view.mjs';
import {fitFields,impactShip,newFit,readFit,resetFit,SHIELD_FLASH_MS,stepFit} from '../dist/cells/ships/loadout.mjs';
import {resolveAim} from '../dist/cells/pve/domain/behaviors/shared.mjs';

const ship=()=>({x:1090,y:995,a:Math.PI/2,hp:100,life:1,x2:1160,fit:newFit({profile:'vigia',weapon:'laser'})});
const point={x:1080,y:820};

test('PvE reports the real shooter bearing only for an absorbed impact; legacy fits still decode',()=>{
 const p=ship(),legacy=fitFields(p.fit);
 assert.equal(legacy.fit.shieldBearing,undefined);
 const d={...point,aim:{x:p.x,y:p.y,id:'p',life:1,at:1000}};
 resolveAim({d,base:'A',spec:{damage:10,cadence:1900},live:[['p',p]],t:1000,onBeam(){}},['p',p]);
 assert.equal(p.hp,100);
 assert.equal(p.fit.shield,30);
 const bearing=Math.atan2(point.y-p.y,point.x-p.x);
 assert.equal(p.fit.shieldBearing,bearing);
 assert.equal(readFit(JSON.parse(JSON.stringify(p.fit))).shieldBearing,bearing);
 assert.equal(readFit({...p.fit,shieldBearing:99}).shieldBearing,undefined);
 stepFit(p,(SHIELD_FLASH_MS+1)/1000);
 assert.equal(Object.hasOwn(p.fit,'shieldBearing'),false);
 assert.equal(p.fit.shield,30);
 resetFit(p);
 assert.equal(p.fit.shield,40);
 assert.equal(p.fit.shieldBearing,undefined);
});

function fixture(){
 const obj=()=>new Proxy({},{get(o,key){
  if(key in o)return o[key];
  return (...args)=>{o[key.slice(3).toLowerCase()]=args[0];return o.proxy;};
 }});
 const object=()=>{const o=obj();o.proxy=o;return o;};
 const scene={textures:{exists:()=>true},add:{image:object,circle:object,container(x,y,children){
  const o=object();o.children=children;return o;
 }}};
 return {scene,body:object()};
}

test('the mounted Phaser shield lights on the correct world side even when the last charge is lost',()=>{
 const {scene,body}=fixture(),p=ship(),v=new ShipView(scene,{body,exhaust:'flame',color:0xffffff});
 assert.ok(v.root.children.includes(body));
 v.draw(0,p,p);
 assert.equal(v.shield.visible,true);assert.equal(v.arc.visible,false);
 impactShip(p,40,1000,{x:p.x-40,y:p.y});
 v.draw(1000,p,p);
 assert.equal(p.hp,100);assert.equal(p.fit.shield,0);
 assert.equal(v.shield.visible,false);assert.equal(v.arc.visible,true);
 assert.equal(v.root.rotation+v.arc.rotation,Math.PI);
 stepFit(p,.24);v.draw(1240,p,p);
 assert.equal(v.arc.visible,false);
 stepFit(p,4);v.draw(5240,p,p);
 assert.ok(p.fit.shield>0);assert.equal(v.shield.visible,true);
});

test('a legacy flash uses a nondirectional ring, and a dead ship hides the whole container',()=>{
 const {scene,body}=fixture(),p=ship(),v=new ShipView(scene,{body,exhaust:'flame',color:0xffffff,reducedMotion:true});
 impactShip(p,10,1000);
 v.draw(1000,p,p);
 assert.equal(v.bloom.visible,true);assert.equal(v.arc.visible,false);
 p.hp=0;v.draw(1001,p,p);
 assert.equal(v.root.visible,false);
});
