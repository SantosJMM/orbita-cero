import {DRONE,RANGE,DRONE_HP,DRONE_FIRE_RANGE,DRONE_DETECT_RANGE,clamp} from './sim.js?v=waypoint1-v40';

import {sectorOf,SECTOR_IDS,sectorTitle} from './sectors.js?v=3-v40';

import {LAB_CELL,LAB_SECTOR} from './lab-geometry.js?v=2-v40';

const C={a:0x69e4ff,b:0xffad68,labA:0x80edbc,labB:0x9eafff,drone:0xff658b,core:0x7affcd};
const TAU=Math.PI*2;
const FIGHTER=[[27,0],[-14,-18],[-9,-6],[-22,-8],[-22,8],[-9,6],[-14,18]];
const DRONE_HULL=[[16,0],[-12,-22],[-26,-17],[-20,-4],[-12,0],[-20,4],[-26,17],[-12,22]];
const STAR_W=578,STAR_H=448;
const STARS=Array.from({length:72},(_,i)=>({x:((i*1579+73)%2671)/2671,y:((i*i*179+19)%2711)/2711,r:i%8===0?1.7:.7,l:(i%3+1)/3}));
const font={fontFamily:'system-ui, sans-serif',fontSize:'14px',color:'#dceaff',stroke:'#071120',strokeThickness:3};
const line=(g,x,y,x2,y2,color,width=1,alpha=1)=>g.lineStyle(width,color,alpha).lineBetween(x,y,x2,y2);
const ring=(g,x,y,r,color,width=1,alpha=1)=>g.lineStyle(width,color,alpha).strokeCircle(x,y,r);
const disk=(g,x,y,r,color,alpha=1)=>g.fillStyle(color,alpha).fillCircle(x,y,r);
function dashedRing(g,x,y,r,color,alpha=1,ratio=.63){
 const n=Math.ceil(TAU*r/19);
 g.lineStyle(1.8,color,alpha);
 for(let i=0;i<n;i++){
  const start=i*TAU/n;
  g.beginPath();g.arc(x,y,r,start,start+ratio*TAU/n);g.strokePath();
 }
}
function polygon(g,x,y,points,color,angle=0,alpha=1,stroke=null){
 const cos=Math.cos(angle),sin=Math.sin(angle);
 g.beginPath();
 points.forEach(([px,py],i)=>{
  const xx=x+px*cos-py*sin,yy=y+px*sin+py*cos;
  if(i===0)g.moveTo(xx,yy);else g.lineTo(xx,yy);
 });
 g.closePath();g.fillStyle(color,alpha).fillPath();
 if(stroke!==null)g.lineStyle(1.1,stroke,.85).strokePath();
}
// Rasterize only invariant geometry, once per scene. Moving overlays change
// position, not their path data; gameplay coordinates stay in world units.
function bake(scene,g,key,width,height){
 g.generateTexture(key,width,height);
 g.destroy();
}
function terrain(scene,sector){
 const g=scene.add.graphics(),violet=sector.id===2,{w:W,h:H}=sector;
 g.lineStyle(2,violet?0x655081:0x2d5672,.9).strokeRect(1,1,W-2,H-2);
 for(let x=0;x<W;x+=100)line(g,x,0,x,H,violet?0x583c73:0x294566,1,.24);
 for(let y=0;y<H;y+=100)line(g,0,y,W,y,violet?0x583c73:0x294566,1,.24);
 for(const [i,r] of sector.rocks.entries()){
  const points=Array.from({length:10},(_,j)=>{
   const a=j*Math.PI/5,q=r.r*(.8+.2*Math.sin((j+1)*(i+3)*1.11)**2);
   return[Math.cos(a)*q,Math.sin(a)*q];
  });
  polygon(g,r.x,r.y,points,violet?0x3a3056:0x28384e,0,.94,violet?0x9578b2:0x647a9b);
  polygon(g,r.x-r.r*.07,r.y-r.r*.10,points.map(([x,y])=>[x*.73,y*.73]),0x62728b,0,.16);
  for(let k=0;k<3;k++){
   const x=r.x+(k-1)*r.r*.31,y=r.y+Math.sin(k+i)*r.r*.33;
   disk(g,x,y,5+k*3,0x152239,.37);ring(g,x,y,5+k*3,0x8ba0bf,1,.22);
  }
 }
 const {x,y,r}=sector.dock;
 disk(g,x,y,r,0x5ceab2,.12);ring(g,x,y,r,0x6cf5be,2,.78);
 ring(g,x,y,164,0x23485a,2);ring(g,x,y,185,0x1b3249);
 for(let i=0;i<8;i++){
  const a=i*TAU/8;
  line(g,x+76*Math.cos(a),y+76*Math.sin(a),x+160*Math.cos(a),y+160*Math.sin(a),0x1d4760,4);
  polygon(g,x+125*Math.cos(a),y+125*Math.sin(a),[[-13,-7],[13,-7],[13,7],[-13,7]],0x294052,a);
 }
 disk(g,x,y,74,0x0a192b);ring(g,x,y,74,0x3e6882,5);ring(g,x,y,50,0x21415c,12);ring(g,x,y,23,0x6495ac,2);
 const gate=sector.gate;
 if(gate){
 disk(g,gate.x,gate.y,gate.r,sector.tint,.16);
 ring(g,gate.x,gate.y,gate.r-1,sector.tint,2,.9);
 ring(g,gate.x,gate.y,gate.r*.70,sector.tint,5,.55);
 dashedRing(g,gate.x,gate.y,gate.r+9,sector.tint,.85,.40);
 polygon(g,gate.x,gate.y,[[24,0],[-10,-14],[-4,0],[-10,14]],sector.tint,gate.to===2?0:Math.PI,.95);
 }
 const key='arena-terrain-'+sector.id;
 let ground=g;
 // Keep the large lab map as graphics: no 3200 px texture allocation on tablets.
 if(W<=2048&&H<=2048){
  bake(scene,g,key,W,H);
  ground=scene.add.image(0,0,key).setOrigin(0);
 }
 const dockLabel=scene.add.text(x,y+205,'ESTACIÓN '+String(sector.id).padStart(2,'0')+' · ÁREA SEGURA',{...font,color:'#a4bdd7'}).setOrigin(.5,0);
 const gateLabel=gate?scene.add.text(gate.x,gate.y+gate.r+16,'PORTAL · '+sectorTitle(gate.to).toUpperCase(),{...font,color:violet?'#eed3ff':'#abedff'}).setOrigin(.5,0):null;
 return visible=>{ground.setVisible(visible);dockLabel.setVisible(visible);gateLabel?.setVisible(visible);};
}

