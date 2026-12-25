import {ShipView} from './ship-view.mjs?v=106';
import {destructionHistory,shipExplosions} from './ship-explosion.mjs?v=1';
import {artFor} from './ship-art.mjs?v=106';
import {cargoOf,waitingOf} from '../cells/ships/economy.mjs?v=106';
import {enemyProfiles} from '../cells/pve/domain/profiles.mjs?v=106';
import {DEFAULT_SHIP,SHIP_PROFILES,shieldCapacity} from '../cells/ships/loadout.mjs?v=106';
import {DRONE,DRONE_HP,clamp} from '../sim.js?v=106';
import {C,FIGHTER,DRONE_HULL,font,bake,disk,polygon} from './phaser-shapes.js?v=1';

export const droneColor={scout:0xffa34d,interceptor:0xff826d};
const modeLabel={retreat:'RETIRADA',scan:'ESCANEANDO',investigate:'INVESTIGANDO',withdraw:'VUELVE A BASE'};
const interceptorHull=[[30,0],[-14,20],[-7,5],[-19,0],[-7,-5],[-14,-20]];
const IMPACT='orbita:flight-impact';
const CORE_PULSE='orbita-core-pulse';
const EXHAUST='orbita-exhaust';
const PARTICLE='orbita-impact-dot';

function texture(scene,key,w,h,paint){
 if(scene.textures.exists(key))return key;
 const g=scene.add.graphics();
 paint(g,w/2,h/2);
 bake(scene,g,key,w,h);
 return key;
}

function bodyTexture(scene,kind,color,hurt){
 const isPilot=kind==='pilot',scout=kind==='scout',key='flight-hull-'+kind+'-'+color+'-'+Number(hurt);
 return texture(scene,key,72,64,(g,x,y)=>{
  if(isPilot){
   polygon(g,x,y,FIGHTER,hurt?0xfff5d2:color,0,1,0xd9f4ff);
   polygon(g,x,y,[[27,0],[-14,18],[-9,6],[-22,8],[-12,0]],0x0c3059,0,.29);
   polygon(g,x,y,[[15,0],[2,-4],[-3,0],[2,4]],0x102d49);
  }else{
   polygon(g,x,y,kind==='interceptor'?interceptorHull:DRONE_HULL,hurt?0xffe2e8:color,0,scout?.78:1,scout?0xffcd8a:0xffa1ad);
   polygon(g,x,y,[[9,0],[-9,-8],[-15,0],[-9,8]],0x35102c);
  }
 });
}

function ring(scene,r,color,width=1,alpha=1){
 return scene.add.circle(0,0,r).setStrokeStyle(width,color,alpha).setDepth(2).setVisible(false);
}

function bar(scene,w,h,color,depth=3){
 return scene.add.rectangle(0,0,w,h,color).setDepth(depth).setVisible(false);
}

function segment(object,a,b,alpha,width=1){
 const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
 object.setVisible(length>0).setPosition(a.x+dx/2,a.y+dy/2)
  .setRotation(Math.atan2(dy,dx)).setScale(length,width).setAlpha(alpha);
}

