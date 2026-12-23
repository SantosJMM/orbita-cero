import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canAccessStation,mayPurchase,projectStationShop,mountStationShop} from '../dist/ui/station-shop.mjs';
import {newFit,REINFORCED_SHIELD,WEAPON_AMPLIFIER} from '../dist/cells/ships/loadout.mjs';
import {purchaseModule} from '../dist/cells/ships/economy.mjs';
import {sectorOf} from '../dist/sectors.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';

const {x,y,r}=sectorOf(LAB_SECTOR).dock;
const pilot=(progress=2)=>({x,y,hp:100,fit:newFit({profile:'vigia',weapon:'laser'}),progress:{delivered:progress}});
const context=(own=pilot(),other={})=>({playableCells:true,own,sector:LAB_SECTOR,demo:{run:true,leaseOK:true,side:'A',solo:{side:'A'},ready:false},...other});

test('station access requires a live ship inside the base and a valid simulation lease',()=>{
 const yes=context();
 assert.equal(canAccessStation(yes),true);
 for(const no of [
  context(pilot(),{playableCells:false}),context(pilot(),{sector:1}),
  context({...pilot(),x:x+r+1}),context({...pilot(),hp:0}),context({...pilot(),fit:null}),
  context(pilot(),{demo:{run:false,leaseOK:true,side:'A',solo:{side:'A'}}}),
  context(pilot(),{demo:{run:true,leaseOK:false,side:'A',solo:{side:'A'}}}),
  context(pilot(),{demo:{run:true,leaseOK:true,side:'B',solo:{side:'A'},ready:false}}),
 ]){
  assert.equal(canAccessStation(no),false);
  assert.equal(mayPurchase(no,REINFORCED_SHIELD),false);
  assert.equal(projectStationShop(no).disabled.openStationShop,true);
 }
 assert.ok(canAccessStation(context(pilot(),{demo:{run:true,leaseOK:true,side:'B',solo:{side:'A'},ready:true}})));
 assert.ok(canAccessStation(context({...pilot(),x:x+r})));
});

test('independent products show actual prices, owned modules, authoritative balance, and affordability',()=>{
 const view=own=>projectStationShop(context(own));
 const empty=pilot(0),one=pilot(1),two=pilot(2);
 assert.equal(view(empty).disabled.openStationShop,false,'zero credit does not block browsing');
 assert.equal(view(empty).disabled.buyShield,true);
 assert.match(view(empty).text.shieldShopHint,/Entrega un núcleo/);
 assert.equal(view(one).disabled.buyShield,false);
 assert.equal(view(one).disabled.buyWeapon,true);
 assert.equal(view(two).disabled.buyWeapon,false);
 assert.equal(view(two).text.shieldPrice,'50 cr.');
 assert.equal(view(two).text.weaponPrice,'100 cr.');
 assert.equal(view(two).text.shopBalance,'100 cr.');
 assert.ok(purchaseModule(two,WEAPON_AMPLIFIER));
 assert.equal(view(two).text.weaponBadge,'Equipado');
 assert.equal(view(two).text.shopBalance,'0 cr.');
 assert.equal(view(two).disabled.buyWeapon,true);
 assert.match(view(two).text.weaponShopHint,/25 de daño/);
 assert.ok(purchaseModule(one,REINFORCED_SHIELD));
 assert.equal(view(one).text.buyShield,'Escudo reforzado equipado');
 assert.equal(view(one).text.shieldBadge,'Equipado');
 assert.equal(view(one).disabled.buyShield,true);
 assert.equal(mayPurchase(context(pilot()),'radar'),false);
 assert.equal(mayPurchase(context(pilot()),'pulse'),false);
 assert.ok(projectStationShop(context(pilot()),REINFORCED_SHIELD).disabled.buyWeapon);
});

// Minimal DOM shape verifies the click gate and panel auto-close without
// creating a browser or mutating the simulation from the projection.
test('shop controller closes on leaving the base and sends only allowed purchases',async()=>{
 const elements=new Map(),mk=id=>({id,nodeType:1,isConnected:true,textContent:'',disabled:false,hidden:false,
  setAttribute(){},getAttribute(){return null;}});
 const getElementById=id=>{if(!elements.has(id))elements.set(id,mk(id));return elements.get(id)};
 const dialog=getElementById('stationShop');
 Object.assign(dialog,{open:false,showModal(){this.open=true;},close(){this.open=false;},querySelectorAll:()=>[]});
 let ctx=context(pilot()),forced=0,opened=0;
 const sent=[];
 const shop=mountStationShop({getElementById},{context:()=>ctx,onOpen:()=>opened++,onPurchase:m=>{sent.push(m);return true},onForcedClose:()=>forced++});
 getElementById('openStationShop').onclick();assert.equal(dialog.open,true);assert.equal(opened,1);
 getElementById('buyShield').onclick();getElementById('buyShield').onclick();assert.deepEqual(sent,[REINFORCED_SHIELD]);
 // Authoritative snapshot confirms installation, not the click.
 assert.equal(ctx.own.fit.shieldModule,undefined);
 assert.ok(purchaseModule(ctx.own,REINFORCED_SHIELD));shop.refresh();await Promise.resolve();
 assert.equal(getElementById('shopReceipt').textContent,'Escudo reforzado instalado.');
 ctx=context({...ctx.own,x:x+r+1});shop.refresh();assert.equal(dialog.open,false);assert.equal(forced,1);
 getElementById('openStationShop').onclick();getElementById('buyWeapon').onclick();assert.equal(dialog.open,false);assert.deepEqual(sent,[REINFORCED_SHIELD]);
});
