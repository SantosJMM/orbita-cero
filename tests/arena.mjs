import assert from 'node:assert/strict';
import {fresh,join,action,tick,leave,obstruction,ROCKS,DOCK,DRONE,DRONE_RETURN,DRONE_FIRE_RANGE,HOLD,aboard} from '../dist/sim.js';
const test=(name,fn)=>{fn();console.log('OK:',name);};
function pair(){
 const s=fresh();join(s,'azul',1000);join(s,'ambar',1000);return s;
}
function fire(s,id,target,t){
 action(s,id,{kind:'target',target},t);action(s,id,{kind:'fire'},t);
}
function killDrone(){
 const s=pair();
 Object.assign(s.pilots.azul,{x:690,y:295});
 Object.assign(s.pilots.ambar,{x:950,y:295});
 for(let i=0;i<4;i++)for(const id of Object.keys(s.pilots))fire(s,id,DRONE,1500+i*600);
 return s;
}
test('sala con dos plazas, duelo y reaparición independientes',()=>{
 const s=pair();join(s,'visitante',1000);
 assert.deepEqual(Object.keys(s.pilots),['azul','ambar']);
 Object.assign(s.pilots.azul,{x:500,y:660});Object.assign(s.pilots.ambar,{x:1080,y:660});
 fire(s,'azul','ambar',1500);assert.equal(s.pilots.ambar.hp,100);
 action(s,'azul',{kind:'move',x:705,y:660},1500);
 for(let i=0;i<40;i++)tick(s,.05,1500+i*50);
 assert.ok(s.pilots.azul.x>697);
 for(let i=0;i<5;i++){
  const t=3600+i*600;
  fire(s,'azul','ambar',t);fire(s,'azul','ambar',t+1);
  assert.equal(s.pilots.ambar.hp,80-i*20);
 }
 assert.equal(s.score.a,1);assert.equal(s.deliveries,0);
 action(s,'ambar',{kind:'respawn'},7300);assert.equal(s.pilots.ambar.hp,0);
 action(s,'ambar',{kind:'respawn'},8100);assert.equal(s.pilots.ambar.hp,100);
 tick(s,.05,20000);assert.equal(Object.keys(s.pilots).length,0);
});
test('dron toma represalias contra el piloto más cercano',()=>{
 const s=pair();
 Object.assign(s.pilots.azul,{x:680,y:295});
 Object.assign(s.pilots.ambar,{x:990,y:295});
 tick(s,.05,1400);
 assert.equal(s.pilots.azul.hp,92);assert.equal(s.pilots.ambar.hp,100);
});
test('ambos pilotos debilitan al dron; el núcleo se recoge y se entrega una sola vez',()=>{
 const s=killDrone();
 assert.equal(s.drone.hp,0);assert.equal(s.droneKills,1);assert.ok(s.cores[0]);
 assert.equal(s.deliveries,0);assert.deepEqual(s.score,{a:0,b:0});
 // A drone that is due back only at the end leaves the delivery undisturbed.
 s.drone.back=10500;
 Object.assign(s.pilots.azul,{x:s.cores[0].x,y:s.cores[0].y});
 tick(s,.05,8050);assert.equal(s.cores[0].carrier,'azul');
 action(s,'azul',{kind:'move',x:DOCK.x,y:DOCK.y},8100);
 tick(s,.1,8110);assert.ok(Math.abs(s.pilots.azul.y-(295+27.65))<.01);
 for(let i=0;i<40;i++)tick(s,.05,8150+i*50);
 assert.equal(s.deliveries,1);assert.deepEqual(s.cores,[]);
 const back=s.drone.back;assert.equal(back,10500);
 tick(s,.05,back-1);assert.equal(s.drone.hp,0);
 tick(s,.05,back);assert.equal(s.drone.hp,160);
 assert.equal(s.deliveries,1);assert.equal(s.droneKills,1);
});
test('el dron vuelve sin esperar a la entrega y cada derribo suelta su propio núcleo',()=>{
 for(const carried of [false,true]){
  const s=killDrone(),core=s.cores[0],back=s.drone.back;
  assert.equal(back-core.dropped,DRONE_RETURN);
  for(const p of Object.values(s.pilots))Object.assign(p,{x:100,y:900});
  if(carried)core.carrier='azul';
  tick(s,.05,back-1);assert.equal(s.drone.hp,0);
  tick(s,.05,back);assert.equal(s.drone.hp,160);assert.equal(s.cores[0],core);
  Object.assign(s.pilots.ambar,{x:s.drone.x-150,y:s.drone.y,cool:0});s.drone.hp=20;
  fire(s,'ambar',DRONE,back+50);
  assert.equal(s.drone.hp,0);assert.equal(s.droneKills,2);
  assert.equal(s.cores.length,2);
  assert.equal(s.cores[0],core);assert.equal(core.carrier,carried?'azul':null);assert.equal(s.cores[1].carrier,null);
  assert.equal(s.drone.back,back+50+DRONE_RETURN);
 }
});
test('una nave lleva hasta ocho núcleos, frena poco a poco, los vende juntos y los suelta todos',()=>{
 const load=n=>{
  const s=pair(),p=s.pilots.azul;s.drone.hp=0;s.drone.back=Infinity;
  Object.assign(s.pilots.ambar,{x:100,y:900});Object.assign(p,{x:300,y:900,cool:0});
  for(let i=0;i<n;i++)s.cores.push({x:300,y:900,carrier:null,dropped:1000,expires:60000});
  tick(s,.05,2000);return {s,p};
 };
 const speed=n=>{const {s,p}=load(n);action(s,'azul',{kind:'move',x:900,y:900},2010);tick(s,.1,2020);return Math.round((p.x-300)*10);};
 assert.equal(speed(0),290);assert.equal(speed(4),236);assert.equal(speed(8),182);
 const {s,p}=load(9);
 assert.equal(aboard(s,'azul'),HOLD);assert.equal(s.cores.filter(c=>!c.carrier).length,1);
 Object.assign(p,{x:DOCK.x,y:DOCK.y});tick(s,.05,2100);
 assert.equal(s.deliveries,HOLD);assert.equal(s.pilotStats.a.deliveries,HOLD);assert.equal(s.cores.length,1);
 const lost=load(3);leave(lost.s,'azul',2200);
 assert.equal(lost.s.cores.length,3);assert.ok(lost.s.cores.every(c=>!c.carrier));
 assert.equal(new Set(lost.s.cores.map(c=>c.x+':'+c.y)).size,3);
});
test('derribar al dron no cuenta como rescate: muerte o salida sueltan el núcleo',()=>{
 const s=killDrone();
 Object.assign(s.pilots.azul,{x:s.cores[0].x,y:s.cores[0].y,hp:20});
 tick(s,.05,4000);assert.equal(s.cores[0].carrier,'azul');
 fire(s,'ambar','azul',4100);
 assert.equal(s.pilots.azul.hp,0);assert.equal(s.cores[0].carrier,null);assert.equal(s.deliveries,0);
 Object.assign(s.pilots.ambar,{x:s.cores[0].x,y:s.cores[0].y});
 tick(s,.05,4500);assert.equal(s.cores[0].carrier,'ambar');
 leave(s,'ambar',4600);
 assert.equal(s.cores[0].carrier,null);assert.equal(s.cores[0].dropped,4600);
 const expires=s.cores[0].expires;tick(s,.05,expires);
 assert.deepEqual(s.cores,[]);assert.equal(s.lastEvent.type,'lost');
 assert.equal(s.deliveries,0);
});
test('los asteroides bloquean láser y movimiento; el área segura repara y protege',()=>{
 const s=pair(),r=ROCKS[0];
 const a=s.pilots.azul,b=s.pilots.ambar;
 Object.assign(a,{x:r.x-r.r-35,y:r.y});
 Object.assign(b,{x:r.x+r.r+35,y:r.y});
 assert.ok(obstruction(a,b));
 fire(s,'azul','ambar',1700);assert.equal(b.hp,100);assert.equal(s.shots.at(-1).blocked,true);
 action(s,'azul',{kind:'move',x:b.x,y:b.y},1700);
 for(let i=0;i<20;i++)tick(s,.05,1700+i*50);
 assert.ok(a.x<r.x-r.r);
 Object.assign(a,{x:DOCK.x,y:DOCK.y,hp:77,x2:null,y2:null});
 Object.assign(b,{x:DOCK.x+220,y:DOCK.y});
 fire(s,'ambar','azul',3000);assert.equal(a.hp,77);
 tick(s,.1,3100);assert.ok(a.hp>77);
});
test('rumbo fijo y dirección sostenida tienen finales distintos',()=>{
 const s=pair(),p=s.pilots.azul;
 action(s,'azul',{kind:'move',x:250,y:595},1100);
 for(let i=0;i<35;i++)tick(s,.05,1150+i*50);
 assert.ok(Math.abs(p.x-250)<2);
 assert.equal(p.x2,null);
 action(s,'azul',{kind:'steer',x:250,y:920},2950);
 tick(s,.05,3000);assert.ok(p.y>595);
 action(s,'azul',{kind:'steer',x:460,y:595},3055);
 const x=p.x;tick(s,.05,3100);assert.ok(p.x>x);
 action(s,'azul',{kind:'stop'},3120);
 const y=p.y,x2=p.x;tick(s,.05,3170);assert.equal(p.y,y);assert.equal(p.x,x2);
 action(s,'azul',{kind:'steer',x:200,y:500},3220);
 tick(s,.05,3820);assert.equal(p.x,x2);assert.equal(p.y,y);
 assert.equal(p.steerUntil,0);
});
test('el piloto automático rodea un asteroide y entrega la carga',()=>{
 const s=pair(),p=s.pilots.azul;
 Object.assign(p,{x:644,y:841});
 s.drone.hp=0;s.drone.back=Infinity;
 s.cores=[{x:p.x,y:p.y,carrier:'azul',dropped:1000,expires:60000}];
 assert.ok(obstruction(p,DOCK));
 action(s,'azul',{kind:'dock'},1100);
 assert.ok(p.route.length>1);
 let movedAside=false;
 for(let t=1150;t<=12000&&p.dockStatus!=='arrived';t+=50){
  tick(s,.05,t);
  for(const r of ROCKS)assert.ok(Math.hypot(p.x-r.x,p.y-r.y)>r.r+11);
  movedAside ||= Math.abs((DOCK.x-644)*(p.y-841)-(DOCK.y-841)*(p.x-644))>1800;
 }
 assert.ok(movedAside);assert.equal(p.dockStatus,'arrived');
 assert.ok(Math.hypot(p.x-DOCK.x,p.y-DOCK.y)<2);
 assert.equal(s.deliveries,1);
});
test('ruta directa si está despejada; vuelo manual cancela el automático',()=>{
 const s=pair(),p=s.pilots.azul;
 action(s,'azul',{kind:'dock'},1100);
 assert.deepEqual(p.route,[{x:DOCK.x,y:DOCK.y}]);
 action(s,'azul',{kind:'move',x:300,y:600},1150);
 assert.equal(p.route,null);assert.equal(p.dockStatus,null);assert.equal(p.x2,300);
 action(s,'azul',{kind:'dock'},1200);
 action(s,'azul',{kind:'steer',x:350,y:700},1250);
 assert.equal(p.route,null);assert.equal(p.y2,700);
});
test('corredor seguro desde posiciones de toda la arena',()=>{
 for(let y=40;y<1050;y+=91)for(let x=40;x<1610;x+=87){
  if(ROCKS.some(r=>Math.hypot(x-r.x,y-r.y)<=r.r+11))continue;
  const s=fresh();join(s,'azul',1000);
  const p=s.pilots.azul;Object.assign(p,{x,y});
  s.drone.hp=0;s.drone.back=Infinity;
  action(s,'azul',{kind:'dock'},1050);assert.ok(p.route,`sin ruta desde ${x}, ${y}`);
  for(let t=1100;t<13000&&p.dockStatus!=='arrived';t+=50)tick(s,.05,t);
  assert.equal(p.dockStatus,'arrived',`no llegó desde ${x}, ${y}`);
 }
});
test('derribar al dron libera la mira de ambos pilotos y no vuelve al reaparecer',()=>{
 const s=pair(),a=s.pilots.azul,b=s.pilots.ambar,oldLife=s.drone.life;
 Object.assign(a,{x:690,y:295});Object.assign(b,{x:950,y:295});
 for(const id of ['azul','ambar'])action(s,id,{kind:'target',target:DRONE,life:oldLife},1200);
 assert.equal(a.target,DRONE);assert.equal(b.target,DRONE);
 for(let i=0;i<8;i++)action(s,'azul',{kind:'fire',target:DRONE,life:oldLife},1400+i*550);
 assert.equal(s.drone.hp,0);assert.equal(a.target,null);assert.equal(b.target,null);
 assert.equal(a.targetLife,null);assert.equal(b.targetLife,null);
 const t=s.drone.back;tick(s,.05,t);
 assert.notEqual(s.drone.life,oldLife);
 action(s,'ambar',{kind:'target',target:DRONE,life:oldLife},t+10);
 action(s,'ambar',{kind:'fire',target:DRONE,life:oldLife},t+20);
 assert.equal(b.target,null);assert.equal(s.drone.hp,160);
 action(s,'ambar',{kind:'target',target:DRONE,life:s.drone.life},t+30);
 action(s,'ambar',{kind:'fire',target:DRONE,life:s.drone.life},t+40);
 assert.equal(s.drone.hp,140);
});
test('límite exacto del alcance dibujado del dron',()=>{
 const freshPilot=delta=>{
  const s=fresh();join(s,'azul',1000);
  Object.assign(s.pilots.azul,{x:s.drone.x,y:s.drone.y-DRONE_FIRE_RANGE-delta});
  // Place the pair well within map boundaries and away from the safe zone.
  s.drone.y=500;s.pilots.azul.y=s.drone.y-DRONE_FIRE_RANGE-delta;
  return s;
 };
 const outside=freshPilot(1);
 tick(outside,0,2000);assert.equal(outside.pilots.azul.hp,100);
 const edge=freshPilot(0);
 tick(edge,0,2000);assert.equal(edge.pilots.azul.hp,92);
 const crossing=freshPilot(1);
 tick(crossing,.05,2000);assert.equal(crossing.pilots.azul.hp,92);
});
test('el dron empieza a perseguir justo dentro del anillo ámbar, sin disparar',async()=>{
 const {DRONE_DETECT_RANGE}=await import('../dist/sim.js');
 for(const [delta,detected] of [[0,false],[-1,true],[1,false]]){
  const s=fresh();join(s,'azul',1000);
  const p=s.pilots.azul,d=s.drone,initial=d.y;
  p.x=d.x;p.y=initial+DRONE_DETECT_RANGE+delta;
  tick(s,.05,1600);
  assert.equal(d.y>initial,detected);
  assert.equal(p.hp,100);
 }
 assert.ok(DRONE_DETECT_RANGE>DRONE_FIRE_RANGE);
});
test('un impacto entre 405 y 430 activa persecución, no amplía el disparo',()=>{
 const s=fresh();join(s,'azul',1000);
 const p=s.pilots.azul,d=s.drone;
 Object.assign(p,{x:d.x-417,y:d.y});
 const initial=d.x;
 tick(s,.05,1450);
 assert.equal(d.tracking,null);assert.equal(d.x,initial);
 fire(s,'azul',DRONE,1500);
 assert.equal(d.hp,140);assert.equal(d.alert.id,'azul');
 tick(s,.05,1550);
 assert.equal(d.tracking,'azul');assert.ok(d.x<initial);
 assert.ok(Math.hypot(d.x-p.x,d.y-p.y)>DRONE_FIRE_RANGE);assert.equal(p.hp,100);
 for(let t=1600;t<3000;t+=50)tick(s,.05,t);
 assert.ok(p.hp<100);
});
test('un láser bloqueado no alerta; un atacante que sale de alcance se olvida',()=>{
 const s=fresh();join(s,'azul',1000);
 const p=s.pilots.azul,d=s.drone;
 Object.assign(d,{x:970,y:350});
 Object.assign(p,{x:1390,y:350});
 fire(s,'azul',DRONE,1500);
 tick(s,.05,1550);
 assert.equal(d.hp,160);assert.equal(d.alert,null);
 assert.equal(d.tracking,null);
 assert.ok(s.shots.some(b=>b.blocked));
 Object.assign(d,{x:820,y:295});Object.assign(p,{x:403,y:295});
 fire(s,'azul',DRONE,2100);assert.equal(d.hp,140);
 const expiry=d.alert.until;
 Object.assign(p,{x:34,y:295});
 tick(s,.05,expiry-1);assert.equal(d.tracking,'azul');
 tick(s,.05,expiry);assert.equal(d.tracking,null);assert.equal(d.alert,null);
});
test('el dron rodea el obstáculo sin que sus tiros atraviesen la roca',()=>{
 const s=fresh();join(s,'azul',1000);
 const p=s.pilots.azul,d=s.drone;
 Object.assign(d,{x:650,y:365});
 Object.assign(p,{x:375,y:365});
 assert.ok(obstruction(d,p));
 tick(s,.05,1500);assert.equal(p.hp,100);
 let detour=false;
 for(let t=1550;t<5100;t+=50){
  tick(s,.05,t);detour ||= Math.abs(d.y-365)>40;
  for(const r of ROCKS)assert.ok(Math.hypot(d.x-r.x,d.y-r.y)>r.r+11);
 }
 assert.ok(detour);assert.ok(p.hp<100);
});