function vehicle(scene,kind,color,art,fillTintMode,reducedMotion){
 const isPilot=kind==='pilot';
 const isModel=scene.textures.exists(art);
 const normal=isModel?art:bodyTexture(scene,kind,color,false);
 const hurt=isModel?art:bodyTexture(scene,kind,color,true);
 const body=scene.add.image(0,0,normal).setDepth(3).setVisible(false);
 if(isModel)body.setDisplaySize(72,72);
 let flashing=false;
 const glow=scene.add.circle(0,0,isPilot?23:26,color,.10).setDepth(2).setVisible(false);
 const target=ring(scene,isPilot?32:39,color,2,.92);
 const own=isPilot?ring(scene,31,0xe7f6ff,1,.42):null;
 const shipView=isPilot?new ShipView(scene,{body,exhaust:EXHAUST,color,reducedMotion}):null;
 const shieldBar=isPilot?bar(scene,50,2,0x73aaff).setOrigin(0,.5):null;
 const authority=isPilot?ring(scene,34,0xffdc90,2,.95):null;
 const wreck=isPilot?ring(scene,25,0xcb6b52,2,.38):null;
 const bg=bar(scene,50,4,0x0b172b).setAlpha(.92);
 const hp=bar(scene,50,4,color).setOrigin(0,.5);
 const label=scene.add.text(0,0,'',isPilot?font:{...font,color:'#ffd5df'}).setOrigin(.5,0).setDepth(4).setVisible(false);
 const aim=kind!=='pilot'?{line:bar(scene,1,2,0xffc06b,1),mark:ring(scene,21,0xffc06b,2,.85)}:null;
 const scan=kind==='scout'?{line:bar(scene,1,1,0xffd279,1),mark:ring(scene,29,0xffd279,2,.75)}:null;
 function draw(v,key,p,pos){
  if(!pos)return;
  const alive=p.hp>0,{x,y}=pos,angle=pos.a??p.a;
  if(shipView){body.setVisible(true);shipView.draw(v.now,p,pos);}
  else body.setVisible(alive).setPosition(x,y).setRotation(angle);
  const wanted=p.hurt>v.now?hurt:normal;
  if(body.texture.key!==wanted)body.setTexture(wanted);
  if(isModel&&(p.hurt>v.now)!==flashing){
   flashing=p.hurt>v.now;
   if(flashing){
    body.setTint(0xffdab8);
    if(fillTintMode!=null)body.setTintMode(fillTintMode);
   }else body.clearTint();
  }
  glow.setVisible(alive).setPosition(x,y);
  target.setVisible(alive&&key===v.target).setPosition(x,y);
  own?.setVisible(alive&&key===v.id).setPosition(x,y);
  if(shieldBar){
   const fit=p.fit,active=Boolean(alive&&fit?.shield>0);
   shieldBar.setVisible(active).setPosition(x-25,y-46).setScale(fit?clamp(fit.shield/shieldCapacity(fit),0,1):0,1);
  }
  authority?.setVisible(alive&&key===v.demo?.authority).setPosition(x,y);
  wreck?.setVisible(!alive).setPosition(x,y);
  bg.setVisible(alive).setPosition(x,y-40);
  hp.setVisible(alive).setPosition(x-25,y-40).setScale(clamp(p.hp/(isPilot?SHIP_PROFILES[p.fit?.profile??DEFAULT_SHIP].hull:p.maxHP??DRONE_HP),0,1),1);
  const name=isPilot?(v.playableCells?v.demo?.roles?.[key]?.label??'Piloto':
   v.demo?.roles?.[key]?.label??(key===v.id?(v.demo?'AZUL · AUTO':'TÚ'):p.slot==='a'?'AZUL':'ÁMBAR')):
   key===DRONE?'DRON HOSTIL':(enemyProfiles[p.kind]?.name.toUpperCase()??'DRON')+(p.kind==='scout'?' '+key.slice(6):'')+' · '+p.cell+
    (modeLabel[p.mode]?' · '+modeLabel[p.mode]:'');
  if(label.text!==name)label.setText(name);
  label.setVisible(alive).setPosition(x,y+(isPilot?(v.demo?.roles?.[key]?.cell?-65:40):34));
  const aimed=Boolean(alive&&p.aim&&p.aim.at>=v.now);
  if(aim){
   aim.mark.setVisible(aimed);
   if(aimed){aim.mark.setPosition(p.aim.x,p.aim.y);segment(aim.line,pos,p.aim,.65);}
   else aim.line.setVisible(false);
  }
  if(scan){
   const active=Boolean(alive&&p.scan&&p.scan.at>=v.now);
   scan.mark.setVisible(active);
   if(active){
    const progress=clamp(1-(p.scan.at-v.now)/enemyProfiles.scout.scanMs,0,1);
    scan.mark.setPosition(x,y).setScale(1+progress*20/29);
    segment(scan.line,pos,p.scan,.35);
   }else scan.line.setVisible(false);
  }
 }
 return {kind,color,art,draw,destroy(){
  shipView?.destroy();
  for(const object of [shipView?null:body,glow,target,own,shieldBar,authority,wreck,bg,hp,label,aim?.line,aim?.mark,scan?.line,scan?.mark])object?.destroy();
 }};
}

