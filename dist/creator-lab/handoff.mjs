import {createWire} from './mock-wire.mjs?v=92';

export const SCENE=Object.freeze({width:3200,height:2000,border:1600,y:940,startX:1510,crossX:1720,shield:100,damage:25});
export const CREW=Object.freeze([
 Object.freeze({id:'P02',node:'A',x:870,y:580,role:'Simulador A'}),
 Object.freeze({id:'P03',node:'B',x:2350,y:580,role:'Simulador B'}),
 Object.freeze({id:'P04',node:null,x:1190,y:1310,role:'Atacante'}),
]);
const FLIGHT=[1570,1640,SCENE.crossX];
const ATTACKER=CREW[2].id;
export const TYPES=Object.freeze({position:'Posición',prepare:'Preparar relevo',ready:'Listo para recibir',commit:'Entregar mando',impact:'Impacto'});
const HIT=Object.freeze({id:'I-01',shooter:ATTACKER,ship:'P01',damage:SCENE.damage});
const initial=()=>({id:'P01',x:SCENE.startX,y:SCENE.y,shield:SCENE.shield,epoch:1,seq:0,applied:[]});
const replicate=(s,now)=>({...structuredClone(s),observedAt:now});
const snapshotKey=s=>[s.epoch,s.seq];

function createNode(id,wire,report,first=null){
 const other=id==='A'?'B':'A';
 let ship=first,role=ship?'owner':'observer',awaiting=false,prepared=null;
 const pending=[];
 const send=(type,body,options)=>wire.send(id,other,type,body,options);
 function publish(delay=1){send('position',replicate(ship,wire.tick),{delay});}
 function adoptSnapshot(s){
  if(ship){
   const [epoch,seq]=snapshotKey(ship);
   if(s.epoch<epoch||s.epoch===epoch&&s.seq<=seq){report('stale',id+' descarta una posición vieja de '+s.id+'.');return;}
  }
  ship=structuredClone(s);
 }
 function hit(m){
  if(m.body.ship!=='P01')return;
  if(role==='retired'){
   send('impact',m.body);
   report('forward',id+' reenvía '+m.body.id+' a B sin tocar el escudo.');
  }else if(role!=='owner'){
   pending.push(m);
   report('buffer',id+' guarda '+m.body.id+' hasta recibir el mando.');
  }else if(ship.applied.includes(m.body.id)){
   report('duplicate',id+' descarta '+m.body.id+': ese impacto ya se aplicó.');
  }else{
   ship.applied.push(m.body.id);ship.shield=Math.max(0,ship.shield-m.body.damage);ship.seq++;
   publish();
   report('impact',id+' confirma '+m.body.id+'. Escudo: '+ship.shield+'%.');
  }
 }
 wire.onMessage(id,m=>{
  if(m.type==='impact'){hit(m);return;}
  if(m.from!==other)return;
  switch(m.type){
   case 'position':
    if(role!=='owner')adoptSnapshot(m.body);
    else if(m.body.epoch<ship.epoch)report('stale',id+' descarta una posición del mando anterior.');
    break;
   case 'prepare':
    if(role==='observer'&&m.body.epoch===2){
     prepared=m.body.epoch;role='prepared';send('ready',{epoch:prepared});
     report('prepared',id+' prepara el relevo. A todavía tiene el mando.');
    }
    break;
   case 'ready':
    if(id==='A'&&role==='owner'&&awaiting&&m.body.epoch===2){
     awaiting=false;role='retired';
     send('commit',{state:{...replicate(ship,wire.tick),epoch:2,seq:0},cut:wire.tick});
     report('cut','A deja de confirmar. La entrega del mando viaja a B.');
    }
    break;
   case 'commit':
    if(id==='B'&&role==='prepared'&&m.body.state.epoch===prepared){
     ship=structuredClone(m.body.state);role='owner';
     report('handoff','B recibe el estado final y toma el mando de P01.');
     publish();
     for(const buffered of pending.splice(0))hit(buffered);
    }
    break;
  }
 });
 return {
  seed(){if(id==='A'&&role==='owner')publish();},
  moveTo(x,{lag=0}={}){
   if(id!=='A'||role!=='owner')return false;
   const crossed=ship.x<SCENE.border&&x>=SCENE.border;
   ship.x=x;ship.seq++;publish(1+(crossed?lag:0));
   if(crossed){
    awaiting=true;send('prepare',{epoch:2});
    report('cross','P01 cruza el borde. P02 (A) sigue al mando hasta el corte.');
   }
   return true;
  },
  inspect(){return structuredClone({id,role,ship,pending:pending.length});}
 };
}

export function createHandoff(){
 const events=[];
 let wire;
 const report=(kind,text)=>events.push({tick:wire.tick,kind,text});
 wire=createWire({onEvent:(kind,m)=>{
  const dir=m.from+' → '+m.to;
  report(kind,dir+' · '+TYPES[m.type]+(m.type==='impact'?' '+m.body.id:''));
 }});
 const A=createNode('A',wire,report,initial()),B=createNode('B',wire,report);
 A.seed();wire.advance();
 events.length=0;
 report('start','P01 empieza en A. B conoce su última posición, pero no tiene el mando.');
 let started=false,duplicate=false,lag=false,startAt=null,impactAt=null;
 return {
  start({impact='before'}={}){
   if(started)return false;
   if(!['before','during'].includes(impact))throw new Error('Invalid impact timing');
   started=true;startAt=wire.tick;impactAt=impact==='before'?2:5;
   report('fire',ATTACKER+' dispara a P01. El evento '+HIT.id+' va primero a P02 (A).');
   wire.send(ATTACKER,'A','impact',HIT,{delay:impactAt});
   return true;
  },
  resend(){
   if(!started)return false;
   duplicate=true;
   wire.send(ATTACKER,'B','impact',HIT);
   report('retry','El juego reenvía el mismo evento I-01 a B.');
   return true;
  },
  toggleLink(){
   wire.setLink(!wire.linked);
   report('link',wire.linked?'Enlace A–B restaurado: la cola vuelve a avanzar.':'Enlace A–B en pausa: los mensajes entre los nodos quedan retenidos.');
  },
  toggleLag(){
   if(started)return false;
   lag=!lag;
   report('lag',lag?'La posición del cruce se entregará con 5 pulsos extra.':'La posición del cruce vuelve al tiempo normal.');
   return true;
  },
  advance(){
   wire.advance(now=>{
    const position=started?FLIGHT[now-startAt-1]:undefined;
    if(position!==undefined)A.moveTo(position,{lag:lag?5:0});
   });
  },
  inspect(){
   const nodes=[A.inspect(),B.inspect()];
   const elapsed=started?wire.tick-startAt:0;
   const shot=started?{id:HIT.id,shooter:ATTACKER,progress:Math.min(1,elapsed/impactAt)}:null;
   const active=nodes.filter(n=>n.role==='owner');
   const latest=nodes.map(n=>n.ship).filter(Boolean).sort((a,b)=>b.epoch-a.epoch||b.seq-a.seq)[0];
   return {tick:wire.tick-1,nodes,crew:CREW,shot,active:active.map(n=>n.id),ship:latest,linked:wire.linked,queue:wire.inspect(),started,duplicate,lag,
    impacts:events.filter(e=>e.kind==='impact').length,handoffs:events.filter(e=>e.kind==='handoff').length,
    ignored:events.filter(e=>e.kind==='duplicate').length,stale:events.filter(e=>e.kind==='stale').length,
    events:events.slice(-26).reverse().map(e=>({...e,tick:e.tick-1}))};
  }
 };
}
