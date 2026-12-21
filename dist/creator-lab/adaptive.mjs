// Didactic model: thresholds are inputs to an example, not load ratings.
export const MAP={w:3200,h:2000,split:12,merge:8,maxDepth:3,maxPilots:160};
const root={id:'Q',x:0,y:0,w:MAP.w,h:MAP.h,depth:0};
const clamp=(v,max)=>Math.max(0,Math.min(max-0.01,v));
const bounds=(r,i)=>({id:r.id+'.'+(i+1),x:r.x+(i%2)*r.w/2,y:r.y+Math.floor(i/2)*r.h/2,w:r.w/2,h:r.h/2,depth:r.depth+1});
export const pilotLabel=id=>'P'+String(id).padStart(2,'0');

export function partition(points,older=[]){
 const old=new Map(older.map(r=>[r.id,r]));
 const divided=new Set();
 for(const r of older){
  const parts=r.id.split('.');
  for(let k=1;k<parts.length;k++)divided.add(parts.slice(0,k).join('.'));
 }
 const leaves=[];
 function walk(r,list){
  const split=r.depth<MAP.maxDepth&&(list.length>MAP.split||(divided.has(r.id)&&list.length>MAP.merge));
  if(split){
   const halves=[[],[],[],[]],mx=r.x+r.w/2,my=r.y+r.h/2;
   for(const p of list)halves[(p.y>=my?2:0)+(p.x>=mx?1:0)].push(p);
   for(let i=0;i<4;i++)walk(bounds(r,i),halves[i]);
   return;
  }
  const ids=list.map(p=>p.id).sort((a,b)=>a-b);
  const previous=old.get(r.id)?.owner;
  const owner=ids.includes(previous)?previous:ids[0]??null;
  leaves.push({...r,ids,owner,hot:ids.length>MAP.split});
 }
 walk(root,points);
 const occupied=leaves.filter(a=>a.owner!==null),neighbors=[];
 const overlap=(a,b,c,d)=>Math.min(b,d)>Math.max(a,c);
 for(let i=0;i<occupied.length;i++)for(let j=i+1;j<occupied.length;j++){
  const [a,b]=[occupied[i],occupied[j]];
  if(((a.x+a.w===b.x||b.x+b.w===a.x)&&overlap(a.y,a.y+a.h,b.y,b.y+b.h))||
   ((a.y+a.h===b.y||b.y+b.h===a.y)&&overlap(a.x,a.x+a.w,b.x,b.x+b.w)))neighbors.push([a.id,b.id]);
 }
 return {leaves,neighbors};
}
const initial=[[267,224],[391,300],[1045,264],[1210,181],[310,712],[450,760],[1032,695],[1250,827]];
export function createMap(mode='dynamic'){
 const s={mode:'dynamic',pulse:0,log:[],seq:0,seed:31,pilots:[],tool:'add',selected:null,focus:{x:2340,y:480},viewAspect:"wide",
  event:'8 pilotos en un mapa fijo de 3200 × 2000. Toca el mapa para añadir uno o pulsa «+5 en el foco» para provocar una división.'};
 for(const [x,y] of initial)s.pilots.push(makePilot(s,x*2,y*2));
 Object.assign(s,partition(s.pilots));
 if(mode!=='dynamic')switchMapMode(s,mode);
 return s;
}
export function mapNetwork(s){
 const ids=s.pilots.map(p=>p.id).sort((a,b)=>a-b);
 if(s.mode==='dynamic')return {kind:'cells',ids};
 const leader=(s.mode==='replicaMap'?ids[1]??ids[0]:ids[0])??null;
 const others=ids.filter(id=>id!==leader);
 if(s.mode==='replicaMap')return {kind:'replicas',ids,leader,relays:[],edges:others.map(id=>[id,leader]),
  delayed:ids.includes(s.delayed)?s.delayed:null};
 const relays=others.length>=3?others.slice(0,Math.max(1,Math.ceil(others.length/6))):[];
 const members=others.filter(id=>!relays.includes(id));
 const edges=relays.map(id=>[id,leader]);
 for(const [i,id] of members.entries())edges.push([id,relays.length&&i%5!==4?relays[i%relays.length]:leader]);
 return {kind:'tree',ids,leader,relays,edges};
}
function logMap(s,message){
 s.event=message;s.log.unshift({pulse:s.pulse,message});s.log.splice(14);
}
export function switchMapMode(s,mode){
 if(!['dynamic','treeMap','replicaMap'].includes(mode)||s.mode===mode)return;
 s.mode=mode;s.delayed=null;s.replicaTick=0;s.log=[];
 for(const p of s.pilots)delete p.next;
 if(mode==='dynamic'){Object.assign(s,partition(s.pilots));logMap(s,'Mismas posiciones. Cada cuadrante activo elige su propio mando.');return;}
 const n=mapNetwork(s);
 if(mode==='treeMap')logMap(s,'Mismas posiciones. '+(n.leader===null?'Añade un piloto para elegir mando.':pilotLabel(n.leader)+' simula el mapa completo; los repetidores solo reenvían.'));
 else logMap(s,'Mismas posiciones. '+(n.leader===null?'Añade un piloto para ordenar turnos.':pilotLabel(n.leader)+' ordena el turno, pero cada piloto simula su copia.'));
}
export function toggleReplicaDelay(s){
 if(s.mode!=='replicaMap'||!s.pilots.length)return;
 const n=mapNetwork(s);
 if(n.delayed!==null){
  logMap(s,pilotLabel(n.delayed)+' vuelve a enviar. El siguiente pulso puede avanzar.');s.delayed=null;
 }else{
  s.delayed=n.ids.includes(s.selected)?s.selected:n.ids.at(-1);
  logMap(s,'Entrada de '+pilotLabel(s.delayed)+' retenida. Pulsa «Siguiente pulso» para probar la espera.');
 }
}
function random(s){s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0;return s.seed/4294967296;}
function makePilot(s,x,y){
 const theta=random(s)*Math.PI*2;
 return {id:++s.seq,x:clamp(x,MAP.w),y:clamp(y,MAP.h),dx:Math.cos(theta)*62,dy:Math.sin(theta)*52};
}
const byPilot=leaves=>new Map(leaves.flatMap(r=>r.ids.map(id=>[id,r])));
export const cellOf=(s,id)=>s.leaves.find(l=>l.ids.includes(id));
function recompute(s,base){
 if(s.mode!=='dynamic'){
  const n=mapNetwork(s);
  if(n.kind==='tree'){
   const direct=n.edges.filter(e=>e[1]===n.leader).length;
   logMap(s,base+' '+(n.leader===null?'Sin pilotos al mando.':pilotLabel(n.leader)+' simula el mapa completo. '+direct+' enlaces directos al mando y '+n.relays.length+' repetidores.'));
  }else{
   logMap(s,base+' '+(n.delayed!==null?'El turno espera a '+pilotLabel(n.delayed)+'.':'Todos comparten la posición del turno '+(s.replicaTick??0)+'.'));
  }
  return;
 }
 const before=s.leaves,older=byPilot(before);
 Object.assign(s,partition(s.pilots,before));
 const current=byPilot(s.leaves),was=new Map(before.map(r=>[r.id,r])),now=new Map(s.leaves.map(r=>[r.id,r]));
 const split=before.filter(r=>!now.has(r.id)&&s.leaves.some(n=>n.id.startsWith(r.id+'.')));
 const merged=s.leaves.filter(r=>!was.has(r.id)&&before.some(n=>n.id.startsWith(r.id+'.')));
 const moved=s.pilots.filter(p=>older.has(p.id)&&older.get(p.id).id!==current.get(p.id).id);
 const changes=s.leaves.filter(l=>was.has(l.id)&&was.get(l.id).owner!==l.owner);
 s.changes={split:split.map(r=>r.id),merged:merged.map(r=>r.id),moved:moved.map(p=>p.id),owners:changes.map(r=>r.id)};
 const notes=[];
 if(split.length)notes.push('Se divide '+split.map(r=>r.id).join(', ')+'.');
 if(merged.length)notes.push('Se reúne '+merged.map(r=>r.id).join(', ')+'.');
 if(moved.length){
  const p=moved.find(p=>p.id===s.selected)??moved[0],beforeCell=older.get(p.id),afterCell=current.get(p.id);
  notes.push(pilotLabel(p.id)+': '+beforeCell.id+' → '+afterCell.id+'; al mando '+pilotLabel(afterCell.owner)+'.'+(moved.length>1?' '+moved.length+' pilotos cambiaron de celda.':''));
 }
 if(changes.length){
  const c=changes.find(c=>c.owner!==null);
  if(c)notes.push(c.id+' cambia de mando a '+pilotLabel(c.owner)+'.');
 }
 if(s.leaves.some(r=>r.hot))notes.push('Hay una celda en tamaño mínimo con más de 12 pilotos.');
 logMap(s,[base,...notes].filter(Boolean).join(' '));
}
export function addPilots(s,n=1,at=s.focus,{spread=n>1?124:0}={}){
 const count=Math.min(Math.max(0,n|0),MAP.maxPilots-s.pilots.length);
 if(count===0)return false;
 s.focus={x:clamp(at.x,MAP.w),y:clamp(at.y,MAP.h)};
 for(let i=0;i<count;i++){
  const x=s.focus.x+(spread?(random(s)*2-1)*spread:0);
  const y=s.focus.y+(spread?(random(s)*2-1)*spread:0);
  const p=makePilot(s,x,y);s.pilots.push(p);
  if(i===count-1)s.selected=p.id;
 }
 recompute(s,count===1?'Piloto '+pilotLabel(s.selected)+' añadido.':'Añadiste '+count+' pilotos cerca del foco.');
 return true;
}
export function movePilot(s,id,at){
 const p=s.pilots.find(p=>p.id===id);if(!p)return false;
 const point={x:clamp(at.x,MAP.w),y:clamp(at.y,MAP.h)};
 s.selected=id;s.focus=point;
 if(s.mode==='replicaMap'){
  p.next=point;
  logMap(s,'Movimiento de '+pilotLabel(id)+' en cola. Se aplica en el próximo turno completo.');return true;
 }
 Object.assign(p,point);recompute(s,pilotLabel(id)+' se movió.');return true;
}
export function removePilot(s,id){
 const i=s.pilots.findIndex(p=>p.id===id);if(i===-1)return false;
 s.pilots.splice(i,1);if(s.selected===id)s.selected=null;
 recompute(s,pilotLabel(id)+' salió del mapa.');return true;
}
export function nearestPilot(s,x,y,limit=70){
 let distance=limit,id=null;
 for(const p of s.pilots){
  const d=Math.hypot(p.x-x,p.y-y);
  if(d<distance){distance=d;id=p.id;}
 }
 return id;
}
export function adaptivePulse(s){
 s.pulse++;
 if(s.mode==='replicaMap'){
  const n=mapNetwork(s);
  if(n.delayed!==null){logMap(s,'Falta la entrada de '+pilotLabel(n.delayed)+'. Ninguna réplica avanza el turno.');return false;}
  if(!n.ids.length){logMap(s,'No hay pilotos para simular el turno.');return false;}
  s.replicaTick=(s.replicaTick??0)+1;
 }
 for(const p of s.pilots){
  if(p.next){
   if(s.mode==='replicaMap'){Object.assign(p,p.next);delete p.next;continue;}
   delete p.next;
  }
  if(p.x+p.dx<0||p.x+p.dx>=MAP.w)p.dx=-p.dx;
  if(p.y+p.dy<0||p.y+p.dy>=MAP.h)p.dy=-p.dy;
  p.x=clamp(p.x+p.dx,MAP.w);p.y=clamp(p.y+p.dy,MAP.h);
 }
 recompute(s,s.mode==='replicaMap'?'Cada réplica ejecutó el mismo lote ordenado.':'Avanzó el movimiento de los pilotos.');return true;
}
export function adaptiveMetrics(s){
 if(s.mode==='replicaMap'){
  const n=mapNetwork(s);
  return [['Pilotos',n.ids.length],['Copias del mundo',n.ids.length],['Turno confirmado',s.replicaTick??0],
   ['Entrada pendiente',n.delayed===null?'Ninguna':pilotLabel(n.delayed)]];
 }
 if(s.mode==='treeMap'){
  const n=mapNetwork(s);
  return [['Pilotos',n.ids.length],['Núcleo',n.leader===null?'—':pilotLabel(n.leader)],
   ['Repetidores',n.relays.length],['Enlaces al núcleo',n.edges.filter(e=>e[1]===n.leader).length]];
 }
 const q=s.leaves.filter(c=>c.owner!==null);
 return [['Pilotos',s.pilots.length],['Celdas activas / totales',q.length+' / '+s.leaves.length],['Enlaces vecinales',s.neighbors.length],['Celda más cargada',Math.max(0,...q.map(c=>c.ids.length))]];
}