// A pilot's own core on the map, or the stack beside the ship carrying them.
function coreObject(scene,reducedMotion){
 const image=scene.add.image(0,0,CORE_PULSE).setDepth(3).setVisible(false);
 const outline=ring(scene,34,C.core,1.5,.65);
 const label=scene.add.text(0,0,'NÚCLEO',{...font,color:'#bfffe6',fontStyle:'bold'}).setOrigin(.5,0).setDepth(4).setVisible(false);
 const pulse=reducedMotion?null:scene.tweens.add({targets:[image,outline],scaleX:1.14,scaleY:1.14,duration:620,ease:'Sine.inOut',yoyo:true,repeat:-1,paused:true});
 let present=false;
 const show=on=>{if(present!==on){present=on;if(on)pulse?.resume();else pulse?.pause();}};
 return {draw({x,y,stack=0}){
  show(true);
  const text=stack?'×'+stack:'NÚCLEO';
  if(label.text!==text)label.setText(text);
  image.setVisible(true).setPosition(x,y);outline.setVisible(!stack).setPosition(x,y);
  label.setVisible(stack!==1).setPosition(x+(stack?22:0),y+(stack?-8:49));
 },hide(){show(false);for(const o of [image,outline,label])o.setVisible(false);},destroy(){pulse?.remove();image.destroy();outline.destroy();label.destroy();}};
}

function visibleCores(v){
 const loose=v.playableCells?waitingOf(v.own):(v.state.cores??[]).filter(c=>!c.carrier);
 const stacks=v.playableCells?{[v.id]:cargoOf(v.own).length}:{};
 if(!v.playableCells)for(const c of v.state.cores??[])if(c.carrier)stacks[c.carrier]=(stacks[c.carrier]??0)+1;
 return [...loose,...Object.entries(stacks).filter(([id,stack])=>stack&&v.motion[id])
  .map(([id,stack])=>({x:v.motion[id].x+30,y:v.motion[id].y+29,stack}))];
}

function lootObject(scene){
 const image=scene.add.image(0,0,CORE_PULSE).setDepth(3).setVisible(false);
 const outline=ring(scene,34,C.core,1.5,.65);
 const label=scene.add.text(0,0,'NÚCLEO SUELTO',{...font,color:'#bfffe6',fontStyle:'bold'}).setOrigin(.5,0).setDepth(4).setVisible(false);
 const parts=[image,outline,label];
 return {draw({x,y}){
  for(const o of parts)o.setVisible(true);
  image.setPosition(x,y);outline.setPosition(x,y);label.setPosition(x,y+49);
 },hide(){for(const o of parts)o.setVisible(false);},destroy(){for(const o of parts)o.destroy();}};
}

function beamObject(scene){
 const glow=bar(scene,1,10,0xffffff,5),body=bar(scene,1,5,0xffffff,5),shine=bar(scene,1,1.6,0xf3fbff,5);
 const mark=ring(scene,10,0xfff5c2,2).setDepth(5);
 return {draw(b,now){
  const a=clamp((b.until-now)/170,.12,1),end={x:b.x2,y:b.y2},heavy=b.kind==='heavy',color=heavy?0xffd288:C[b.slot]??C.drone;
  glow.setFillStyle(color);body.setFillStyle(color);
  segment(glow,b,end,a*.19,heavy?1.65:1);segment(body,b,end,a,heavy?1.65:1);segment(shine,b,end,a,heavy?1.65:1);
  mark.setVisible(Boolean(b.blocked)).setPosition(end.x,end.y).setAlpha(a);
 },hide(){for(const o of [glow,body,shine,mark])o.setVisible(false);},
 destroy(){for(const o of [glow,body,shine,mark])o.destroy();}};
}

