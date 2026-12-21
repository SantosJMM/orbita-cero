import {TAU} from './phaser-shapes.js?v=1';

const STATION='orbita-terrain-station';
const ROCKS=Object.freeze(['orbita-terrain-asteroid-1','orbita-terrain-asteroid-2','orbita-terrain-asteroid-3']);
const art=Object.freeze([[STATION,'station.png'],...ROCKS.map((key,i)=>[key,'asteroid-'+(i+1)+'.png'])]);

export function preloadMapArt(loader){
 for(const [key,file] of art){
  loader.image(key,new URL('../art/terrain/'+file+'?v=1',import.meta.url).href);
 }
}

export function asteroidStyle(rock,index,sectorId){
 // The PNG art is normalized into a known radial envelope. Sector, position,
 // and radius are stable; both peers pick the same paint, never randomize play.
 const r=rock.r;
 const yaw=((Math.round(rock.x*17+rock.y*29+index*113+sectorId*791)%360)+360)%360;
 return {key:ROCKS[index%ROCKS.length],size:2.10*r,angle:yaw*TAU/360};
}

export function mapPaint(scene,sector,{reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false}={}){
 const objects=[];
 let pulse=null,lastVisible=false;
 function image(x,y,key,size,angle=0){
  if(!scene.textures.exists(key))return null;
  const o=scene.add.image(x,y,key).setDisplaySize(size,size).setRotation(angle).setDepth(.25).setVisible(false);
  objects.push(o);return o;
 }
 function asteroid(rock,index){
  const {key,size,angle}=asteroidStyle(rock,index,sector.id);
  const o=image(rock.x,rock.y,key,size,angle);
  if(o&&sector.id===2)o.setTint(0xe4d7ff);
  return Boolean(o);
 }
 function station(){
  const {x,y,r}=sector.dock;
  // Leave clear space between the physical station and the safety boundary.
  const width=Math.min(166,r*1.64);
  if(!image(x,y,STATION,width))return false;
  const lightDistance=width*.445,beacons=[];
  for(const [dx,dy] of [[-1,0],[0,-1],[1,0],[0,1]]){
   const light=scene.add.circle(x+dx*lightDistance,y+dy*lightDistance,2.9,0x9ef8e6,.8)
    .setStrokeStyle(1.5,0x3feaab,.48).setDepth(.28).setVisible(false);
   beacons.push(light);objects.push(light);
  }
  if(!reducedMotion)pulse=scene.tweens.add({targets:beacons,alpha:{from:.42,to:.95},duration:1220,ease:'Sine.inOut',yoyo:true,repeat:-1,paused:true});
  return true;
 }
 function setVisible(visible){
  for(const object of objects)object.setVisible(visible);
  if(visible!==lastVisible){if(visible)pulse?.resume();else pulse?.pause();}
  lastVisible=visible;
 }
 return {asteroid,station,setVisible};
}