function starfield(scene){
 const g=scene.add.graphics();
 for(const s of STARS)g.fillStyle(0xc1dbff,s.l*.58).fillRect(s.x*STAR_W,s.y*STAR_H,s.r,s.r);
 bake(scene,g,'arena-stars',STAR_W,STAR_H);
 const {width,height}=scene.game.scale.gameSize;
 return scene.add.tileSprite(0,0,width,height,'arena-stars').setOrigin(0);
}
function droneRanges(scene){
 const g=scene.add.graphics(),center=DRONE_DETECT_RANGE+4;
 disk(g,center,center,DRONE_FIRE_RANGE,0xff658b,.045);
 dashedRing(g,center,center,DRONE_DETECT_RANGE,0xf4be65,.88,.33);
 dashedRing(g,center,center,DRONE_FIRE_RANGE,0xff7f9b,.90);
 bake(scene,g,'drone-ranges',2*center,2*center);
 return scene.add.image(0,0,'drone-ranges');
}
function route(g,from,legs,color){
 let {x,y}=from;
 for(const p of legs){
  const d=Math.hypot(p.x-x,p.y-y);
  for(let k=0;k<d;k+=16){
   const a=k/d,b=Math.min(d,k+8)/d;
   line(g,x+(p.x-x)*a,y+(p.y-y)*a,x+(p.x-x)*b,y+(p.y-y)*b,color,1.55,.8);
  }
  ring(g,p.x,p.y,7,color,1.5,.88);x=p.x;y=p.y;
 }
}
function waypointMarker(g,x,y,color=0x9ef4dd,size=8){
 ring(g,x,y,size,color,1.6,.9);
 line(g,x-size-4,y,x-size+2,y,color,1.35,.82);
 line(g,x+size-2,y,x+size+4,y,color,1.35,.82);
}
function health(g,x,y,hp,max,color){
 g.fillStyle(0x0b172b,.92).fillRect(x-25,y-42,50,4);
 g.fillStyle(color,1).fillRect(x-25,y-42,50*hp/max,4);
}
function ship(g,v,id,p){
 const {x,y,a}=v.motion[id],angle=a??p.a,color=C[p.slot];
 if(!p.hp){ring(g,x,y,25,0xcb6b52,2,.38);return;}
 if(id===v.target){ring(g,x,y,32,color,2,.92);line(g,x-42,y,x-31,y,color,2);line(g,x+31,y,x+42,y,color,2);}
 if(id===v.id)ring(g,x,y,31,0xe7f6ff,1,.42);
 if(id===v.demo?.authority)ring(g,x,y,34,0xffdc90,2,.95);
 if(p.x2!==null)polygon(g,x,y,[[-16,-6],[-38-Math.sin(v.now/36)*5,0],[-16,6]],color,angle,.58);
 disk(g,x,y,23,color,.10);
 polygon(g,x,y,FIGHTER,p.hurt>v.now?0xfff5d2:color,angle,1,0xd9f4ff);
 polygon(g,x,y,[[27,0],[-14,18],[-9,6],[-22,8],[-12,0]],0x0c3059,angle,.29);
 polygon(g,x,y,[[15,0],[2,-4],[-3,0],[2,4]],0x102d49,angle);
 health(g,x,y,p.hp,100,color);
}
export function paintDistance(g,v,label,readout){
 // The HUD can still show awareness/range, but the canvas line tracks only the selected drone.
 const key=v.playableCells?v.target:DRONE;
 const m=v.target===key&&v.motion[key]?v.measurement:null;
 label.setVisible(Boolean(m));
 if(!m){readout.zone=null;return;}
 const a=v.motion[v.id],b=v.motion[key];
 const color={outside:0xa0d8ff,detect:0xf4be65,fire:0xff7f9b}[m.zone];
 line(g,a.x,a.y,b.x,b.y,0x06101e,3,.7);
 line(g,a.x,a.y,b.x,b.y,color,1.45,.75);
 disk(g,a.x,a.y,2.3,color,.9);disk(g,b.x,b.y,2.3,color,.9);
 const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
 const side=dx>=0?1:-1;
 label.setPosition((a.x+b.x)/2+side*dy/d*14,(a.y+b.y)/2-side*dx/d*14);
 const textColor={outside:'#c9ecff',detect:'#f4cd89',fire:'#ff9cb0'}[m.zone];
 if(readout.zone!==m.zone||v.ts>=readout.next){
  readout.zone=m.zone;readout.next=v.ts+125;
  if(label.text!==m.text)label.setText(m.text);
  if(label.style.color!==textColor)label.setColor(textColor);
 }
}
const droneName={scout:'EXPLORADOR',guard:'GUARDIA',interceptor:'INTERCEPTOR'};
const droneColor={scout:0xffa34d,interceptor:0xc18bff};
function drone(g,v,key=DRONE,d=v.state.drone){
 const {x,y}=v.motion[key];
 if(!d.hp)return;
 const scout=d.kind==='scout',color=droneColor[d.kind]??C.drone;
 if(v.target===key)ring(g,x,y,39,color,2);
 if(d.aim&&d.aim.at>=v.now){
  line(g,x,y,d.aim.x,d.aim.y,0xffc06b,2,.65);
  ring(g,d.aim.x,d.aim.y,21,0xffc06b,2,.85);
 }
 if(d.scan&&d.scan.at>=v.now){
  const r=29+Math.max(0,1-(d.scan.at-v.now)/1450)*20;
  ring(g,x,y,r,0xffd279,2,.75);
  line(g,x,y,d.scan.x,d.scan.y,0xffd279,1,.35);
 }
 disk(g,x,y,26,color,.10);
 polygon(g,x,y,d.kind==='interceptor'?[[30,0],[-14,20],[-7,5],[-19,0],[-7,-5],[-14,-20]]:DRONE_HULL,d.hurt>v.now?0xffe2e8:color,d.a,scout?.78:1,scout?0xffcd8a:0xffa1ad);
 polygon(g,x,y,[[9,0],[-9,-8],[-15,0],[-9,8]],0x35102c,d.a);
 health(g,x,y,d.hp,d.maxHP??DRONE_HP,color);
}
function core(g,v,label){
 const c=v.state.core;
 label.setVisible(Boolean(c&&!c.carrier));
 if(!c)return;
 const carrier=c.carrier&&v.motion[c.carrier];
 const x=carrier?carrier.x+30:c.x,y=carrier?carrier.y+29:c.y,r=11+Math.sin(v.now/200)*2;
 disk(g,x,y,r*1.8,C.core,.12);
 polygon(g,x,y,[[0,-r],[r*.74,0],[0,r],[-r*.74,0]],C.core);
 if(!carrier){ring(g,x,y,34+Math.sin(v.now/200)*3,C.core,1.5,.65);label.setPosition(x,y+49);}
}
function shots(g,v){
 for(const b of v.state.shots){
  const a=clamp((b.until-v.now)/170,.12,1);
  line(g,b.x,b.y,b.x2,b.y2,C[b.slot],10,a*.19);
  line(g,b.x,b.y,b.x2,b.y2,C[b.slot],5,a);
  line(g,b.x,b.y,b.x2,b.y2,0xf3fbff,1.6,a);
  if(b.blocked)ring(g,b.x2,b.y2,10,0xfff5c2,2,a);
 }
}
function radar(g,v){
 g.clear();
 if(!v.radar)return;
 const {w,h,x,y}=v.radar,s=v.state,{dock,gate,rocks,tint,w:W,h:H}=v.sector;
 const sx=px=>x+px/W*w,sy=py=>y+py/H*h;
 g.fillStyle(0x0a1528,.93).fillRect(x,y,w,h);
 g.lineStyle(1,0x355370,1).strokeRect(x,y,w,h);
 ring(g,sx(dock.x),sy(dock.y),10,0x80ffd1,1,.8);
 if(gate)ring(g,sx(gate.x),sy(gate.y),5,tint,2,.95);
 if(v.inCellLab){
  line(g,sx(LAB_CELL.w),y,sx(LAB_CELL.w),y+h,0xffd38d,1,.66);
  line(g,x,sy(LAB_CELL.h),x+w,sy(LAB_CELL.h),0xffd38d,1,.66);
 }
 if(v.visibleView){
  const left=Math.max(0,v.camera.x-v.visibleView.w/2),top=Math.max(0,v.camera.y-v.visibleView.h/2);
  const right=Math.min(W,v.camera.x+v.visibleView.w/2),bottom=Math.min(H,v.camera.y+v.visibleView.h/2);
  g.lineStyle(1,0x89eaff,.9).strokeRect(sx(left),sy(top),sx(right)-sx(left),sy(bottom)-sy(top));
 }
 for(const r of rocks)disk(g,sx(r.x),sy(r.y),r.r/W*w,0x5e718a);
 if(s.core)g.fillStyle(C.core).fillRect(sx(s.core.x)-3,sy(s.core.y)-3,6,6);
 for(const p of Object.values(s.pilots))if(p.hp)disk(g,sx(p.x),sy(p.y),3.5,C[p.slot]);
 if(v.own?.x2!=null){
  let x0=sx(v.own.x),y0=sy(v.own.y);
  for(const p of v.own.route??[{x:v.own.x2,y:v.own.y2}]){
   const x1=sx(p.x),y1=sy(p.y),color=v.own.route?0x6cf5be:0x77dfff;
   line(g,x0,y0,x1,y1,color,1);ring(g,x1,y1,2,color,1);x0=x1;y0=y1;
  }
 }
 if(v.own?.routeGoal){
  const goal=v.own.routeGoal;
  waypointMarker(g,sx(goal.x),sy(goal.y),goal.adjusted?0xf4ca8f:0x9ef4dd,4);
 }
 for(const d of Object.values(s.enemies??{}))if(d.hp)g.fillStyle(droneColor[d.kind]??C.drone).fillRect(sx(d.x)-3,sy(d.y)-3,6,6);
 if(s.drone.hp)g.fillStyle(C.drone).fillRect(sx(s.drone.x)-3,sy(s.drone.y)-3,6,6);
}

