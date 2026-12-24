import {createWire} from './mock-wire.mjs?v=92';

export const WORLD={width:3200,height:2000,border:1600,reward:25,range:190};
const cells={
 A:{node:'P02',pilot:'P01',station:[380,1450],spawn:[1000,680],sign:1,first:1},
 B:{node:'P03',pilot:'P04',station:[2820,1450],spawn:[2200,680],sign:-1,first:2}
};
const pattern=[[0,0],[85,40],[140,135],[70,230],[-30,165],[-80,55]];
const moveToward=(p,[x,y],speed)=>{
 const d=Math.hypot(x-p.x,y-p.y);
 if(d<=speed){p.x=x;p.y=y;return true;}
 p.x+=(x-p.x)*speed/d;p.y+=(y-p.y)*speed/d;return false;
};

function cellSimulator(id,wire,log){
 const c=cells[id],other=id==='A'?'B':'A';
 const pilot={id:c.pilot,x:c.station[0],y:c.station[1],credits:0,stage:'idle',cargo:null};
 const station={id:'Estación '+id,x:c.station[0],y:c.station[1]};
 const sim={id:c.node,x:c.station[0],y:430};
 let npc=null,seq=0,nextSpawn=c.first,shot=null,peer=null;
 const cores=[];
 const emit=(kind,text)=>log(id,kind,text);
 wire.onMessage(id,m=>{
  if(m.from===other&&m.type==='radar'&&(!peer||peer.tick<m.body.tick))peer=m.body;
 });
 function publicState(){
  return structuredClone({id,pilot:{id:pilot.id,x:pilot.x,y:pilot.y},
   npc:npc&&{id:npc.id,x:npc.x,y:npc.y},
   cores:cores.filter(k=>k.state==='ground').map(k=>({id:k.id,x:k.x,y:k.y})),tick:wire.tick});
 }
 function pickup(core){
  if(core.state!=='ground'||pilot.cargo)return false;
  core.state='carried';core.owner=pilot.id;pilot.cargo=core.id;pilot.stage='return';
  emit('pickup',pilot.id+' recoge '+core.id+'. Vuelve a la estación '+id+'.');
  return true;
 }
 function deliver(coreId){
  const k=cores.find(o=>o.id===coreId);
  if(!k||k.state!=='carried'||k.owner!==pilot.id||pilot.cargo!==coreId||Math.hypot(pilot.x-station.x,pilot.y-station.y)>2)return false;
  k.state='delivered';pilot.cargo=null;pilot.credits+=WORLD.reward;pilot.stage='idle';
  emit('deliver',pilot.id+' entrega '+k.id+' en '+station.id+' y gana '+WORLD.reward+' créditos de prueba.');
  return true;
 }
 return {
  dispatch(){
   if(pilot.stage!=='idle')return false;
   pilot.stage='hunt';emit('launch',pilot.id+' sale a buscar un dron o un núcleo suelto.');return true;
  },
  run(t){
   shot=null;
   if(!npc&&t>=nextSpawn&&cores.filter(k=>k.state!=='delivered').length<3){
    const which=(seq%2?'Vigía':'Patrulla'),health=which==='Vigía'?90:60;
    npc={id:'D-'+id+(++seq),type:which,x:c.spawn[0],y:c.spawn[1],hp:health,maxHp:health,born:t};
    emit('spawn',c.node+' genera '+npc.id+' ('+which+') en la celda '+id+'.');
   }
   if(npc){
    const [dx,dy]=pattern[(t-npc.born)%pattern.length];
    npc.x=c.spawn[0]+dx*c.sign;npc.y=c.spawn[1]+dy;
   }
   if(pilot.stage==='hunt'){
    const ground=cores.find(k=>k.state==='ground');
    if(ground){
     if(moveToward(pilot,[ground.x,ground.y],255))pickup(ground);
    }else if(npc){
     const target=[npc.x,npc.y];
     if(Math.hypot(npc.x-pilot.x,npc.y-pilot.y)>WORLD.range)moveToward(pilot,target,200);
     if(Math.hypot(npc.x-pilot.x,npc.y-pilot.y)<=WORLD.range){
      npc.hp-=30;shot={x1:pilot.x,y1:pilot.y,x2:npc.x,y2:npc.y};
      if(npc.hp<=0){
       const k={id:'N-'+npc.id.slice(2),x:npc.x,y:npc.y,state:'ground',owner:null};
       cores.push(k);emit('drop',c.node+' confirma la baja de '+npc.id+' y suelta '+k.id+'.');
       npc=null;nextSpawn=t+5;
      }else emit('hit',pilot.id+' alcanza a '+npc.id+'. Le quedan '+npc.hp+' puntos.');
     }
    }
   }else if(pilot.stage==='return'&&moveToward(pilot,[station.x,station.y],255))deliver(pilot.cargo);
   if(t%2===0)wire.send(id,other,'radar',publicState(),{latestOnly:true});
  },
  inspect(){return structuredClone({id,pilot,station,sim,npc,cores,shot,peer});}
 };
}

export function createFrontier(){
 const events=[];
 const wire=createWire();
 const log=(cell,kind,text)=>{events.unshift({tick:wire.tick,cell,kind,text});events.splice(40);};
 const A=cellSimulator('A',wire,log),B=cellSimulator('B',wire,log);
 return {
  dispatch(id){return id==='A'?A.dispatch():id==='B'?B.dispatch():false;},
  advance(){return wire.advance(t=>{A.run(t);B.run(t);});},
  toggleLink(){wire.setLink(!wire.linked);log(null,'link',wire.linked?'Enlace restaurado: vuelven los resúmenes de radar.':'Radar entre celdas en pausa. Cada celda sigue simulando sus propios NPC.');},
  inspect(){
   const states=[A.inspect(),B.inspect()];
   return {states,tick:wire.tick,linked:wire.linked,held:wire.inspect().filter(m=>m.held).length,
    events:structuredClone(events),credits:states.reduce((a,s)=>a+s.pilot.credits,0),
    delivered:states.flatMap(s=>s.cores).filter(k=>k.state==='delivered').length};
  }
 };
}