export const VIEW = Object.freeze({height:1000, widths:Object.freeze({wide:1600,tablet:1000*4/3})});
export function pilotView(s){
 const p=s.pilots.find(p=>p.id===s.selected);
 if(!p)return null;
 const w=VIEW.widths[s.viewAspect]??VIEW.widths.wide,h=VIEW.height;
 const x=p.x-w/2,y=p.y-h/2;
 const left=Math.max(0,x),top=Math.max(0,y);
 const clip={x:left,y:top,w:Math.min(MAP.w,x+w)-left,h:Math.min(MAP.h,y+h)-top};
 const visible=s.pilots.filter(q=>q.id!==p.id&&q.x>=x&&q.x<x+w&&q.y>=y&&q.y<y+h);
 const cells=s.mode==='dynamic'?s.leaves.filter(c=>c.x<x+w&&c.x+c.w>x&&c.y<y+h&&c.y+c.h>y):[];
 return {p,x,y,w,h,clip,visible,cells,authority:s.mode==='dynamic'?cellOf(s,p.id)?.owner:mapNetwork(s).leader};
}
export function centerScenario(aspect='wide'){
 const s=createMap();
 addPilots(s,5);
 for(const [id,x,y] of [[3,1820,860],[5,1190,1230],[7,1890,1240],[1,1550,950]])movePilot(s,id,{x,y});
 s.tool='move';s.viewAspect=aspect;s.log=[];
 logMap(s,'P01 está junto al cruce de los cuatro cuadrantes. Mira el marco azul y toca un punto vacío para cruzar.');
 return s;
}
