import {mapPaint,preloadMapArt} from './render/map-art.mjs?v=1';
import {preloadVigiaEffects} from './render/ship-view.mjs?v=100';
import {preloadDestruction} from './render/ship-explosion.mjs?v=1';
import {DRONE,RANGE,DRONE_FIRE_RANGE,DRONE_DETECT_RANGE} from './sim.js?v=102';

import {sectorOf,SECTOR_IDS,sectorTitle} from './sectors.js?v=3-v40';

import {LAB_CELL,LAB_SECTOR} from './lab-geometry.js?v=2-v40';

import {C,TAU,font,line,ring,disk,dashedRing,polygon,bake} from './render/phaser-shapes.js?v=1';
import {flightObjects,droneColor} from './render/phaser-flight-objects.js?v=103';

import {waitingOf} from './cells/ships/economy.mjs?v=103';
import {preloadShipArt} from './render/ship-art.mjs?v=102';

const STAR_W=578,STAR_H=448;
const STARS=Array.from({length:72},(_,i)=>({x:((i*1579+73)%2671)/2671,y:((i*i*179+19)%2711)/2711,r:i%8===0?1.7:.7,l:(i%3+1)/3}));
function terrain(scene,sector){
 const g=scene.add.graphics(),violet=sector.id===2,{w:W,h:H}=sector;
 const painted=mapPaint(scene,sector);
 g.lineStyle(2,violet?0x655081:0x2d5672,.9).strokeRect(1,1,W-2,H-2);
 for(let x=0;x<W;x+=100)line(g,x,0,x,H,violet?0x583c73:0x294566,1,.24);
 for(let y=0;y<H;y+=100)line(g,0,y,W,y,violet?0x583c73:0x294566,1,.24);
 for(const [i,r] of sector.rocks.entries()){
  if(painted.asteroid(r,i))continue;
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
 disk(g,x,y,r,0x5ceab2,.10);ring(g,x,y,r,0x6cf5be,2,.80);
 if(painted.station()){
  // Safety still reads as a thin navigation overlay outside the artwork.
  dashedRing(g,x,y,r+12,0x72cdb5,.30,.45);
 }else{
  ring(g,x,y,164,0x23485a,2);ring(g,x,y,185,0x1b3249);
  for(let i=0;i<8;i++){
  const a=i*TAU/8;
  line(g,x+76*Math.cos(a),y+76*Math.sin(a),x+160*Math.cos(a),y+160*Math.sin(a),0x1d4760,4);
  polygon(g,x+125*Math.cos(a),y+125*Math.sin(a),[[-13,-7],[13,-7],[13,7],[-13,7]],0x294052,a);
 }
  disk(g,x,y,74,0x0a192b);ring(g,x,y,74,0x3e6882,5);ring(g,x,y,50,0x21415c,12);ring(g,x,y,23,0x6495ac,2);
 }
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
 const dockLabel=scene.add.text(x,y+r+24,'ESTACIÓN '+String(sector.id).padStart(2,'0')+' · ÁREA SEGURA',{...font,color:'#a4bdd7'}).setOrigin(.5,0).setDepth(.5);
 const gateLabel=gate?scene.add.text(gate.x,gate.y+gate.r+16,'PORTAL · '+sectorTitle(gate.to).toUpperCase(),{...font,color:violet?'#eed3ff':'#abedff'}).setOrigin(.5,0):null;
 return visible=>{ground.setVisible(visible);painted.setVisible(visible);dockLabel.setVisible(visible);gateLabel?.setVisible(visible);};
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
 for(const core of v.playableCells?waitingOf(v.own):(s.cores??[]).filter(c=>!c.carrier))g.fillStyle(C.core).fillRect(sx(core.x)-3,sy(core.y)-3,6,6);
 for(const item of s.loot??[])g.lineStyle(1.5,C.core,1).strokeRect(sx(item.x)-3,sy(item.y)-3,6,6);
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

function cellGrid(scene){
 const g=scene.add.graphics();
 const {w,h}=sectorOf(LAB_SECTOR);
 for(let y=0;y<h;y+=28)line(g,LAB_CELL.w,y,LAB_CELL.w,Math.min(h,y+14),0xffd38d,2,.60);
 for(let x=0;x<w;x+=28)line(g,x,LAB_CELL.h,Math.min(w,x+14),LAB_CELL.h,0xffd38d,2,.48);
 return g.setVisible(false);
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
  preload(){preloadShipArt(this.load);preloadDestruction(this.load);preloadVigiaEffects(this.load);preloadMapArt(this.load);}
  create(){
   this.terrains=sectors.map(id=>terrain(this,sectorOf(id)));this.currentSector=null;
   this.droneRanges=droneRanges(this);
   this.range=this.add.graphics();
   this.readout={next:0,zone:null};this.radarAt=0;this.radarSize=null;
   this.navigation=this.add.graphics().setDepth(1);
   this.cellLines=withLab?cellGrid(this):null;
   this.objects=flightObjects(this,{fillTintMode:Phaser.TintModes.FILL});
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
   if(v.pilotTarget&&v.target&&v.motion[v.target]){
    const target=v.motion[v.target];
    dashedRing(this.range,target.x,target.y,RANGE,0xff7f9b,.90);
   }
   if(enemy?.hp){
    disk(this.range,at.x,at.y,enemy.range,0xff658b,.045);
    if(enemy.kind==='guard'&&enemy.home)dashedRing(this.range,enemy.home.x,enemy.home.y,enemy.detect,0xf4be65,.88,.40);
    dashedRing(this.range,at.x,at.y,enemy.range,0xff7f9b,.90);
   }
   if(!droneAlive&&v.demo?.border==null)ring(this.range,d.x,d.y,29,C.drone,2,.40);
   paintDistance(this.range,v,this.distanceLabel,this.readout);
   this.cellLines?.setVisible(v.inCellLab);
   const g=this.navigation;g.clear();
   if(v.own?.hp){
    const at=v.motion[v.id];ring(g,at.x,at.y,RANGE,0x78c6fb,1,.20);
    if(v.own.x2!==null)route(g,at,v.own.route??[{x:v.own.x2,y:v.own.y2}],v.own.route?0x6cf5be:0x78dcff);
    const destination=v.own.routeGoal;
    if(destination)waypointMarker(g,destination.x,destination.y,destination.adjusted?0xf4ca8f:0x9ef4dd,11);
   }
   this.objects.draw(v);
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
