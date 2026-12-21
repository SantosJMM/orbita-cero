import {models,pilots,setup,advance,challenge,again,metrics,cellRoster,cellGroups} from './model.mjs?v=3';
import {MAP,createMap,pilotLabel,cellOf,nearestPilot,addPilots,movePilot,removePilot,adaptivePulse,adaptiveMetrics,mapNetwork,switchMapMode,toggleReplicaDelay,pilotView,centerScenario} from './adaptive.mjs?v=3';
const by=id=>document.getElementById(id);
const buttons=[...document.querySelectorAll('[data-mode]')];
const sizeButtons=[...document.querySelectorAll('[data-size]')];
const toolButtons=[...document.querySelectorAll('[data-tool]')];
const mapModes={tree:'treeMap',cells:'dynamic',lock:'replicaMap'};
const presetOf={treeMap:'tree',dynamic:'cells',replicaMap:'lock'};
const isMap=s=>Boolean(presetOf[s.mode]);
const architecture=s=>presetOf[s.mode]??s.mode;
const setupMode=mode=>isMap({mode})?createMap(mode):setup(mode,{cellSize});
let cellSize=8,sharedMap=null;
let state=setup('tree'),timer=null;
const mapScale=640/MAP.w;
const aspectBtns=[...document.querySelectorAll("[data-aspect]")];
const fmt=n=>new Intl.NumberFormat("en-US",{maximumFractionDigits:0}).format(n);
const pad=n=>String(n).padStart(2,'0');
const lookup={
 tree:{A:[318,64],B:[180,164],C:[118,250],D:[510,174]},
 cells:{A:[157,106],B:[469,106],C:[145,195],D:[534,190],E:[93,260],F:[225,260],G:[403,260],H:[530,260]},
 lock:{A:[114,125],B:[307,78],C:[505,125],D:[307,236]},
};
const line=(a,b,C,cls)=>'<line class="'+cls+'" x1="'+C[a][0]+'" y1="'+C[a][1]+'" x2="'+C[b][0]+'" y2="'+C[b][1]+'"/>';
function arrow(a,b,txt,C){
 const [ax,ay]=C[a],[bx,by]=C[b],dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
 const lift=txt==='orden'?15:9;
 return `<path class="traffic" d="M${ax+ux*35},${ay+uy*35} L${bx-ux*35},${by-uy*35}"/><text class="sub" x="${(ax+bx)/2}" y="${(ay+by)/2-lift}">${txt}</text>`;
}
const svgDefs='<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#ffd587"/></marker></defs>';
function drawFleet(s){
 const groups=cellGroups(s),start=20,width=116;
 const C={C:[[54,85,127,136,156,181,201,218][s.phase],244]};
 const tiles=groups.map((g,i)=>{
  const x=start+i*width,cx=x+width/2;
  C[g.authority]=[cx,113];
  const staticPilots=g.pilots.filter(id=>id!==g.authority&&id!=='C');
  const dots=staticPilots.map((id,j)=>{
   const px=x+23+j%3*35,py=158+Math.floor(j/3)*27;
   return `<line class="fleet-spoke" x1="${cx}" y1="113" x2="${px}" y2="${py}"/><circle class="fleet-pilot" cx="${px}" cy="${py}" r="5"><title>Piloto ${id} · ${g.name}</title></circle>`;
  }).join('');
  return `<rect class="area ${i%2?'east':''}" x="${x}" y="20" width="${width}" height="280" rx="9"/>
  <text class="sub fleet-heading" x="${cx}" y="47">${g.name.toUpperCase()}</text>
  <text class="fleet-count" x="${cx}" y="73">${g.pilots.length}</text>
  ${dots}`;
 }).join('');
 const overlap=[1,2,3,4].map(i=>`<rect class="overlap" x="${start+i*width-7}" y="21" width="14" height="278"/>`).join('');
 const trunk=groups.slice(1).map((g,i)=>line(groups[i].authority,g.authority,C,'wire border-link')).join('');
 const own=line(s.owner,'C',C,'wire');
 const nodes=groups.map(g=>{
  const [x,y]=C[g.authority];
  return `<g transform="translate(${x},${y})" class="${s.focus.includes(g.authority)?'hot':''}"><circle r="17" class="node"/><text y="5">${g.authority}</text></g>`;
 }).join('');
 const [x,y]=C.C;
 const craft=`<g transform="translate(${x},${y})"><path class="craft" d="M0,-14 L11,9 0,5 -11,9 Z" transform="rotate(90)"/><text class="sub" y="26">C · mando ${s.owner}</text></g>`;
 const core=`<text class="sub fleet-core" x="307" y="288">Núcleo: ${s.core}</text>`;
 by('map').setAttribute('aria-label','50 pilotos simulados. '+groups.map(g=>g.name+': '+g.pilots.length+' pilotos, al mando '+g.authority).join('. ')+'. '+s.event);
 by('map').innerHTML=svgDefs+tiles+overlap+trunk+own+s.links.map(([a,b,label])=>arrow(a,b,label,C)).join('')+nodes+craft+core;
}
function drawAdaptive(s){
 const svg=by('map'),factor=mapScale,point=v=>v*factor;
 const v=pilotView(s),visible=new Set(v?.visible.map(p=>p.id));
 const n=mapNetwork(s),cells=n.kind==='cells',selectedCell=cells?cellOf(s,s.selected):null;
 const states=new Map(s.leaves.map(c=>[c.id,c]));
 const owners=new Set(cells?s.leaves.map(c=>c.owner):[n.leader]);
 const areas=cells?s.leaves:[{id:'Q',x:0,y:0,w:MAP.w,h:MAP.h,ids:n.ids,owner:n.leader}];
 const tiles=areas.map((c,i)=>{
  const [x,y,w,h]=[c.x,c.y,c.w,c.h].map(point);
  const kind=c.hot?'tile-hot':selectedCell?.id===c.id?'tile-selected':c.owner===null?'tile-empty':i%2?'tile-alt':'';
  const label=c.owner===null?c.id+' · 0':c.id+' · '+c.ids.length;
  const tip=c.id+' · '+c.ids.length+' pilotos'+(c.owner===null?', sin núcleo activo':', mando '+pilotLabel(c.owner))+(c.hot?', saturada en tamaño mínimo':'');
  return `<g><title>${tip}</title><rect x="${x+1}" y="${y+1}" width="${w-2}" height="${h-2}" rx="3" class="tile ${kind}"/>
  <text x="${x+w/2}" y="${y+17}" class="map-cap">${label}</text></g>`;
 }).join('');
 const center=c=>[point(c.x+c.w/2),point(c.y+c.h/2)];
 const coords=new Map(s.pilots.map(p=>[p.id,[point(p.x),point(p.y)]]));
 const parents=new Map(cells?[]:n.edges),route=new Set();
 for(let id=s.selected;parents.has(id)&&!route.has(id);id=parents.get(id))route.add(id);
 const msg=cells?s.neighbors.map(([a,b])=>{
  const [ax,ay]=center(states.get(a)),[bx,by]=center(states.get(b));
  return `<path class="map-node-link" d="M${ax},${ay} L${bx},${by}"/>`;
 }).join(''):n.edges.map(([a,b])=>{
  const [x,y]=coords.get(a),[xx,yy]=coords.get(b);
  const style=n.delayed===a||n.delayed===b?'sim-delayed-link':route.has(a)?'sim-route':'map-node-link';
  return `<path class="${style}" d="M${x},${y} L${xx},${yy}"/>`;
 }).join('');
 const dots=s.pilots.map(p=>{
  const at=[point(p.x),point(p.y)],label=pilotLabel(p.id);
  const style=n.delayed===p.id?'sim-wait':p.id===s.selected?'map-chosen':owners.has(p.id)?'map-authority':n.relays?.includes(p.id)?'sim-relay':'map-pilot';
  const icon=owners.has(p.id)?`<rect x="${at[0]-4.6}" y="${at[1]-4.6}" width="9.2" height="9.2" transform="rotate(45,${at[0]},${at[1]})" class="${style}"/>`:`<circle cx="${at[0]}" cy="${at[1]}" r="${p.id===s.selected?5.8:3.5}" class="${style}"/>`;
  const role=owners.has(p.id)?(s.mode==='replicaMap'?' · ordena turnos':' · núcleo'):n.relays?.includes(p.id)?' · retransmite':'';
  return `<g data-pilot="${p.id}" class="${visible.has(p.id)?'in-view':''}"><title>${label}${role}</title>${icon}${p.id===s.selected?`<text x="${at[0]}" y="${Math.max(16,at[1]-12)}" class="map-cap">${label}</text>`:''}</g>`;
 }).join('');
 svg.setAttribute('viewBox','0 0 640 400');svg.dataset.dynamic='true';
 svg.setAttribute('aria-label',s.pilots.length+' pilotos. '+(cells?s.leaves.length+' cuadrantes. ':'Un mapa sin subdividir. ')+s.event);
 const frame=v?`<rect class="view-frame" data-view-frame x="${point(v.clip.x)}" y="${point(v.clip.y)}" width="${point(v.clip.w)}" height="${point(v.clip.h)}"/>`:'';
 svg.innerHTML=tiles+msg+frame+`<circle class="map-focus" cx="${point(s.focus.x)}" cy="${point(s.focus.y)}" r="21"/>`+dots;
}
function drawPilotView(s){
 const v=pilotView(s),panel=by('pilotViewPanel'),svg=by('pilotViewMap');
 panel.hidden=false;
 for(const b of aspectBtns)b.setAttribute('aria-pressed',String(b.dataset.aspect===s.viewAspect));
 if(!v){
  plain(by('viewTitle'),'Vista de vuelo');
  svg.hidden=true;
  plain(by('viewStatus'),'Toca «Tocar para mover» y elige un piloto para ver su cámara. El minimapa muestra todos los pilotos.');
  return;
 }
 svg.hidden=false;
 plain(by('viewTitle'),pilotLabel(v.p.id)+' · '+fmt(v.w)+' × '+fmt(v.h)+(s.viewAspect==='tablet'?' aprox.':''));
 const put=(x,y)=>[(x-v.x)*mapScale,(y-v.y)*mapScale];
 svg.setAttribute('viewBox',`0 0 ${v.w*mapScale} ${v.h*mapScale}`);
 const [lx,ly]=put(v.clip.x,v.clip.y);
 const inWorld=`<rect class="view-world" x="${lx}" y="${ly}" width="${v.clip.w*mapScale}" height="${v.clip.h*mapScale}"/>`;
 const tiled=v.cells.map(c=>{
  const left=Math.max(c.x,v.clip.x),top=Math.max(c.y,v.clip.y),right=Math.min(c.x+c.w,v.clip.x+v.clip.w),bottom=Math.min(c.y+c.h,v.clip.y+v.clip.h);
  const [x,y]=put(left,top);
  return `<rect class="flight-cell" data-flight-cell="${c.id}" x="${x}" y="${y}" width="${(right-left)*mapScale}" height="${(bottom-top)*mapScale}"><title>Celda ${c.id}</title></rect>`;
 }).join('');
 const dots=[...v.visible,v.p].map(p=>{
  const [x,y]=put(p.x,p.y),own=p.id===v.p.id;
  return `<g class="${own?'flight-self':'flight-contact'}" data-flight-pilot="${p.id}" transform="translate(${x},${y})"><title>${pilotLabel(p.id)}</title><path d="M0,-6 L5,4 L0,2 -5,4 Z"/><text y="${y<15?16:-11}">${pilotLabel(p.id)}</text></g>`;
 }).join('');
 svg.innerHTML=inWorld+tiled+dots;
 const seen=v.cells.length?' · '+v.cells.length+' '+(v.cells.length===1?'celda visible':'celdas visibles'):'';
 const auth=s.mode==='replicaMap'?'Cada piloto simula una copia.':'Simula '+pilotLabel(v.authority)+(s.mode==='dynamic'?' en '+cellOf(s,v.p.id).id:' el mapa completo')+'.';
 plain(by('viewStatus'),v.visible.length+' de '+(s.pilots.length-1)+' otras naves en pantalla'+seen+'. '+auth);
 svg.setAttribute('aria-label',by('viewTitle').textContent+'. '+by('viewStatus').textContent);
}
function graph(s){
 if(isMap(s)){drawAdaptive(s);return;}
 delete by('map').dataset.dynamic;by('map').setAttribute('viewBox','0 0 620 320');
 if(s.mode==='cells'&&s.cellSize===50){drawFleet(s);return;}
 const C=structuredClone(lookup[s.mode]),isCell=s.mode==='cells';
 const roster=isCell?cellRoster(s):null;
 const mapPilots=isCell?[...roster.west,...roster.east]:pilots;
 if(isCell)C.C[0]=s.x;
 const labels=s.mode==='tree'?{A:'Simula · v'+s.known.A,B:'Reenvía · v'+s.known.B,C:'Piloto · v'+s.known.C,D:'Piloto · v'+s.known.D}
  :isCell?{A:'Simula oeste',B:'Simula este',C:'Nave C · mando '+s.owner}
  :{A:'Pos. '+s.copies.A,B:'Ordena · pos. '+s.copies.B,C:'Pos. '+s.copies.C,D:s.delayed&&!s.ready.includes('D')?'Entrada retenida':'Pos. '+s.copies.D};
 const base=s.mode==='tree'?[['A','B'],['A','D'],['B','C',s.online?'wire':'wire cut'],...(s.reserve?[['A','C']]:[])]
  :isCell?[['A','B','wire border-link'],...roster.west.filter(k=>k!=='A').map(k=>['A',k]),...roster.east.filter(k=>k!=='B').map(k=>['B',k])]
  :[['A','B'],['B','C'],['B','D']];
 const background=isCell?`<rect class="area" x="19" y="19" width="289" height="281" rx="12"/><rect class="area east" x="312" y="19" width="289" height="281" rx="12"/>
  <rect class="overlap" x="260" y="20" width="100" height="279"/><line class="boundary" x1="310" y1="18" x2="310" y2="302"/>
  <text class="sub" x="137" y="50">OESTE · ${roster.west.length} PILOTOS</text><text class="sub" x="484" y="50">ESTE · ${roster.east.length} PILOTOS</text>`:'';
 const core=isCell?`<text class="sub core-info" x="460" y="159">Núcleo: ${s.core}</text>`:'';
 const nodes=mapPilots.map(k=>{
  const [x,y]=C[k],ship=isCell&&k==='C',authority=isCell&&(k==='A'||k==='B');
  const radius=isCell&&!authority?17:26;
  const shape=ship?'<path class="craft" d="M0,-21 L16,13 0,8 -16,13 Z" transform="rotate(90)"/>':`<circle r="${radius}" class="node"/>`;
  const labelY=authority?40:ship?33:48;
  return `<g transform="translate(${x},${y})" class="${s.focus.includes(k)?'hot':''}">${shape}${ship?'':`<text y="5">${k}</text>`}${labels[k]?`<text class="sub" y="${labelY}">${labels[k]}</text>`:''}</g>`;
 }).join('');
 by('map').setAttribute('aria-label',models[s.mode].title+'. '+(isCell?'Oeste: '+roster.west.join(', ')+'. Este: '+roster.east.join(', '):mapPilots.map(p=>p+' '+labels[p]).join('; '))+'. '+s.event);
 by('map').innerHTML=svgDefs+background+
  base.map(([a,b,cl])=>line(a,b,C,cl??'wire')).join('')+s.links.map(([a,b,t])=>arrow(a,b,t,C)).join('')+core+nodes;
}
const plain=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
function render(){
 const s=state,dynamic=isMap(s),mode=architecture(s);
 const desc={dynamic:'Cada cuadrante con pilotos elige su propio nodo al mando.',treeMap:'Un solo núcleo para el mapa completo. Los repetidores reenvían; no calculan combates.',replicaMap:'Un piloto ordena las entradas. Todos ejecutan el mismo turno en su propia copia.'};
 const m=dynamic?{title:'Minimapa · '+({tree:'Árbol',cells:'Celdas',lock:'Réplicas'})[mode],brief:desc[s.mode]}:models[s.mode];
 by('showMap').setAttribute('aria-pressed',String(dynamic));by('showDiagram').setAttribute('aria-pressed',String(!dynamic));
 by('pilotViewPanel').hidden=!dynamic;by('centerScenario').hidden=s.mode!=='dynamic';
 by('adaptiveControls').hidden=!dynamic;by('adaptiveSelection').hidden=!dynamic;by('presetExperiment').hidden=dynamic;
 plain(by('activeLegend'),dynamic?(s.mode==='dynamic'?'Piloto seleccionado':'Ruta del piloto seleccionado'):'Canal activo en este pulso');
 plain(by('nodeLegend'),s.mode==='replicaMap'?'Nodo que ordena':dynamic?'Nodo al mando':'Nodo que actúa');
 by('cellRule').hidden=s.mode!=='dynamic';by('metrics').classList.toggle('four',dynamic);
 const fault=by('mapReplicaFault');fault.hidden=s.mode!=='replicaMap';
 if(dynamic){
  for(const el of toolButtons)el.setAttribute('aria-pressed',String(el.dataset.tool===s.tool));
  by('addOne').disabled=s.pilots.length>=MAP.maxPilots;by('addGroup').disabled=s.pilots.length>=MAP.maxPilots;
  by('removeSelected').disabled=s.selected===null;
  const n=mapNetwork(s),cell=s.mode==='dynamic'&&cellOf(s,s.selected);
  if(s.mode==='replicaMap'){
   const target=n.ids.includes(s.selected)?s.selected:n.ids.at(-1);
   fault.disabled=!n.ids.length;fault.setAttribute('aria-pressed',String(n.delayed!==null));
   plain(fault,n.delayed!==null?'Dejar enviar a '+pilotLabel(n.delayed):target?'Retrasar a '+pilotLabel(target):'Retrasar a un piloto');
  }
  const byMode={
   dynamic:cell?pilotLabel(s.selected)+' · '+cell.id+' · al mando '+pilotLabel(cell.owner)+'. ◆ Núcleo; ● piloto.':'◆ Núcleo al mando; ● piloto. Las líneas punteadas conectan celdas vecinas con pilotos.',
   treeMap:s.selected===null?'◆ Núcleo único; ● piloto. Los repetidores aparecen en azul.':pilotLabel(s.selected)+(n.leader===s.selected?' simula todo el mapa.':n.relays?.includes(s.selected)?' retransmite; no simula el combate.':' envía a '+pilotLabel(new Map(n.edges).get(s.selected)??n.leader)+'. La línea amarilla sigue su ruta.'),
   replicaMap:'◆ Ordena entradas; ● simula una copia. '+(n.delayed!==null?'En rojo: falta la entrada de '+pilotLabel(n.delayed)+'.':'Ningún piloto tiene autoridad exclusiva sobre la simulación.'),
  };
  plain(by('adaptiveSelection'),byMode[s.mode]);
  plain(by('adaptiveHint'),s.tool==='add'?'Toca el mapa para añadir un piloto y fijar el foco.':s.selected===null?'Toca un piloto para seleccionarlo.':'Toca otro piloto para seleccionarlo o un punto vacío para '+(s.mode==='replicaMap'?'enviar su movimiento para el próximo turno.':'mover al seleccionado.'));
 }
 by('cellConfig').hidden=s.mode!=='cells';by('edgeLegend').hidden=s.mode!=='cells';by('fleetNote').hidden=s.mode!=='cells'||s.cellSize!==50;
 for(const n of sizeButtons)n.setAttribute('aria-pressed',String(Number(n.dataset.size)===cellSize));
 for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
 plain(by('modelTitle'),m.title);plain(by('modelBrief'),s.mode==='cells'&&s.cellSize===50?'Cinco nodos simulan cinco zonas contiguas. C cruza de la celda 1 a la 2: el mapa no cambia.':m.brief);plain(by('count'),pad(s.pulse));
 plain(by('current'),s.event);
 by('metrics').replaceChildren(...(dynamic?adaptiveMetrics(s):metrics(s)).map(([label,v])=>{
  const wrap=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=label;dd.textContent=v;wrap.append(dt,dd);return wrap;
 }));
 by('history').replaceChildren(...s.log.slice(1).map(x=>{
  const li=document.createElement('li'),b=document.createElement('b'),msg=document.createElement('span');
  b.textContent=pad(x.pulse);msg.textContent=x.message;li.append(b,msg);return li;
 }));
 const automatic=Boolean(timer);by('play').setAttribute('aria-pressed',String(automatic));
 by('play').disabled=s.done;by('step').disabled=s.done;
 plain(by('play'),automatic?'Ⅱ Pausar':'▶ Automático');
 const c=by('challenge');
 c.disabled=s.mode==='cells'?!s.done:s.mode==='lock'?(s.phase!=='collect'||s.ready.includes('D')):false;
 plain(c,dynamic?'':s.mode==='tree'&&!s.online?'Restablecer enlace B–C':s.mode==='lock'&&s.delayed?'Dejar enviar a D':m.challenge);
 if(s.mode!=='cells')c.setAttribute('aria-pressed',String(s.mode==='tree'?!s.online:s.delayed));
 else c.removeAttribute('aria-pressed');
 plain(by('again'),m.action??'');by('again').hidden=!s.done||s.mode==='cells';
 graph(s);
 if(dynamic)drawPilotView(s);
}
function stop(){if(timer!==null){clearInterval(timer);timer=null;}}
function pulse(){
 if(isMap(state)){if(!adaptivePulse(state)&&state.mode==='replicaMap')stop();}
 else advance(state);
 if(state.done||state.mode==='lock'&&state.delayed&&state.phase==='collect'&&state.ready.length===3)stop();
 render();
}
by('step').onclick=pulse;
by('play').onclick=()=>{if(timer!==null)stop();else if(!state.done)timer=setInterval(pulse,850);render();};
by('reset').onclick=()=>{stop();state=setupMode(state.mode);if(isMap(state))sharedMap=state;render();};
by('challenge').onclick=()=>{challenge(state);render();};
by('again').onclick=()=>{again(state);render();};
function openMap(mode){
 if(isMap(state)&&architecture(state)===mode)return;
 stop();
 if(!sharedMap)sharedMap=createMap(mapModes[mode]);
 else switchMapMode(sharedMap,mapModes[mode]);
 state=sharedMap;render();
}
by('centerScenario').onclick=()=>{
 if(state.mode!=='dynamic')return;
 stop();state=centerScenario(state.viewAspect);sharedMap=state;render();
};
for(const b of aspectBtns)b.onclick=()=>{if(isMap(state)){state.viewAspect=b.dataset.aspect;render();}};
by('showMap').onclick=()=>openMap(architecture(state));
by('showDiagram').onclick=()=>{
 if(!isMap(state))return;
 stop();state=setupMode(architecture(state));render();
};
by('mapReplicaFault').onclick=()=>{if(state.mode==='replicaMap'){toggleReplicaDelay(state);render();}};
for(const b of buttons)b.onclick=()=>{
 if(b.dataset.mode===architecture(state))return;
 if(isMap(state)){openMap(b.dataset.mode);return;}
 stop();state=setupMode(b.dataset.mode);render();
};
for(const b of sizeButtons)b.onclick=()=>{
 const count=Number(b.dataset.size);if(state.mode!=='cells'||cellSize===count)return;
 stop();cellSize=count;state=setupMode('cells');render();
};
for(const b of toolButtons)b.onclick=()=>{
 if(!isMap(state))return;
 state.tool=b.dataset.tool;
 render();
};
by('addOne').onclick=()=>{if(isMap(state)&&addPilots(state,1,state.focus,{spread:22}))render();};
by('addGroup').onclick=()=>{if(isMap(state)&&addPilots(state,5))render();};
by('removeSelected').onclick=()=>{if(isMap(state)&&removePilot(state,state.selected))render();};
by('map').addEventListener('click',e=>{
 if(!isMap(state))return;
 const svg=by('map'),matrix=svg.getScreenCTM();if(!matrix)return;
 const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
 const local=p.matrixTransform(matrix.inverse()),x=local.x/mapScale,y=local.y/mapScale;
 if(x<0||x>=MAP.w||y<0||y>=MAP.h)return;
 if(state.tool==='add')addPilots(state,1,{x,y});
 else{
  const near=nearestPilot(state,x,y,Math.max(45,10/mapScale/Math.abs(matrix.a)));
  if(near!==null){
   state.selected=near;state.focus={x,y};
   state.event=pilotLabel(near)+' seleccionado. Toca un punto vacío para moverlo.';
  }else if(state.selected!==null)movePilot(state,state.selected,{x,y});
 }
 render();
});
addEventListener('keydown',e=>{
 if(!by('frontierLab').hidden||!by('handoffLab').hidden||e.code!=='Space'||e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.target.closest?.('button,a,input,textarea,select,[contenteditable]'))return;
 e.preventDefault();if(!state.done)pulse();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&timer!==null){stop();render();}});
if(location.hash==='#celdas-vision'){state=centerScenario();sharedMap=state;}
render();
