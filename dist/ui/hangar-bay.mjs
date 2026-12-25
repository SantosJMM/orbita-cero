// Shows the saved career in the hangar bay. The Worker supplies the numbers;
// ships and modules come from the same catalog as the flight.
import {DEFAULT_SHIP,MODULES,SHIP_PROFILES,moduleAt,ownsShip} from '../cells/ships/loadout.mjs?v=108';

const ART={vigia:'./art/hangar/vigia.png?v=1',saeta:'./art/hangar/saeta.svg?v=1',bastion:'./art/hangar/bastion.svg?v=1'};
const TOP_LEVEL=3;
const highest=field=>Math.max(...Object.values(SHIP_PROFILES).map(s=>s[field]));
const cost=n=>n.toLocaleString('es',{useGrouping:'always'})+' cr.';
const make=(tag,props={},...kids)=>{const el=Object.assign(document.createElement(tag),props);el.append(...kids);return el;};

export function shipGauges(id,level=0){
 const s=SHIP_PROFILES[id],bonus=MODULES[moduleAt('shieldModule',level)]?.shieldBonus??0,pace=Math.round((s.speed-1)*100);
 return [
  {name:'Casco',part:s.hull/highest('hull'),value:String(s.hull)},
  {name:'Escudo',part:(s.shield+bonus)/(highest('shield')+bonus),value:String(s.shield+bonus)},
  {name:'Bodega',part:s.hold/highest('hold'),value:String(s.hold)},
  {name:'Velocidad',part:s.speed/highest('speed'),value:pace?(pace>0?'+':'−')+Math.abs(pace)+' %':'Normal'},
 ];
}
// `me` is null for a pilot who has not flown yet.
export function bayView(me,shown){
 const current=Object.hasOwn(SHIP_PROFILES,me?.ship??'')?me.ship:DEFAULT_SHIP,id=shown??current;
 const mine=x=>x===current||ownsShip(me?.ships,x),sold=me?.delivered??0,level=me?.shield??0;
 return {
  id,name:SHIP_PROFILES[id].name,
  role:SHIP_PROFILES[id].role+(id===current?'':mine(id)?'. Es tuya: cámbiala en la estación.':'. Se compra en la estación.'),
  money:cost(me?.credits??0),sold:sold===1?'1 núcleo vendido':sold+' núcleos vendidos',
  gauges:shipGauges(id,level),
  modules:[['Escudo',level],['Arma',me?.weapon??0]].map(([name,n])=>({name,level:n,text:n?'Nivel '+n+' de '+TOP_LEVEL:'Sin mejoras'})),
  fleet:Object.entries(SHIP_PROFILES).map(([key,s])=>({id:key,name:s.name,mine:mine(key),note:key===current?'En uso':mine(key)?'Tuya':cost(s.price)})),
 };
}
export function mountHangarBay(by){
 let me=null,shown=null;
 function paint(){
  const v=bayView(me,shown);
  by('bayShip').textContent=v.name;by('bayRole').textContent=v.role;
  by('bayMoney').textContent=v.money;by('baySold').textContent=v.sold;
  for(const el of [by('bayCraft'),by('bayShade')])el.setAttribute('href',ART[v.id]);
  by('bayGauges').replaceChildren(...v.gauges.map(g=>{
   const fill=make('i');fill.style.width=Math.round(g.part*100)+'%';
   return make('div',{},make('dt',{textContent:g.name}),make('dd',{className:'bar'},fill),make('dd',{textContent:g.value}));
  }));
  by('bayModules').replaceChildren(...v.modules.map(m=>{
   const pips=make('div',{className:'pips'});
   for(let i=0;i<TOP_LEVEL;i++)pips.append(make('i',{className:i<m.level?'on':''}));
   return make('div',{},make('strong',{textContent:m.name}),make('span',{textContent:m.text}),pips);
  }));
  for(const b of by('bayFleet').children){
   const ship=v.fleet.find(s=>s.id===b.dataset.ship);
   b.classList.toggle('far',!ship.mine);b.setAttribute('aria-pressed',String(ship.id===v.id));b.lastChild.textContent=ship.note;
  }
 }
 by('bayFleet').replaceChildren(...Object.entries(SHIP_PROFILES).map(([id,s])=>{
  const b=make('button',{type:'button'},make('img',{src:ART[id],alt:''}),make('span',{textContent:s.name}),make('small'));
  b.dataset.ship=id;b.onclick=()=>{shown=id;paint();};return b;
 }));
 paint();
 return {
  show(career){me=career;by('bayNote').textContent='';paint();},
  // Never show a zero balance that is only a failed request.
  fail(){if(!me)by('bayMoney').textContent=by('baySold').textContent='';by('bayNote').textContent='No se pudo cargar tu progreso. Está a salvo; vuelve a intentarlo más tarde.';},
 };
}
