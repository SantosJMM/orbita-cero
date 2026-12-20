// The simulation produces positions at about 20 Hz. Render the host's pilot
// on a slightly delayed timeline so variable intervals do not appear as a
// change of speed every time a new authoritative position arrives.
// This is visual only: targeting, collisions and movement still use the room.
export function hostFlight({delay=75}={}){
 const queue=[];
 let identity=null;
 function reset(){queue.length=0;identity=null;}
 return {
  reset,
  push(ts,pilot,sector){
   if(!pilot){reset();return;}
   const key=sector+':'+pilot.life+':'+Boolean(pilot.hp);
   const point={ts,x:pilot.x,y:pilot.y,a:pilot.a};
   if(identity!==key){reset();identity=key;}
   const last=queue.at(-1);
   if(last&&ts<last.ts)return;
   if(last&&ts===last.ts)queue[queue.length-1]=point;
   else queue.push(point);
   if(queue.length>12)queue.shift();
  },
  sample(ts,out){
   if(!queue.length)return false;
   const t=ts-delay;
   while(queue.length>2&&queue[1].ts<=t)queue.shift();
   const a=queue[0],b=queue[1];
   if(!b||t<=a.ts){out.x=a.x;out.y=a.y;out.a=a.a;return true;}
   const f=Math.min(1,(t-a.ts)/(b.ts-a.ts));
   const angle=b.a-a.a;
   out.x=a.x+(b.x-a.x)*f;
   out.y=a.y+(b.y-a.y)*f;
   out.a=a.a+Math.atan2(Math.sin(angle),Math.cos(angle))*f;
   return true;
  },
 };
}
