import {SHIELD_FLASH_MS,guarded,SHIELD_VISUAL_RADIUS,shieldCapacity} from '../cells/ships/loadout.mjs?v=100';
import {bake} from './phaser-shapes.js?v=1';

const ARC='orbita-shield-arc-v3', THRUST='orbita-vigia-thrust-v1', FRAME=96, radius=SHIELD_VISUAL_RADIUS;
export function preloadVigiaEffects(loader){
 loader.image(ARC,new URL('../art/fx/vigia-shield-impact.svg?v=1',import.meta.url).href);
 loader.image(THRUST,new URL('../art/fx/vigia-thrust.svg?v=1',import.meta.url).href);
}
function shieldArc(scene){
 if(scene.textures.exists(ARC))return ARC;
 const g=scene.add.graphics();
 for(const [width,color,alpha] of [[12,0x458dff,.28],[7,0x5ddaff,.65],[4,0x9eefff,1],[2,0xf2ffff,1]]){
  g.lineStyle(width,color,alpha).beginPath().arc(FRAME/2,FRAME/2,radius,-.69,.69).strokePath();
 }
 bake(scene,g,ARC,FRAME,FRAME);return ARC;
}

/** One local Phaser transform for the player hull, thrust, and shield. */
export class ShipView {
 constructor(scene,{body,exhaust,color,reducedMotion=false}){
  this.twinThrust=scene.textures.exists(THRUST);
  this.engines=this.twinThrust?[-9.6,9.6].map(y=>
   scene.add.image(-27.3,y,THRUST).setOrigin(.87,.5).setVisible(false)):
   [scene.add.image(-28,0,exhaust).setTint(color).setVisible(false)];
  this.shield=scene.add.circle(0,0,radius,0x2c7ccc,.035).setStrokeStyle(1.15,0x5fb9f0,.86).setVisible(false);
  this.bloom=scene.add.circle(0,0,38).setStrokeStyle(3,0xbbecff,.85).setVisible(false);
  this.guard=scene.add.circle(0,0,radius+7).setStrokeStyle(2.5,0xfff0b8,.95).setVisible(false);
  this.arc=scene.add.image(0,0,shieldArc(scene)).setVisible(false);
  this.root=scene.add.container(0,0,[...this.engines,this.shield,body,this.bloom,this.guard,this.arc]).setDepth(3).setVisible(false);
  this.reducedMotion=reducedMotion;
 }
 draw(now,ship,pose){
  const {x,y}=pose,angle=pose.a??ship.a??0,alive=ship.hp>0,fit=ship.fit;
  this.root.setVisible(alive).setPosition(x,y).setRotation(angle);
  if(!alive)return;
  const moving=ship.x2!=null,burst=fit?.boostLeft>0?1.8:1,pulse=this.reducedMotion?1:1+Math.sin(now/54)*.10;
  for(const engine of this.engines){
   if(this.twinThrust)engine.setVisible(true).setAlpha(moving?.96:.64).setScale((moving?.48:.24)*pulse*burst,(moving?.47:.37)*(burst>1?1.25:1));
   else engine.setVisible(moving).setScale(pulse*burst,1);
  }
  // Protection after returning: steady first, fading in the last second.
  this.guard.setVisible(guarded(ship)).setAlpha(Math.min(1,.25+(fit?.guardLeft??0)/1000));
  const max=shieldCapacity(fit),charge=max?Math.max(0,Math.min(1,fit.shield/max)):0;
  this.shield.setVisible(charge>0).setAlpha(.33+.61*charge);
  const flash=Math.max(0,Math.min(1,(fit?.shieldFlash??0)/SHIELD_FLASH_MS)), directional=Number.isFinite(fit?.shieldBearing);
  this.arc.setVisible(flash>0&&directional).setAlpha(Math.sqrt(flash));
  this.bloom.setVisible(flash>0&&!directional).setAlpha(.58*flash);
  if(flash>0&&directional){
   // Simulator supplies a world-space bearing; the container already rotates.
   this.arc.setRotation(fit.shieldBearing-angle);
  }
 }
 destroy(){this.root.destroy();}
}
