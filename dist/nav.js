// The docking planner uses a small visibility graph around the static rocks.
// Edges must clear the hull; candidate nodes sit beyond that clearance.
const BORDER=34;
const HULL=11;
const PAD=17;
const RING=33;
const SAMPLES=12;

export function clearLeg(start,end,rocks){
 const dx=end.x-start.x,dy=end.y-start.y,n=dx*dx+dy*dy;
 if(n<1e-6)return true;
 return rocks.every(r=>{
  const sx=start.x-r.x,sy=start.y-r.y;
  const projection=-(sx*dx+sy*dy)/n;
  const t=Math.max(0,Math.min(1,projection));
  const near=hypot2(sx+dx*t,sy+dy*t);
  const distanceStart=hypot2(sx,sy);
  // Manual flight may end inside the extra padding, but outside the hull.
  // From there an escape edge must lead outward, never skim inwards.
  if(t===0&&distanceStart<r.r+PAD&&distanceStart>r.r+HULL&&Math.hypot(end.x-r.x,end.y-r.y)>=r.r+PAD)return true;
  return near >= r.r+PAD;
 });
}
function hypot2(x,y){return Math.hypot(x,y);}

export function routeTo(start,goal,rocks,width,height){
 if(clearLeg(start,goal,rocks))return [{x:goal.x,y:goal.y}];
 const vertices=[{x:start.x,y:start.y},{x:goal.x,y:goal.y}];
 for(const r of rocks){
  for(let i=0;i<SAMPLES;i++){
   const a=i*2*Math.PI/SAMPLES;
   const p={x:r.x+(r.r+RING)*Math.cos(a),y:r.y+(r.r+RING)*Math.sin(a)};
   if(p.x>=BORDER&&p.x<=width-BORDER&&p.y>=BORDER&&p.y<=height-BORDER&&
      rocks.every(other=>Math.hypot(other.x-p.x,other.y-p.y)>other.r+PAD))vertices.push(p);
  }
 }
 const cost=vertices.map(()=>Infinity),parent=vertices.map(()=>-1),seen=new Set();
 cost[0]=0;
 for(;;){
  let u=-1;
  for(let i=0;i<vertices.length;i++)if(!seen.has(i)&&cost[i]<Infinity&&(u<0||cost[i]<cost[u]))u=i;
  if(u<0)return null;
  if(u===1){const route=[];for(let i=1;i!==0;i=parent[i])route.push(vertices[i]);return route.reverse();}
  seen.add(u);
  for(let v=1;v<vertices.length;v++){
   if(seen.has(v))continue;
   const a=vertices[u],b=vertices[v],alt=cost[u]+Math.hypot(a.x-b.x,a.y-b.y);
   if(alt<cost[v]&&clearLeg(a,b,rocks)){cost[v]=alt;parent[v]=u;}
  }
 }
}

// Radar clicks represent desired locations, not permission to fly into rock.
// If the point is obstructed, select the nearest reachable point just beyond
// the route's clearance ring. Limit retries so a tap cannot stall the host.
export function planWaypoint(start,goal,rocks,width,height){
 if(!Number.isFinite(goal?.x)||!Number.isFinite(goal?.y))return null;
 const bound=(n,max)=>Math.max(BORDER,Math.min(max-BORDER,n));
 const target={x:bound(goal.x,width),y:bound(goal.y,height)};
 const blockers=rocks.filter(r=>Math.hypot(r.x-target.x,r.y-target.y)<r.r+PAD+2);
 if(!blockers.length){
  const legs=routeTo(start,target,rocks,width,height);
  return legs?{legs,goal:{...target,adjusted:false}}:null;
 }
 const candidates=[];
 for(const r of blockers){
  const centered=Math.hypot(target.x-r.x,target.y-r.y)<1e-6;
  const bearing=Math.atan2((centered?start.y:target.y)-r.y,(centered?start.x:target.x)-r.x);
  const radius=r.r+PAD+3;
  for(let i=0;i<16;i++){
   const angle=bearing+i*Math.PI/8;
   const p={x:bound(r.x+Math.cos(angle)*radius,width),y:bound(r.y+Math.sin(angle)*radius,height)};
   if(rocks.every(rock=>Math.hypot(p.x-rock.x,p.y-rock.y)>=rock.r+PAD+1))candidates.push(p);
  }
 }
 function distanceTo(p,q){return Math.hypot(p.x-q.x,p.y-q.y);}
 candidates.sort((a,b)=>distanceTo(a,target)-distanceTo(b,target)||distanceTo(a,start)-distanceTo(b,start));
 for(const p of candidates.slice(0,8)){
  const legs=routeTo(start,p,rocks,width,height);
  if(legs)return {legs,goal:{...p,adjusted:true}};
 }
 return null;
}
