// Presentation only. A craft remains an Image; the transient effect is a Sprite.
export const EXPLOSION_SHEET='orbita-ship-destruction';
export const EXPLOSION_ANIM='orbita:ship-destruction:v1';
const FRAME=96, LAST=11, MAX_ACTIVE=8;

export function preloadDestruction(loader){
 loader.spritesheet(EXPLOSION_SHEET,new URL('../art/fx/destruccion.png?v=1',import.meta.url).href,
  {frameWidth:FRAME,frameHeight:FRAME,endFrame:LAST});
}

export function shipExplosions(scene,disabled){
 if(disabled||!scene.textures.exists(EXPLOSION_SHEET))return {play(){},destroy(){}};
 if(!scene.anims.exists(EXPLOSION_ANIM)){
  scene.anims.create({key:EXPLOSION_ANIM,frames:scene.anims.generateFrameNumbers(EXPLOSION_SHEET,{start:0,end:LAST}),
   frameRate:24,repeat:0,skipMissedFrames:true});
 }
 const pool=[];
 function play(x,y,kind){
  let slot=pool.find(v=>!v.busy);
  if(!slot){
   if(pool.length>=MAX_ACTIVE)return;
   const sprite=scene.add.sprite(0,0,EXPLOSION_SHEET,0).setDepth(6).setVisible(false);
   slot={sprite,busy:false};pool.push(slot);
   sprite.on('animationcomplete',animation=>{
    if(animation.key===EXPLOSION_ANIM){slot.busy=false;sprite.setVisible(false);}
   });
  }
  const scale=kind==='scout'?.86:kind==='guard'?1.18:1;
  slot.busy=true;
  slot.sprite.setPosition(x,y).setScale(scale).setVisible(true).play(EXPLOSION_ANIM);
 }
 return {play,destroy(){for(const {sprite} of pool)sprite.destroy();pool.length=0;}};
}

// Observe a live-to-dead transition for one ID/life, independently of object
// destruction or recycler reuse. Do not invent a kill on late join or retirement.
// Discard the history at sector changes; the map is bounded inside one sector.
export function destructionHistory(onDeath){
 const seen=new Map();let sector=null;
 return {
  enter(next){if(next!==sector){seen.clear();sector=next;}},
  observe(id,craft,at,kind){
   if(!at||!Number.isSafeInteger(craft.life))return;
   const previous=seen.get(id),alive=craft.hp>0;
   if(previous&&craft.life<previous.life)return;
   if(!previous||craft.life>previous.life){
    if(seen.size>=256&&!previous)seen.delete(seen.keys().next().value);
    seen.set(id,{life:craft.life,alive});
    return;
   }
   if(!alive&&previous.alive){
    previous.alive=false;
    if(!craft.retired)onDeath(at.x,at.y,kind);
   }
  },
 };
}
