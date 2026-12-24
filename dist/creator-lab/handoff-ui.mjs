import {createHandoff,SCENE,TYPES} from './handoff.mjs?v=92';
const by=id=>document.getElementById(id);
const names={owner:'Al mando',observer:'Copia remota',prepared:'Listo; no confirma',retired:'Entregó el mando'};
let sim=createHandoff();
const panel=by('handoffLab'),button=by('showHandoff');
const selected=()=>!panel.hidden;
const nav=[...document.querySelectorAll('[data-mode],#showMap,#showDiagram')];
let savedNav=[];

function open(){
 if(selected())return;
 savedNav=nav.map(el=>el.getAttribute('aria-pressed'));
 if(by('play').getAttribute('aria-pressed')==='true')by('play').click();
 panel.hidden=false;by('standardLab').hidden=true;
 by('showMap').setAttribute('aria-pressed','false');by('showDiagram').setAttribute('aria-pressed','false');
 button.setAttribute('aria-pressed','true');
 for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode==='cells'));
 render();
}
function close(){
 panel.hidden=true;by('standardLab').hidden=false;
 button.setAttribute('aria-pressed','false');
}
button.addEventListener('click',open);
for(const el of nav)el.addEventListener('click',()=>{
 if(!selected())return;
 close();
 nav.forEach((el,i)=>el.setAttribute('aria-pressed',savedNav[i]));
},{capture:true});
function element(tag,text){
 const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;
}
function stat(label,value){
 const el=element('div');el.append(element('dt',label),element('dd',value));return el;
}
function draw(s){
 const svg=by('handoffMap'),k=640/SCENE.width,mid=SCENE.border*k,x=s.ship.x*k,y=s.ship.y*k;
 const lanes=[['A',0],['B',mid]].map(([name,x])=>`
  <rect class="relay-zone ${s.active.includes(name)?'relay-zone-active':''}" x="${x+1}" y="1" width="${mid-2}" height="398" rx="10"/>
  <text class="relay-label" x="${x+22}" y="39">CELDA ${name}</text>
  <text class="relay-sub" x="${x+22}" y="61">${s.active.includes(name)?'SIMULA P01':'COPIA REMOTA'}</text>`).join('');
 const shooter=s.crew.find(p=>p.id===s.shot?.shooter),origin=shooter?[shooter.x*k,shooter.y*k]:null;
 const hit=s.shot?`<path class="relay-shot" d="M${origin[0]},${origin[1]} L${x},${y}"/>`:'';
 const progress=s.shot?.progress??0;
 const projectile=s.shot&&!s.impacts?`<circle data-shot="${s.shot.id}" class="relay-projectile" r="5" cx="${origin[0]+(x-origin[0])*progress}" cy="${origin[1]+(y-origin[1])*progress}"/>`:'';
 const peers=s.crew.filter(p=>p.node),authority=peers.find(p=>p.node===s.active[0]);
 const wire=`<path class="relay-network ${s.linked?'':'relay-network-paused'}" d="M${peers[0].x*k},${peers[0].y*k} L${peers[1].x*k},${peers[1].y*k}"/>`;
 const owner=authority?`<path class="relay-command" data-authority="${authority.id}" d="M${authority.x*k},${authority.y*k} L${x},${y}"/>`:'';
 const pilot=(p)=>{
  const anchor=p.node?'middle':'end',labelY=p.node?-21:5,labelX=p.node?0:-18;
  const mark=p.node?'<path class="relay-simulator" d="M0,-13 L13,0 0,13 -13,0Z"/>':'<path class="relay-attacker" d="M0,-11 L10,8 L0,4 -10,8Z" transform="rotate(52)"/>';
  return `<g transform="translate(${p.x*k},${p.y*k})" data-pilot-id="${p.id}"><title>${p.id} · ${p.role}</title>${mark}<text class="relay-pilot-label" text-anchor="${anchor}" x="${labelX}" y="${labelY}">${p.id} · ${p.role}</text></g>`;
 };
 svg.innerHTML=lanes+`<path class="relay-border" d="M${mid} 0V400"/>
 <path class="relay-track" d="M${SCENE.startX*k} ${y}H${SCENE.crossX*k}"/>
 ${wire}${owner}${hit}${projectile}${s.crew.map(pilot).join('')}
 <g data-ship="P01" data-pilot-id="P01" data-x="${s.ship.x}" transform="translate(${x},${y})"><title>P01 · Nave que cruza</title><circle class="relay-ring" r="21"/><path class="relay-pilot" d="M0,-12 L10,8 L0,4 -10,8 Z" transform="rotate(90)"/><text class="relay-pilot-label" text-anchor="middle" y="42">P01 · ${s.ship.shield}%</text></g>
 <text class="relay-sub" x="24" y="372">MAPA · 3,200 × 2,000</text>`;
 svg.setAttribute('aria-label','Cuatro pilotos: P02 simula A, P03 simula B, P04 ataca a P01. P01 en x '+s.ship.x+', escudo '+s.ship.shield+'%. '+(authority?'Mando '+authority.id:'Mando en tránsito'));
}
const nodeLabel=(s,id)=>s.crew.find(p=>p.node===id)?.id??id;
function render(){
 const s=sim.inspect();
 for(const [id,label] of [['cutHandoff',s.linked?'Pausar enlace A–B':'Restaurar enlace A–B'],['handoffPulseLabel',String(s.tick).padStart(2,'0')]])by(id).textContent=label;
 by('cutHandoff').setAttribute('aria-pressed',String(!s.linked));
 by('delayPosition').setAttribute('aria-pressed',String(s.lag));by('delayPosition').disabled=s.started;
 by('startHandoff').disabled=s.started;by('impactTiming').disabled=s.started;
 by('stepHandoff').disabled=!s.started||!s.queue.length;
 by('resendImpact').disabled=!s.started;
 const ownership=s.active.length?'Mando: '+s.active[0]+' · '+s.crew.find(p=>p.node===s.active[0]).id+'.':'Mando en tránsito; se conserva la última posición.';
 by('handoffStatus').textContent=ownership+' '+(!s.linked?'El enlace entre celdas está en pausa.':'P01 conserva su identidad al cruzar.');
 by('handoffMetrics').replaceChildren(stat('Escudo',s.ship.shield+'%'),stat('Cambios de mando',s.handoffs),stat('Impactos aplicados',s.impacts),stat('Duplicados ignorados',s.ignored));
 by('handoffNodes').replaceChildren(...s.nodes.map(n=>{
  const card=element('section');card.className='relay-node';card.dataset.relay=n.id;
  const h=element('h3','Lo que sabe '+n.id+' · '+s.crew.find(p=>p.node===n.id).id),state=element('p',names[n.role]);
  state.className='relay-node-state';state.dataset.owner=String(n.role==='owner');
  const dl=element('dl'),ship=n.ship,stage=ship?'x '+ship.x+' · y '+ship.y:'Sin copia';
  dl.append(stat('Posición de P01',stage),stat('Escudo conocido',ship?ship.shield+'%':'—'),stat('Versión del mando',ship?ship.epoch:'—'),stat('Impactos en espera',n.pending));
  card.append(h,state,dl);return card;
 }));
 by('handoffQueue').replaceChildren(...(s.queue.length?s.queue.map(m=>element('li',nodeLabel(s,m.from)+' → '+nodeLabel(s,m.to)+' · '+TYPES[m.type]+(m.held?' · retenido':' · pulso '+(m.due-1)))):[element('li','No hay mensajes pendientes.')]));
 by('handoffEvents').replaceChildren(...s.events.map(e=>{
  const li=element('li');li.dataset.event=e.kind;li.append(element('b',String(e.tick).padStart(2,'0')),element('span',e.text));return li;
 }));
 draw(s);
}
by('startHandoff').onclick=()=>{sim.start({impact:by('impactTiming').value});render();};
by('stepHandoff').onclick=()=>{sim.advance();render();};
by('resendImpact').onclick=()=>{sim.resend();render();};
by('delayPosition').onclick=()=>{sim.toggleLag();render();};
by('cutHandoff').onclick=()=>{sim.toggleLink();render();};
by('resetHandoff').onclick=()=>{sim=createHandoff();render();};
addEventListener('keydown',e=>{
 if(selected()&&e.code==='Space'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!e.target.closest?.('button,a,input,textarea,select,[contenteditable]')&&!by('stepHandoff').disabled){
  e.preventDefault();sim.advance();render();
 }
});
if(location.hash==='#cruce-bajo-fuego')open();