// Presentation only. This consumes the read-only view and calls no gameplay
// command, even when a remote snapshot is repeated or changes simulators.
export function flightObjects(scene,{reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false,fillTintMode}={}){
 texture(scene,EXHAUST,36,18,(g,x,y)=>polygon(g,x,y,[[12,-5],[-16,0],[12,5]],0xffffff,0,.72));
 texture(scene,CORE_PULSE,48,48,(g,x,y)=>{
  disk(g,x,y,20,C.core,.12);polygon(g,x,y,[[0,-11],[8,0],[0,11],[-8,0]],C.core);
 });
 texture(scene,PARTICLE,10,10,(g,x,y)=>disk(g,x,y,3,0xffe4b7,.95));
 const objects=new Map(),beamPool=[],lootPool=[],corePool=[],impacts=new Map();
 const sparks=reducedMotion?null:scene.add.particles(0,0,PARTICLE,{
  emitting:false,maxParticles:64,speed:{min:42,max:125},lifespan:{min:170,max:380},
  scale:{start:.95,end:0},alpha:{start:1,end:0},blendMode:'ADD',
 }).setDepth(6);
 const explosions=shipExplosions(scene,reducedMotion);
 const deaths=destructionHistory((x,y,kind)=>{
  explosions.play(x,y,kind);
  scene.events.emit(IMPACT,{x,y,count:12});
 });
 const impact=({x,y,count})=>sparks?.explode(count,x,y);
 scene.events.on(IMPACT,impact);
 function ensure(mapKey,kind,color,art){
  let object=objects.get(mapKey);
  if(object&&(object.kind!==kind||object.color!==color||object.art!==art)){object.destroy();object=null;}
  if(!object){object=vehicle(scene,kind,color,art,fillTintMode,reducedMotion);objects.set(mapKey,object);}
  return object;
 }
 function draw(v){
  const active=new Set();
  deaths.enter(v.sector?.id??v.state.sector??null);
  for(const [id,p] of Object.entries(v.state.pilots)){
   const key='pilot:'+id;deaths.observe(key,p,v.motion[id],'pilot');active.add(key);ensure(key,'pilot',C[p.slot]??C.a,artFor('pilot',p.slot,p.fit?.profile)).draw(v,id,p,v.motion[id]);
  }
  const defaultDrone=v.state.drone;
  if(defaultDrone){
   deaths.observe(DRONE,defaultDrone,v.motion[DRONE],'guard');active.add(DRONE);ensure(DRONE,'drone',C.drone,artFor('guard')).draw(v,DRONE,defaultDrone,v.motion[DRONE]);
  }
  for(const [id,d] of Object.entries(v.state.enemies??{})){
   deaths.observe(id,d,v.motion[id],d.kind);active.add(id);ensure(id,d.kind??'drone',droneColor[d.kind]??C.drone,artFor(d.kind)).draw(v,id,d,v.motion[id]);
  }
  for(const [key,object] of objects)if(!active.has(key)){object.destroy();objects.delete(key);}
  const cores=visibleCores(v);
  cores.forEach((item,i)=>(corePool[i]??=coreObject(scene,reducedMotion)).draw(item));
  for(let i=cores.length;i<corePool.length;i++)corePool[i].hide();
  const loot=v.state.loot??[];
  loot.forEach((item,i)=>(lootPool[i]??=lootObject(scene)).draw(item));
  for(let i=loot.length;i<lootPool.length;i++)lootPool[i].hide();
  let count=0;
  for(const [key,expiry] of impacts)if(expiry<v.now)impacts.delete(key);
  for(const b of v.state.shots){
   if(!(b.until>v.now))continue;
   if(!beamPool[count])beamPool[count]=beamObject(scene);
   beamPool[count++].draw(b,v.now);
   const key=b.seq==null?[b.slot,b.x,b.y,b.x2,b.y2,b.until].join(':'):[b.slot,b.seq,b.x,b.y,b.x2,b.y2].join(':');
   if(!impacts.has(key)){
    impacts.set(key,b.until+750);
    // A visible beam ending at an asteroid is a confirmed impact, unlike an
    // unobstructed beam ending at a telegraphed point a pilot might have dodged.
    if(b.blocked)scene.events.emit(IMPACT,{x:b.x2,y:b.y2,count:5});
   }
  }
  for(let i=count;i<beamPool.length;i++)beamPool[i].hide();
 }
 scene.events.once('shutdown',()=>{
  scene.events.off(IMPACT,impact);
  for(const o of objects.values())o.destroy();
  for(const o of [...beamPool,...lootPool,...corePool])o.destroy();
  sparks?.destroy();explosions.destroy();
  objects.clear();impacts.clear();
 });
 return {draw};
}
