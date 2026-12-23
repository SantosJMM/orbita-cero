import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ids,mountView} from '../dist/ui/reactive-view.mjs';
import {projectFlightReadout} from '../dist/ui/flight-readout.mjs';
import {sectorOf} from '../dist/sectors.js';
import {LAB_SECTOR} from '../dist/lab-geometry.js';

test('view batches presentation writes, preserves control identity and skips unchanged fields',async()=>{
 let writes=0,text='Antes';
 const control={nodeType:1,isConnected:true,hidden:true,
  get textContent(){return text;},set textContent(next){writes++;text=next;},
  replaceWith(){assert.fail('must not replace a button');},
 };
 const view=mountView({getElementById:()=>control},{text:ids('play'),hidden:ids('play')});
 view.model.text.play='Intermedio';view.model.text.play='Entrar';
 view.model.hidden.play=false;
 assert.equal(control.textContent,'Antes');assert.equal(view.model.hidden.play,false);
 await Promise.resolve();
 assert.equal(control.textContent,'Entrar');assert.equal(control.hidden,false);assert.equal(writes,1);
 view.patch({text:{play:'Entrar'},hidden:{play:false}});
 await Promise.resolve();
 assert.equal(writes,1);
});

function input(extra={}){
 return {
  state:{score:{a:2,b:1},drone:{hp:160},droneKills:2,deliveries:1,selfStats:{droneKills:1}},
  own:{hp:78,x:450.4,y:312.6,dockStatus:'routing',routeKind:'waypoint',route:[{},{}]},
  sector:sectorOf(1),id:'self',launch:{lab:false},now:1000,ownCallsign:'Piloto Azul',
  host:true,dflt:'Consejo local',localMission:'Entregar núcleo',...extra,
 };
}

test('flight HUD projects movement, personal and shared counters, and leaves a pinned hint alone',()=>{
 const p=projectFlightReadout(input({hintPinned:true}));
 assert.equal(p.text.navigation,'Rumbo al destino · 2 tramos');
 assert.equal(p.text.position,'Pos. 450, 313');
 assert.equal(p.value.hp,78);
 assert.equal(p.text.myDroneKills,'1');assert.equal(p.text.droneScore,'2');
 assert.equal(p.disabled.dock,false);assert.equal(p.disabled.respawn,true);
 assert.equal(Object.hasOwn(p.text,'hint'),false);
});

test('Celdas HUD hides a missing target, enables fire on selection and distinguishes hostile territory',()=>{
 const opts={playableCells:true,nativeCells:true,preferredEnemyAlive:true};
 const none=projectFlightReadout(input(opts));
 assert.equal(none.hidden.distanceReadout,true);
 assert.equal(none.disabled.fire,true);assert.equal(none.disabled.lockdrone,false);
 const drone={hp:80,kind:'scout',range:120,detect:450,mode:'scan'};
 const locked=projectFlightReadout(input({...opts,targetId:'npc',observedDrone:drone,
  measurement:{zone:'detect',text:'310 u'},autoTarget:'npc'}));
 assert.equal(locked.disabled.fire,false);assert.equal(locked.hidden.laserStatus,false);
 assert.equal(locked.parentHidden.detectRadius,true);
 assert.equal(locked.text.droneAwareness,'Escaneando: interrumpe la señal');
 assert.equal(locked.text.droneDistance,'310 u');
});

test('station shop is discoverable in playable Celdas, with the reason it cannot be used yet',()=>{
 const sector=sectorOf(LAB_SECTOR);
 const at={x:sector.dock.x,y:sector.dock.y};
 const own={hp:100,fit:{},progress:{delivered:0},...at};
 const opts={playableCells:true,nativeCells:true,own,sector,state:{...input().state,sector:sector.id}};
 const hud=(over={})=>projectFlightReadout(input({...opts,...over}));
 const far={...own,x:50,y:50,progress:{delivered:1}};
 const dockedWithCredit={...own,progress:{delivered:1}};
 assert.equal(hud().hidden.flightEconomy,false);
 assert.equal(hud().text.buyShield,'Reforzar escudo · 50 cr.');
 assert.equal(hud().disabled.buyShield,true);
 assert.equal(hud().text.buyWeapon,'Potenciar arma · 100 cr.');
 assert.equal(hud().disabled.buyWeapon,true);
 assert.match(hud().text.weaponShopHint,/Faltan 100 cr/);
 assert.match(hud().text.shieldShopHint,/Entrega un núcleo/);
 assert.equal(hud({own:far}).disabled.buyShield,true);
 assert.match(hud({own:far}).text.shieldShopHint,/Pulsa Estación/);
 assert.equal(hud({own:dockedWithCredit}).disabled.buyShield,false);
 assert.equal(hud({own:dockedWithCredit}).disabled.buyWeapon,true);
 assert.equal(hud({own:{...dockedWithCredit,progress:{delivered:2}}}).disabled.buyWeapon,false);
 const amplified=hud({own:{...dockedWithCredit,fit:{profile:'vigia',weapon:'laser',weaponModule:'amplifier'},progress:{delivered:2}}});
 assert.equal(amplified.disabled.buyWeapon,true);
 assert.match(amplified.text.weaponShopHint,/25 de daño/);
 assert.equal(amplified.disabled.buyShield,true);
 const fitted=hud({own:{...dockedWithCredit,fit:{shieldModule:'reinforced'}}});
 assert.equal(fitted.disabled.buyShield,true);
 assert.equal(fitted.text.buyShield,'Escudo reforzado equipado');
 assert.equal(hud({own:{...dockedWithCredit,hp:0}}).disabled.buyShield,true);
 assert.equal(hud({playableCells:false}).hidden.flightEconomy,true);
});
