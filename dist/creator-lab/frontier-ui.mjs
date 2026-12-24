import {createFrontier,WORLD} from './frontier.mjs?v=92';
const by=id=>document.getElementById(id);
const panel=by('frontierLab'),toggle=by('showFrontier');
const previous=[...document.querySelectorAll('[data-mode],#showMap,#showDiagram,#showHandoff')];
const views=[...document.querySelectorAll('[data-frontier-view]')];
let world=createFrontier(),view='all',timer=null,saved=[];
const current=()=>!panel.hidden;
const halt=()=>{if(timer!==null){clearInterval(timer);timer=null;}};
function open(){
 if(current())return;
 if(!by('handoffLab').hidden)by('showDiagram').click();
 if(by('play').getAttribute('aria-pressed')==='true')by('play').click();
 saved=previous.map(el=>el.getAttribute('aria-pressed'));
 for(const el of previous)el.setAttribute('aria-pressed',String(el.dataset.mode==='cells'));
 by('standardLab').hidden=true;panel.hidden=false;toggle.setAttribute('aria-pressed','true');render();
}
function close(){
 halt();panel.hidden=true;by('standardLab').hidden=false;toggle.setAttribute('aria-pressed','false');
 previous.forEach((el,i)=>el.setAttribute('aria-pressed',saved[i]));
}
toggle.onclick=open;
for(const el of previous)el.addEventListener('click',()=>{if(current())close();},{capture:true});
const stageNames={idle:'En estación',hunt:'Buscando núcleo',return:'De regreso con un núcleo'};
const mark=(item,css,shape,tag=item.id,offset=25)=>`<g class="${css}" transform="translate(${item.x*.2},${item.y*.2})"><title>${tag}</title>${shape}<text y="${offset}" text-anchor="middle">${tag}</text></g>`;
const svgShip='<path d="M0,-10L8,7 0,3 -8,7Z"/>';
function draw(s){
 const local=s.states.find(c=>c.id===view);
 const tiles=s.states.map((c,i)=>{
  const x=i*320,remote=local&&local.id!==c.id;
  return `<rect class="frontier-tile ${remote?'frontier-distant':''}" x="${x+1}" y="1" width="318" height="398" rx="10"/>
  <text class="frontier-zone" x="${x+20}" y="36">CELDA ${c.id} · ${c.sim.id}</text>
  <text class="frontier-caption" x="${x+20}" y="56">${remote?'RADAR REMOTO':'AUTORIDAD LOCAL'}</text>`;
 }).join('');
 const fixed=s.states.map(c=>mark(c.station,'frontier-station','<rect x="-15" y="-10" width="30" height="20" rx="5"/><circle r="4"/>',c.station.id,30)+
  mark(c.sim,'frontier-simulator','<path d="M0,-10 L10,0 0,10 -10,0Z"/>',c.sim.id,24)).join('');
 let entities='',rays='';
 for(const c of s.states){
  const detailed=!local||local.id===c.id;
  const data=detailed?c:local.peer;
  if(!data)continue;
  const npc=data.npc,p=data.pilot,ground=detailed?data.cores.filter(k=>k.state==='ground'):data.cores;
  const muted=detailed?'':' frontier-remote';
  if(detailed&&c.shot){
   const {x1,y1,x2,y2}=c.shot;
   rays+=`<path class="frontier-ray" d="M${x1*.2},${y1*.2} L${x2*.2},${y2*.2}"/>`;
  }
  if(npc)entities+=mark(npc,'frontier-npc'+muted,'<path d="M0,-10L10,-2 6,9 -6,9 -10,-2Z"/>',detailed?npc.id+' · '+npc.hp+'/'+npc.maxHp:npc.id,-18);
  for(const k of ground)entities+=mark(k,'frontier-core'+muted,'<path d="M0,-8L7,0 0,8 -7,0Z"/>',k.id,-16);
  const cargo=detailed&&p.cargo?'<circle class="frontier-cargo" cx="12" cy="-9" r="4"/>':'';
  entities+=mark(p,'frontier-pilot'+muted,svgShip+cargo,p.id+(detailed&&p.cargo?' + '+p.cargo:''),-18);
 }
 by('frontierMap').innerHTML=tiles+'<path class="relay-border" d="M320 0V400"/>'+fixed+rays+entities;
 by('frontierMap').setAttribute('aria-label',view==='all'?'Vista general de dos celdas, con '+s.states.filter(c=>c.npc).length+' drones activos.':'Radar de la celda '+view+'.');
}
function stat(name,value){
 const box=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
 dt.textContent=name;dd.textContent=value;box.append(dt,dd);return box;
}
function render(){
 const s=world.inspect(),local=s.states.find(c=>c.id===view);
 for(const btn of views)btn.setAttribute('aria-pressed',String(btn.dataset.frontierView===view));
 for(const [i,id] of ['sendPilotA','sendPilotB'].entries())by(id).disabled=s.states[i].pilot.stage!=='idle';
 by('frontierPulse').textContent=String(s.tick).padStart(2,'0');
 by('frontierAuto').textContent=timer===null?'Automático':'Pausar';
 by('frontierAuto').setAttribute('aria-pressed',String(timer!==null));
 by('frontierLink').textContent=s.linked?'Pausar enlace de radar':'Restaurar enlace de radar';
 by('frontierLink').setAttribute('aria-pressed',String(!s.linked));
 const radar=local?(local.peer?'Último radar de la otra celda: pulso '+local.peer.tick+'.':'La otra celda aún no ha enviado su radar.'):'La vista general muestra lo que pasa en ambas celdas.';
 by('frontierStatus').textContent=radar+(s.linked?'':' Enlace en pausa; la simulación local sigue.');
 by('frontierMetrics').replaceChildren(stat('NPC activos',s.states.filter(c=>c.npc).length),stat('Núcleos entregados',s.delivered),stat('Créditos de prueba',s.credits),stat('Mensajes retenidos',s.held));
 by('frontierCells').replaceChildren(...s.states.map(c=>{
  const box=document.createElement('section'),h=document.createElement('h3'),dl=document.createElement('dl');
  box.className='relay-node';h.textContent=c.pilot.id+' · Celda '+c.id;
  dl.append(stat('Misión',stageNames[c.pilot.stage]),stat('Carga',c.pilot.cargo??'Vacía'),stat('Créditos',c.pilot.credits));
  box.append(h,dl);return box;
 }));
 by('frontierLog').replaceChildren(...s.events.map(e=>{
  const row=document.createElement('li'),tick=document.createElement('b'),msg=document.createElement('span');
  row.dataset.kind=e.kind;tick.textContent=String(e.tick).padStart(2,'0');msg.textContent=e.text;row.append(tick,msg);return row;
 }));
 draw(s);
}
function advance(){world.advance();render();}
by('frontierStep').onclick=advance;
by('frontierAuto').onclick=()=>{if(timer===null)timer=setInterval(advance,620);else halt();render();};
by('frontierReset').onclick=()=>{halt();world=createFrontier();render();};
by('frontierLink').onclick=()=>{world.toggleLink();render();};
by('sendPilotA').onclick=()=>{world.dispatch('A');render();};
by('sendPilotB').onclick=()=>{world.dispatch('B');render();};
for(const btn of views)btn.onclick=()=>{view=btn.dataset.frontierView;render();};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&timer!==null){halt();render();}});
addEventListener('keydown',e=>{
 if(!current()||e.code!=='Space'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.target.closest?.('button,select,input,a,textarea,[contenteditable]'))return;
 e.preventDefault();advance();
});
if(location.hash==='#mundo-vivo')open();
