export const C={a:0x69e4ff,b:0xffad68,labA:0x80edbc,labB:0x9eafff,drone:0xff658b,core:0x7affcd};
export const TAU=Math.PI*2;
export const FIGHTER=[[27,0],[-14,-18],[-9,-6],[-22,-8],[-22,8],[-9,6],[-14,18]];
export const DRONE_HULL=[[16,0],[-12,-22],[-26,-17],[-20,-4],[-12,0],[-20,4],[-26,17],[-12,22]];
export const font={fontFamily:'system-ui, sans-serif',fontSize:'14px',color:'#dceaff',stroke:'#071120',strokeThickness:3};
export const line=(g,x,y,x2,y2,color,width=1,alpha=1)=>g.lineStyle(width,color,alpha).lineBetween(x,y,x2,y2);
export const ring=(g,x,y,r,color,width=1,alpha=1)=>g.lineStyle(width,color,alpha).strokeCircle(x,y,r);
export const disk=(g,x,y,r,color,alpha=1)=>g.fillStyle(color,alpha).fillCircle(x,y,r);
export function dashedRing(g,x,y,r,color,alpha=1,ratio=.63){
 const n=Math.ceil(TAU*r/19);
 g.lineStyle(1.8,color,alpha);
 for(let i=0;i<n;i++){
  const start=i*TAU/n;
  g.beginPath();g.arc(x,y,r,start,start+ratio*TAU/n);g.strokePath();
 }
}
export function polygon(g,x,y,points,color,angle=0,alpha=1,stroke=null){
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
export function bake(scene,g,key,width,height){
 g.generateTexture(key,width,height);
 g.destroy();
}