export function startArena(Phaser,parent,makeView,onRenderer,onFrameEnd,{withLab=false}={}){
 let stars=null,radarGraphics=null;
 const sectors=withLab?[...SECTOR_IDS,LAB_SECTOR]:SECTOR_IDS;
 class Sky extends Phaser.Scene{
  constructor(){super('sky');}
  create(){stars=starfield(this);this.scene.launch('arena');this.scene.launch('radar');}
 }
 class Radar extends Phaser.Scene{
  constructor(){super('radar');}
  create(){radarGraphics=this.add.graphics();}
 }
 class Arena extends Phaser.Scene{
  constructor(){super('arena');}
  create(){
   this.terrains=sectors.map(id=>terrain(this,sectorOf(id)));this.currentSector=null;
   this.droneRanges=droneRanges(this);
   this.range=this.add.graphics();
   this.readout={next:0,zone:null};this.radarAt=0;this.radarSize=null;
   this.draw=this.add.graphics();
   this.labels=new Map();this.enemyLabels=new Map();
   this.droneLabel=this.add.text(0,0,'DRON HOSTIL',{...font,color:'#ffd5df'}).setOrigin(.5,0);
   this.coreLabel=this.add.text(0,0,'NÚCLEO',{...font,color:'#bfffe6',fontStyle:'bold'}).setOrigin(.5,0);
   this.distanceLabel=this.add.text(0,0,'',{...font,backgroundColor:'#081427',padding:{x:5,y:2},fontStyle:'bold'}).setOrigin(.5).setDepth(5).setVisible(false);
   const renderer=this.game.renderer.type===Phaser.WEBGL?'WebGL':'Canvas';
   onRenderer(renderer,Phaser.VERSION);
  }
  update(){
   const screen=this.game.scale.gameSize;
   const v=makeView(this.game.canvas,screen.width,screen.height);
   if(this.currentSector!==v.sector.id){
    this.currentSector=v.sector.id;
    for(const [index,show] of this.terrains.entries())show(sectors[index]===this.currentSector);
    this.readout.zone=null;
    this.radarSize=null;
   }
   const c=this.cameras.main;
   if(c.zoom!==v.zoom)c.setZoom(v.zoom);
   c.centerOn(v.camera.x,v.camera.y);
   if(stars){
    if(stars.width!==v.width||stars.height!==v.height)stars.setSize(v.width,v.height);
    stars.tilePositionX=v.camera.x*.24;stars.tilePositionY=v.camera.y*.24;
   }
   // The minimap is an overview, not an animation or input clock.
   const radarSize=v.radar;
   if(radarGraphics&&(this.radarSize!==radarSize||v.ts>=this.radarAt)){
    radar(radarGraphics,v);this.radarSize=radarSize;this.radarAt=v.ts+80;
   }
   this.range.clear();
   const d=v.motion.drone,droneAlive=Boolean(v.state.drone.hp);
   const enemy=v.playableCells&&v.state.enemies?.[v.target];
   const at=enemy?v.motion[v.target]:d;
   this.droneRanges.setVisible(droneAlive).setPosition(at.x,at.y);
   if(enemy?.hp){
    disk(this.range,at.x,at.y,enemy.range,0xff658b,.045);
    if(enemy.kind==='guard'&&enemy.home)dashedRing(this.range,enemy.home.x,enemy.home.y,enemy.detect,0xf4be65,.88,.40);
    dashedRing(this.range,at.x,at.y,enemy.range,0xff7f9b,.90);
   }
   if(!droneAlive&&v.demo?.border==null)ring(this.range,d.x,d.y,29,C.drone,2,.40);
   paintDistance(this.range,v,this.distanceLabel,this.readout);
   const g=this.draw;g.clear();
   if(v.inCellLab){
    const {w,h}=v.sector;
    for(let y=0;y<h;y+=28)line(g,LAB_CELL.w,y,LAB_CELL.w,Math.min(h,y+14),0xffd38d,2,.60);
    for(let x=0;x<w;x+=28)line(g,x,LAB_CELL.h,Math.min(w,x+14),LAB_CELL.h,0xffd38d,2,.48);
   }
   if(v.own?.hp){
    const at=v.motion[v.id];ring(g,at.x,at.y,RANGE,0x78c6fb,1,.20);
    if(v.own.x2!==null)route(g,at,v.own.route??[{x:v.own.x2,y:v.own.y2}],v.own.route?0x6cf5be:0x78dcff);
    const destination=v.own.routeGoal;
    if(destination)waypointMarker(g,destination.x,destination.y,destination.adjusted?0xf4ca8f:0x9ef4dd,11);
   }
   const entries=Object.entries(v.state.pilots);
   for(const [id,p] of entries){
    ship(g,v,id,p);
    if(!this.labels.has(id))this.labels.set(id,this.add.text(0,0,id===v.id?'TÚ':p.slot==='a'?'AZUL':'ÁMBAR',font).setOrigin(.5,0));
    const label=this.labels.get(id),callsign=v.playableCells?(v.demo?.roles?.[id]?.label??'Piloto'):(v.demo?.roles?.[id]?.label??(id===v.id?(v.demo?'AZUL · AUTO':'TÚ'):p.slot==='a'?'AZUL':'ÁMBAR'));
    if(label.text!==callsign)label.setText(callsign);
    label.setVisible(Boolean(p.hp)).setPosition(v.motion[id].x,v.motion[id].y+(v.demo?.roles?.[id]?.cell?-65:40));
   }
   for(const [id,label] of this.labels)if(!Object.hasOwn(v.state.pilots,id)){label.destroy();this.labels.delete(id);}
   this.droneLabel.setVisible(Boolean(v.state.drone.hp)).setPosition(v.motion.drone.x,v.motion.drone.y+32);
   drone(g,v);
   for(const [key,enemy] of Object.entries(v.state.enemies??{})){
    if(!this.enemyLabels.has(key))this.enemyLabels.set(key,this.add.text(0,0,(droneName[enemy.kind]??'DRON')+' · '+enemy.cell,{...font,color:'#ffd5df'}).setOrigin(.5,0));
    const pos=v.motion[key];
    const label=this.enemyLabels.get(key);
    const name=(droneName[enemy.kind]??'DRON')+' · '+enemy.cell+({retreat:' · RETIRADA',scan:' · ESCANEANDO',investigate:' · INVESTIGANDO',withdraw:' · VUELVE A BASE'}[enemy.mode]??'');
    if(label.text!==name)label.setText(name);
    label.setVisible(Boolean(enemy.hp)).setPosition(pos.x,pos.y+34);
    drone(g,v,key,enemy);
   }
   for(const [key,label] of this.enemyLabels)if(!Object.hasOwn(v.state.enemies??{},key)){label.destroy();this.enemyLabels.delete(key);}
   core(g,v,this.coreLabel);shots(g,v);
   onFrameEnd(v);
  }
 }
 return new Phaser.Game({
  type:Phaser.AUTO,parent,transparent:true,backgroundColor:'rgba(0,0,0,0)',
  scale:{mode:Phaser.Scale.RESIZE,width:parent.clientWidth,height:parent.clientHeight},
  input:{mouse:false,touch:false,keyboard:false,gamepad:false},
  scene:[Sky,Arena,Radar]
 });
}
