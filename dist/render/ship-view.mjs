import {SHIELD_FLASH_MS,SHIELD_VISUAL_RADIUS,SHIP_PROFILES} from '../cells/ships/loadout.mjs?v=4-v75';
import {bake} from './phaser-shapes.js?v=1';

const ARC='orbita-shield-arc-v2', FRAME=96, radius=SHIELD_VISUAL_RADIUS;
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
  this.flame=scene.add.image(-28,0,exhaust).setTint(color).setVisible(false);
  this.shield=scene.add.circle(0,0,radius,0x579eff,.115).setStrokeStyle(2,0x83ccff,.88).setVisible(false);
  this.bloom=scene.add.circle(0,0,38).setStrokeStyle(3,0xbbecff,.85).setVisible(false);
  this.arc=scene.add.image(0,0,shieldArc(scene)).setVisible(false);
  this.root=scene.add.container(0,0,[this.flame,this.shield,body,this.bloom,this.arc]).setDepth(3).setVisible(false);
  this.reducedMotion=reducedMotion;
 }
 draw(now,ship,pose){
  const {x,y}=pose,angle=pose.a??ship.a??0,alive=ship.hp>0,fit=ship.fit;
  this.root.setVisible(alive).setPosition(x,y).setRotation(angle);
  if(!alive)return;
  this.flame.setVisible(ship.x2!=null).setScale(this.reducedMotion?1:1+Math.sin(now/42)*.19,1);
  const max=SHIP_PROFILES[fit?.profile]?.shield??0,charge=max?Math.max(0,Math.min(1,fit.shield/max)):0;
  this.shield.setVisible(charge>0).setAlpha(.36+.60*charge);
  const flash=Math.max(0,Math.min(1,(fit?.shieldFlash??0)/SHIELD_FLASH_MS)), directional=Number.isFinite(fit?.shieldBearing);
  this.arc.setVisible(flash>0&&directional).setAlpha(.90*flash);
  this.bloom.setVisible(flash>0&&!directional).setAlpha(.58*flash);
  if(flash>0&&directional){
   // Simulator supplies a world-space bearing; the container already rotates.
   this.arc.setRotation(fit.shieldBearing-angle).setScale(this.reducedMotion?1:1+(1-flash)*.105);
  }
 }
 destroy(){this.root.destroy();}
}
