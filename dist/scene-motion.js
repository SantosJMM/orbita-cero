// Flush the phase change, then wait for opacity without depending on
// transitionend (which may never fire on mobile or with reduced motion).
export async function settleOpacity(element,{style=getComputedStyle,deadline=480}={}){
 style(element).opacity;
 const pending=(element.getAnimations?.()??[]).filter(a=>
  a.playState!=='finished'&&(a.transitionProperty==='opacity'||a.animationName==='hangar-curtain'));
 if(!pending.length)return;
 let timer;
 try{
  await Promise.race([Promise.allSettled(pending.map(a=>a.finished)),new Promise(resolve=>{timer=setTimeout(resolve,deadline);})]);
 }finally{clearTimeout(timer);}
}
