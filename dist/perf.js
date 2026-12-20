// Samples browser animation callbacks, not display refresh or GPU render time.
export function performanceWindow(start,{windowMs=1000}={}){
 let since=start,previous=null,frames=0,states=0,work=0,worst=0;
 return {
  frame(when,workMs){
   if(previous!==null)worst=Math.max(worst,when-previous);
   previous=when;frames++;work+=Math.max(0,workMs);
  },
  sync(){states++;},
  read(now){
   const elapsed=now-since;
   if(elapsed<windowMs||!frames)return null;
   const metrics={
    fps:frames*1000/elapsed,frameMs:elapsed/frames,
    callbackMs:work/frames,worstGapMs:worst,statesPerSecond:states*1000/elapsed
   };
   since=now;frames=0;states=0;work=0;worst=0;
   return metrics;
  }
 };
}
