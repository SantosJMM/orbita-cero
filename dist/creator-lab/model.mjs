export const pilots=['A','B','C','D'];
export const models={
 tree:{title:'Árbol de retransmisión',brief:'Solo A simula. B ahorra ancho de banda a A al retransmitir para C.',challenge:'Cortar enlace B–C',action:'Preparar otro disparo',idle:'Pulsa «Siguiente pulso» para enviar el disparo de C a través de B.'},
 cells:{title:'Celdas en un mismo mapa',brief:'A simula el oeste y B el este. La autoridad cambia al cruzar, no la partida.',challenge:'Repetir entrega',action:'Cruzar la frontera',idle:'La nave C está en el oeste. Cada pulso acerca su cruce y el relevo de autoridad.'},
 lock:{title:'Simulación replicada',brief:'B ordena las entradas. Cada piloto ejecuta el mismo turno en su propia copia.',challenge:'Retrasar a D',action:'Preparar otro turno',idle:'Avanza un pulso para recoger entradas. Retrasa a D para ver cómo se detiene el turno.'},
};
const plain=()=>Object.fromEntries(pilots.map(k=>[k,0]));
export function setup(mode,{cellSize=8}={}){
 const s={mode,pulse:0,event:models[mode].idle,log:[],links:[],focus:[],done:false};
 if(mode==='tree')Object.assign(s,{phase:'send',online:true,reserve:false,redial:0,rev:0,known:plain(),hits:0,order:1,lastOrder:0});
 if(mode==='cells')Object.assign(s,{phase:0,owner:'A',lease:1,x:145,cellSize:[4,8,50].includes(cellSize)?cellSize:8,core:'En el dron',kills:0,delivered:[],dupes:0});
 if(mode==='lock')Object.assign(s,{phase:'collect',delayed:false,tick:0,ready:[],copies:Object.fromEntries(pilots.map(k=>[k,40])),executed:[],waits:0,commands:{A:2,B:1,C:3,D:-1}});
 return s;
}
const numbered=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+'-'+String(i+1).padStart(2,'0'));
export function cellGroups(s){
 const fleet=s.cellSize===50;
 const west=fleet?['A',...numbered('C1',8)]:s.cellSize===4?['A']:['A','E','F'];
 const east=fleet?['B',...numbered('C2',9)]:s.cellSize===4?['B','D']:['B','D','G','H'];
 (s.owner==='A'?west:east).push('C');
 const groups=[
  {name:fleet?'Celda 1':'Oeste',authority:'A',pilots:west},
  {name:fleet?'Celda 2':'Este',authority:'B',pilots:east},
 ];
 if(fleet)for(const [n,authority] of [[3,'I'],[4,'J'],[5,'K']])
  groups.push({name:'Celda '+n,authority,pilots:[authority,...numbered('C'+n,9)]});
 return groups;
}
export function cellRoster(s){
 const [west,east]=cellGroups(s);
 return {west:west.pilots,east:east.pilots};
}
function record(s,message,links=[],focus=[]){
 s.event=message;s.links=links;s.focus=focus;s.log.unshift({pulse:s.pulse,message});s.log.splice(14);
}
export function metrics(s){
 if(s.mode==='tree')return [['Autoridad','A'],['Disparos confirmados',s.hits],['Estado visto por C','v'+s.known.C]];
 if(s.mode==='cells'){
  const {west,east}=cellRoster(s);
  const groups=cellGroups(s);
  const counts=s.cellSize===50?['Pilotos por celda',groups.map(g=>g.pilots.length).join(' / ')]:['Oeste / Este',west.length+' / '+east.length];
  return [counts,['Mando de C',s.owner+' / época '+s.lease],['Entregas únicas',s.delivered.length]];
 }
 return [['Turno confirmado',s.tick],['Entradas recibidas',s.ready.length+'/4'],['Copias al día',s.executed.length+'/4']];
}
function tree(s){
 if(!s.online&&!s.reserve&&(s.phase==='send'||s.phase==='last')){
  if(!s.redial++){record(s,'C perdió su enlace con B. Abre una ruta directa a A.',[],['C']);return;}
  s.reserve=true;
 }
 const route=s.reserve?'A':'B';
 switch(s.phase){
 case 'send':
  s.phase=route==='A'?'apply':'forward';
  record(s,'C envía la orden de disparo #'+s.order+' a '+route+'.',[['C',route,'orden']],['C']);break;
 case 'forward':
  s.phase='apply';record(s,'B reenvía la orden a A. No calcula daño.',[['B','A','orden']],['B']);break;
 case 'apply':
  if(s.lastOrder<s.order){s.lastOrder=s.order;s.hits++;s.rev++;}
  s.known.A=s.rev;s.phase='fan';
  record(s,'A aplica el disparo una vez y confirma el estado v'+s.rev+'.',[],['A']);break;
 case 'fan':
  s.known.B=s.known.D=s.rev;s.phase='last';
  record(s,'A envía v'+s.rev+' a B y D.',[['A','B','estado'],['A','D','estado']],['A']);break;
 case 'last':
  s.known.C=s.rev;s.done=true;
  record(s,route+' entrega v'+s.rev+' a C. Los cuatro ven el mismo estado.',[[route,'C','estado']],['C']);break;
 }
}
function cells(s){
 const fleet=s.cellSize===50;
 switch(++s.phase){
 case 1:s.x=214;record(s,'C se acerca a la frontera. A sigue moviendo su nave.',[],['A','C']);break;
 case 2:s.x=273;record(s,'C entra en la franja compartida. B recibe una copia visual, pero A sigue moviendo la nave.',[['A','B','posición']],['A','B']);break;
 case 3:s.x=307;record(s,'C toca la frontera. A prepara el traspaso: posición, rumbo, vida y carga.',[['A','B','solicitud']],['A','B']);break;
 case 4:s.owner='B';s.lease++;s.x=357;record(s,'B confirma el relevo de C. '+(fleet?'Celdas 1 y 2: 9 y 11 pilotos. Las otras tres siguen con 10.':'Oeste y este quedan con '+cellRoster(s).west.length+' y '+cellRoster(s).east.length+' pilotos.')+' Solo B simula C.',[['B','A','confirmación']],['B','C']);break;
 case 5:s.x=389;s.kills++;s.core='Libre';record(s,'Pilotos de ambos lados pueden atacar. A reenvía su impacto y B, que controla al dron, confirma un solo derribo.',[['A','B','impacto'],['C','B','orden']],['A','B','C']);break;
 case 6:s.x=421;s.core='A bordo de C';record(s,'C recoge el núcleo. A solo ve la copia que le manda B.',[['B','A','estado']],['C']);break;
 case 7:s.x=495;s.core='Entregado';s.delivered.push('NC-01');s.done=true;record(s,'B confirma la entrega NC-01. Ya puedes simular la llegada del mismo mensaje otra vez.',[['B','A','entrega']],['B','C']);break;
 }
}
function lock(s){
 if(s.phase==='collect'){
  const missing=s.delayed?'D':null;
  const incoming=pilots.filter(p=>p!==missing&&!s.ready.includes(p));
  s.ready.push(...incoming);
  if(s.ready.length!==4){s.waits++;record(s,'B espera la entrada de D. Ninguna copia avanza el turno.',incoming.filter(x=>x!=='B').map(p=>[p,'B','entrada']),['B','D']);return;}
  s.phase='order';
  record(s,'B ya tiene las cuatro entradas del turno '+(s.tick+1)+'.',incoming.filter(x=>x!=='B').map(p=>[p,'B','entrada']),['B']);return;
 }
 if(s.phase==='order'){
  s.phase='run';record(s,'B difunde el mismo lote ordenado: A, B, C, D.',pilots.filter(p=>p!=='B').map(p=>['B',p,'lote']),['B']);return;
 }
 for(const p of pilots){
  for(const entry of pilots)s.copies[p]+=s.commands[entry];
  s.executed.push(p);
 }
 s.tick++;s.done=true;
 record(s,'Los cuatro ejecutan el turno '+s.tick+' en su propia copia. Todos obtienen posición '+s.copies.A+'.',[],pilots);
}
export function advance(s){
 if(s.done)return;
 s.pulse++;
 ({tree,cells,lock})[s.mode](s);
}
export function challenge(s){
 if(s.mode==='tree'){
  s.online=!s.online;if(s.online){s.reserve=false;s.redial=0;}
  record(s,s.online?'Enlace B–C restablecido.':'Se cortó el enlace B–C. A sigue al mando.',[],['B','C']);
 }
 if(s.mode==='cells'&&s.delivered.includes('NC-01')){
  s.dupes++;
  record(s,'B reconoce NC-01: ignora el duplicado. El total sigue en 1.',[['A','B','duplicado']],['B']);
 }
 if(s.mode==='lock'){
  s.delayed=!s.delayed;
  record(s,s.delayed?'La próxima entrada de D se retendrá.':'D vuelve a enviar. Avanza un pulso para recibir su entrada.',[],['D']);
 }
}
export function again(s){
 if(!s.done)return;
 if(s.mode==='tree'){s.order++;s.phase='send';s.done=false;s.event='C tiene lista la orden #'+s.order+'.';}
 if(s.mode==='lock'){s.phase='collect';s.done=false;s.ready=[];s.executed=[];s.event='Preparado el turno '+(s.tick+1)+'.';}
 s.links=[];s.focus=[];
}
