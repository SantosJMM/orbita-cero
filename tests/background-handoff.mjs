import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pairPanel} from '../dist/rtc-panel.js';
import {connectRtcRoom} from '../dist/rtc-room.js';
import {connectSoloRoom} from '../dist/solo-room.js';
import {lobbyKey,knownHost} from '../dist/lobby-client.js?v=6';
import {matchStore,seedCheckpoint} from '../dist/match-save.js?v=6';
import {pilotFor,viewOf} from '../dist/world.js';
import {handleLobby} from '../worker/lobby.mjs';
import {createHash} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';

class Control extends EventTarget {
 nodeType=1;isConnected=true;
 open=false;opens=0;hidden=false;
 showModal(){this.open=true;this.opens++;}
 close(){this.open=false;}
 replaceChildren(){}
 focus(){}
}
class Wire extends EventTarget {
 readyState='open';bufferedAmount=0;
 send(data){
  if(this.readyState==='open')this.other.dispatchEvent(new MessageEvent('message',{data}));
 }
 close(){
  if(this.readyState==='closed')return;
  this.readyState=this.other.readyState='closed';
  for(const port of [this,this.other])queueMicrotask(()=>port.dispatchEvent(new Event('close')));
 }
}
async function until(check,label,limit=4000){
 const end=Date.now()+limit;
 while(!check()){
  if(Date.now()>end)assert.fail(label);
  await new Promise(r=>setTimeout(r,15));
 }
}

for(const scenario of ['graceful','interrupted','lost-reply']){
 test('managed flight remains open and recovers in the background: '+scenario,async t=>{
  const {adapter,db}=localDatabase();
  const room=crypto.randomUUID(),oldId=crypto.randomUUID(),localId=crypto.randomUUID(),lease=crypto.randomUUID();
  const initial={id:room,autoJoin:true},origin='https://orbita.test';
  const href=origin+'/arena.html?sala='+room;
  const elements=new Map(),map=new Map();let role,receive,locks=0,openedAtFlight,remote,local,solo,soloState,denied=0,offset=0;
  let left=0,returned=0,transitions=0,stagedAuthority=false;
  const set=(name,value)=>{const before=Object.getOwnPropertyDescriptor(globalThis,name);Object.defineProperty(globalThis,name,{configurable:true,value});
   t.after(()=>before?Object.defineProperty(globalThis,name,before):delete globalThis[name]);};
  set('document',{
   getElementById(id){if(!elements.has(id))elements.set(id,new Control());return elements.get(id);},
   createElement(){const el=new Control();el.append=()=>{};return el;},
  });
  set('location',{href});set('RTCPeerConnection',class{});
  set('navigator',{locks:{request(_name,_opts,callback){locks++;return Promise.resolve(callback({})).finally(()=>locks--);}}});
  const storage={get length(){return map.size;},key(i){return Array.from(map.keys())[i];},
   getItem(k){return map.get(k)??null;},setItem(k,v){map.set(k,v);},removeItem(k){map.delete(k);}};
  set('localStorage',storage);
  const browserKey=lobbyKey('guest',room),oldKey='a'.repeat(64);
  function dispatch(path,body){
   const req=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','oai-authenticated-user-id':'owner'},body});
   return path.endsWith('hangar')?Response.json({incoming:null}):handleLobby(req,adapter,Date.now()+offset);
  }
  set('fetch',async (path,options)=>{
   const payload=JSON.parse(options.body);
   const response=await dispatch(path,options.body);
   if(path.endsWith('lobby')&&response.status>=400)denied++;
   if(scenario==='lost-reply'&&payload.op==='enter'&&(await response.clone().json()).mode==='host'&&!stagedAuthority){
    stagedAuthority=true;throw Error('response lost');
   }
   return response;
  });
  async function action(area,op,key,fields={}){
   const r=await dispatch('/api/'+area,JSON.stringify({room,op,key,...fields}));
   const data=await r.json();assert.equal(r.ok,true,JSON.stringify(data));return data;
  }
  const hash=key=>createHash('sha256').update(key).digest('hex');
  db.prepare('INSERT INTO lobby_rooms(id,account,owner_key,lease,until_ms,approved_guest) VALUES(?,?,?,?,?,?)')
   .run(room,'owner',hash(oldKey),'',0,hash(browserKey));
  assert.equal((await action('lobby','enter',oldKey,{lease,hasCopy:true})).mode,'host');
  const panel=pairPanel({initial,bridge:{room,
   register(next,open){role=next;receive=open;return ()=>{if(receive===open){receive=null;role=null;}};},
   watch(){},back(){returned++;},
  },
  onPlay(options){
   local=connectRtcRoom({...options,id:localId,onState(){}});
   return {save:local.save,transfer:local.transfer};
  },
  onTransition(){transitions++;},
  onSolo(options){
   assert.equal(options.preserve,true,'do not reset the flight');
   solo=connectSoloRoom({...options,id:localId,onState:s=>soloState=s});
   return solo.save;
  },
  onLeave(){left++;},
  });
  t.after(()=>{panel.close();local?.close();remote?.close();solo?.close();db.close();});
  await until(()=>role==='guest','guest flight not registered');
  const dialog=elements.get('pairDialog'),out=new Wire(),via=new Wire();
  out.other=via;via.other=out;out.label=via.label='orbita-cero-flight-v1:'+crypto.randomUUID();
  const check=seedCheckpoint(crypto.randomUUID());
  check.state.sectors[1].deliveries=25;
  check.state.sectors[1].pilotStats.a={droneKills:10,assists:0,deliveries:4};
  check.state.sectors[1].pilotStats.b={droneKills:2,assists:3,deliveries:1};
  remote=connectRtcRoom({id:oldId,host:true,channel:out,checkpoint:check,onState(){},onEnd(){},handoff:{
   transfer:nextLease=>action('lobby','transfer',oldKey,{lease,nextLease}).then(r=>r.accepted),
  }});
  receive(via);
  await until(()=>!!matchStore(storage).read(room),'replica not persisted');
  assert.equal(dialog.open,false);openedAtFlight=dialog.opens;
  assert.equal(openedAtFlight,0,'managed entry never flashes the pairing dialog');
  if(scenario==='interrupted'){
   out.close();
   await until(()=>transitions>0,'recovery did not begin');
   assert.equal(solo,undefined,'must not simulate while the previous host still has authority');
   offset=25000;
  }else{
   assert.equal(await remote.transfer(crypto.randomUUID()),true);
   out.close();
  }
  await until(()=>!!soloState,'no local continuation');
  assert.equal(pilotFor(soloState,localId).slot,'b');
  assert.equal(soloState.sectors[1].deliveries,25);
  assert.deepEqual(viewOf(soloState,localId).selfStats,{droneKills:2,assists:3,deliveries:1});
  assert.equal(solo.input({kind:'move',x:800,y:540}),true);
  assert.equal(dialog.opens,openedAtFlight,'the network modal must not open again');
  assert.equal(dialog.open,false);
  assert.equal(locks,1,'device guard retained throughout the handoff');
  assert.equal(knownHost(room),true);
  assert.equal(role,'host');assert.equal(left,0);assert.equal(returned,0);assert.equal(denied,0);
 });
}
