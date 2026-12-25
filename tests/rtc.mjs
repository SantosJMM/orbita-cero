import {connectSoloRoom} from '../dist/solo-room.js';
import {viewOf,allPilots} from '../dist/world.js?v=1';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeCode,encodeCode,localCode,waitForGathering} from '../dist/rtc-peer.js';
import {connectRtcRoom} from '../dist/rtc-room.js';
import {invitationLink,invitationFromLink,makeCheckpoint,matchStore,restoreCheckpoint,seedCheckpoint} from '../dist/match-save.js';
import {DOCK,DRONE} from '../dist/sim.js?v=ph4';
import {MAP_REVISION} from "../dist/lab-geometry.js";

const pc='36c4699a-7966-4f94-9d94-028d6f6929ec',tablet='7d010f6d-950d-45fe-a48b-58cfa6acbd79';
const base='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
const sdp=base+'a=candidate:1 1 udp 2122260223 computer.local 51647 typ host generation 0 network-id 1\r\n';
test('two copyable codes are typed and tied to the same room',()=>{
 const offer=encodeCode('offer',pc,sdp);
 assert.deepEqual(decodeCode(offer.slice(0,10)+'\n'+offer.slice(10),'offer'),{type:'offer',room:pc,sdp});
 assert.throws(()=>decodeCode(offer,'answer',pc),/respuesta/);
 assert.throws(()=>decodeCode(encodeCode('answer',tablet,sdp),'answer',pc),/otra/);
 assert.throws(()=>decodeCode(encodeCode('offer',pc,base),'offer'),/no es válido/);
 assert.throws(()=>decodeCode(encodeCode('offer',pc,sdp+'m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'),'offer'),/no es válido/);
 assert.throws(()=>decodeCode('O0.broken','offer'),/no sirve/);
});
test('complete ICE is awaited, including candidates added after setLocalDescription',async()=>{
 const abort=new AbortController(),peer=new EventTarget();
 peer.iceGatheringState='new';
 peer.createOffer=async()=>({type:'offer',sdp:base});
 peer.setLocalDescription=async description=>{
  peer.iceGatheringState='gathering';peer.localDescription=description;
  setTimeout(()=>{peer.localDescription.sdp=sdp;peer.iceGatheringState='complete';peer.dispatchEvent(new Event('icegatheringstatechange'));},10);
 };
 assert.equal(decodeCode(await localCode(peer,'offer',pc,abort.signal),'offer').sdp,sdp);
 peer.iceGatheringState='gathering';
 const wait=waitForGathering(peer,abort.signal);abort.abort();
 await assert.rejects(wait,{name:'AbortError'});
});
class Wire extends EventTarget{
 readyState='open';bufferedAmount=0;frames=[];
 send(raw){this.frames.push(JSON.parse(raw));this.other.dispatchEvent(new MessageEvent('message',{data:raw}));}
}
function arena(checkpoint=null,onSave=null,ids=[pc,tablet],start=1e6,handoff={}){
 const [hostId,guestId]=ids;
 let t=start,callbacks=[],hostState,guestState,ends=[];
 const scheduler={every(fn,ms){const cell={fn,ms,next:t+ms};callbacks.push(cell);return cell;},clear(cell){callbacks=callbacks.filter(c=>c!==cell);}};
 const h=new Wire(),g=new Wire();h.other=g;g.other=h;
 const host=connectRtcRoom({id:hostId,host:true,channel:h,scheduler,checkpoint,onSave,handoff:handoff.host,isAuthority:handoff.isAuthority,clock:()=>t,onState:s=>hostState=s,onEnd:m=>ends.push(m)});
 const guest=connectRtcRoom({id:guestId,host:false,channel:g,scheduler,handoff:handoff.guest,checkpoint:handoff.guestCheckpoint,onSave:handoff.guestSave,clock:()=>t+3600000,onState:s=>guestState=s,onEnd:m=>ends.push(m)});
 function advance(ms){for(let end=t+ms;t<end;){t+=50;for(const c of callbacks)if(t>=c.next){c.next+=c.ms;c.fn();}}}
 return {host,guest,h,g,ends,advance,scheduler,clock:()=>t,state:()=>hostState.sectors[1],remote:()=>viewOf(guestState,guestId),world:()=>hostState,remoteWorld:()=>guestState};
}
test('tablet input advances the one shared mission, including pickup and a single delivery',()=>{
 const a=arena();
 assert.equal(a.remote().pilots[tablet].slot,'b');
 assert.equal(a.remote().pilots[pc].slot,'a');
 assert.equal(a.host.now(),a.guest.now());
 const s=a.state(),p=s.pilots[tablet],d=s.drone;
 p.x=DOCK.x+120;p.y=DOCK.y-35;d.x=DOCK.x+126;d.y=DOCK.y-70;d.hp=20;d.cool=2e6;
 assert.equal(a.guest.input({kind:'target',target:DRONE,life:d.life}),true);
 assert.equal(a.guest.input({kind:'fire',target:DRONE,life:d.life}),true);
 a.advance(300);
 assert.equal(a.remote().cores[0].carrier,tablet);
 a.guest.input({kind:'dock'});
 a.advance(3500);
 assert.equal(s.deliveries,1);
 assert.equal(a.remote().deliveries,1);
 assert.equal(a.remote().droneKills,1);
});
test('the guest cannot write state, replay inputs, or pass another pilot identity',()=>{
 const a=arena();
 const start=a.state().pilots[pc].x2;
 a.g.send(JSON.stringify({type:'state',seq:100,state:{deliveries:99}}));
 a.g.send(JSON.stringify({type:'input',seq:100,id:pc,input:{kind:'move',x:900,y:540}}));
 assert.equal(a.state().pilots[tablet].x2,900);
 assert.equal(a.state().pilots[pc].x2,start);
 a.g.send(JSON.stringify({type:'input',seq:100,input:{kind:'move',x:800,y:540}}));
 assert.equal(a.state().pilots[tablet].x2,900);
 assert.equal(a.state().deliveries,0);
});
test('congestion coalesces steer/snapshots without queuing unbounded data; a reliable action fails closed',()=>{
 const a=arena(),before=a.h.frames.length;
 a.h.bufferedAmount=65537;a.g.bufferedAmount=65537;
 assert.equal(a.guest.input({kind:'steer',x:1100,y:600}),false);
 a.advance(1000);
 assert.equal(a.h.frames.length,before);
 assert.equal(a.ends.length,0);
 assert.equal(a.guest.input({kind:'stop'}),false);
 assert.match(a.ends[0],/demasiado lenta/);
});
test('an explicit host exit ends the guest session; silence also times out',()=>{
 const a=arena();a.host.close();
 assert.match(a.ends[0],/anfitrión cerró/);
 assert.equal(a.guest.input({kind:'stop'}),false);
 const b=arena();b.h.send=()=>{};b.g.send=()=>{};
 b.advance(22000);
 assert.equal(b.ends.length,2);
});

test('an invitation link carries the offer locally, does not reuse a local tab room',()=>{
 const code=encodeCode('offer',pc,sdp);
 const share=invitationLink('https://example.test/?sala=private#old',code);
 assert.equal(new URL(share).search,'');
 assert.equal(invitationFromLink(share),code);
 assert.equal(new URL(share).pathname,'/');
});
test('save, close, reopen with new browser IDs and deliver the same carried core once',()=>{
 const history=[];
 const first=arena(null,c=>{history.push(c);return true;});
 const s=first.state();
 s.score.b=3;
 s.pilots[tablet].x=DOCK.x+120;s.pilots[tablet].y=DOCK.y-35;
 s.cores=[{x:s.pilots[tablet].x,y:s.pilots[tablet].y,carrier:tablet,dropped:999000,expires:1055000}];
 s.drone.hp=0;
 s.droneKills=1;
 s.pilots[tablet].back=1001500;
 s.pilots[tablet].target=pc;s.pilots[tablet].x2=1230;
 first.host.close();
 assert.equal(history.at(-1).state.sectors[1].cores[0].carrier,tablet);
 const ids=['1'+pc.slice(1),'2'+tablet.slice(1)],tomorrow=8.9e7;
 const second=arena(history.at(-1),null,ids,tomorrow);
 const guest=second.remote().pilots[ids[1]];
 assert.equal(guest.slot,'b');
 assert.equal(guest.target,null);
 assert.equal(guest.x2,null);
 assert.equal(guest.back,tomorrow+1500);
 assert.equal(second.remote().cores[0].carrier,ids[1]);
 assert.equal(second.remote().score.b,3);
 assert.equal(second.remote().cores[0].expires,tomorrow+55000);
 second.guest.input({kind:'dock'});
 second.advance(2500);
 assert.equal(second.remote().deliveries,1);
});
test('a checkpoint preserves time left and tolerates future read without mutating prior state',()=>{
 const a=arena(),s=a.state();
 s.cores=[{x:1,y:2,carrier:null,dropped:1000010,expires:1006000}];s.drone.hp=0;
 const c=makeCheckpoint(s,1001000);
 const restored=restoreCheckpoint(c,pc,tablet,2000000);
 assert.equal(restored.sectors[1].cores[0].expires,2005000);
 assert.equal(c.state.sectors[1].cores[0].expires,1006000);
});
test('a save made before ships had a hold keeps its single core',()=>{
 const a=arena(),s=a.state(),c=makeCheckpoint(s,1001000);
 for(const zone of Object.values(c.state.sectors))delete zone.cores;
 c.state.sectors[1].core={x:1,y:2,carrier:tablet,dropped:1000010,expires:1006000};c.state.sectors[2].core=null;
 const {sectors}=restoreCheckpoint(c,pc,tablet,2000000);
 assert.equal(sectors[1].cores.length,1);assert.equal(sectors[1].cores[0].carrier,tablet);
 assert.deepEqual(sectors[2].cores,[]);assert.equal(Object.hasOwn(sectors[1],'core'),false);
});
test('independent browser saves are sorted without deleting other games; storage failure is reported',()=>{
 const a=arena(),state=a.state(), data=new Map();
 const storage={
  get length(){return data.size;},key:i=>Array.from(data.keys())[i],getItem:k=>data.get(k)??null,
  setItem:(k,v)=>data.set(k,v),
 };
 const repo=matchStore(storage);
 assert.equal(repo.write(pc,makeCheckpoint(state,1000000)),true);
 assert.equal(repo.write(tablet,makeCheckpoint(state,1001000)),true);
 assert.deepEqual(repo.list().map(item=>item.id),[tablet,pc]);
 assert.equal(allPilots(repo.read(pc).state)[pc].slot,'a');
 storage.setItem=()=>{throw Error('Quota exceeded');};
 assert.equal(repo.write(pc,makeCheckpoint(state,1002000)),false);
 assert.equal(repo.read(pc).at,1000000);
});

test('both RTC pilots may cross and return independently; a pre-jump command cannot bleed across',()=>{
 const checkpoints=[];
 const a=arena(null,f=>{checkpoints.push(f);return true;});
 const first=a.world().sectors[1];
 const blue=first.pilots[pc],amber=first.pilots[tablet];
 Object.assign(blue,{x:1460,y:520,target:'drone',targetLife:0});
 Object.assign(amber,{x:1460,y:560,target:pc,targetLife:blue.life});
 assert.equal(a.host.input({kind:'jump',sector:1,visit:0}),true);
 assert.equal(a.remote().partnerSector,2);
 assert.equal(a.remote().pilots[pc],undefined);
 assert.equal(first.pilots[tablet].target,null);
 assert.equal(a.world().sectors[2].pilots[pc].slot,'a');
 assert.equal(checkpoints.at(-1).state.sectors[2].pilots[pc].visit,1);
 a.guest.input({kind:'jump',sector:1,visit:0});
 assert.equal(a.remote().sector,2);
 assert.equal(a.remote().pilots[tablet].slot,'b');
 a.guest.input({kind:'move',sector:1,visit:0,x:1234,y:800});
 assert.equal(a.world().sectors[2].pilots[tablet].x2,null);
 const other=a.world().sectors[2];
 Object.assign(other.pilots[tablet],{x:180,y:540});
 a.guest.input({kind:'jump',sector:2,visit:1});
 assert.equal(a.remote().sector,1);
 assert.equal(a.remote().partnerSector,2);
 assert.equal(a.remote().pilots[tablet].visit,2);
 assert.equal(checkpoints.at(-1).state.transits,3);
});

test('the same saved match restores two sectors and their separate state after reconnecting',()=>{
 const checkpoints=[];
 const a=arena(null,f=>{checkpoints.push(f);return true;});
 const [one,two]=[a.world().sectors[1],a.world().sectors[2]];
 Object.assign(one.pilots[pc],{x:1460,y:540,hp:73});
 one.deliveries=4;two.drone.hp=80;
 a.host.input({kind:'jump',sector:1,visit:0});
 a.host.close();
 const ids=['1'+pc.slice(1),'2'+tablet.slice(1)];
 const b=arena(checkpoints.at(-1),null,ids,8.76e7);
 assert.equal(b.remote().sector,1);
 assert.equal(b.remote().partnerSector,2);
 assert.equal(b.remote().deliveries,4);
 assert.equal(b.remoteWorld().sectors[2].pilots[ids[0]].hp,73);
 assert.equal(b.remoteWorld().sectors[2].drone.hp,80);
 assert.equal(b.remoteWorld().sectors[2].pilots[ids[0]].visit,1);
});

test('going through a portal requires proximity, life and no undelivered core',()=>{
 const a=arena(),s=a.world().sectors[1],p=s.pilots[pc];
 assert.equal(a.host.input({kind:'jump',sector:1,visit:0}),false);
 Object.assign(p,{x:1460,y:540,hp:0});
 assert.equal(a.host.input({kind:'jump',sector:1,visit:0}),false);
 p.hp=100;s.cores=[{carrier:pc,x:p.x,y:p.y}];
 assert.equal(a.host.input({kind:'jump',sector:1,visit:0}),false);
 assert.equal(s.cores[0].carrier,pc);
 assert.equal(a.world().transits,0);
});

test('single-sector checkpoints from the previous build open in sector one',()=>{
 const a=arena(),v1=structuredClone(a.state());
 delete v1.sector;
 const restored=restoreCheckpoint({at:1000000,state:v1},pc,tablet,2000000);
 assert.equal(restored.sectors[1].pilots[pc].slot,'a');
 assert.equal(restored.sectors[2].drone.hp,160);
 assert.equal(viewOf(restored,tablet).sector,1);
});

test('the connected guest can set a safe radar route without moving the host',()=>{
 const a=arena();
 const host=a.state().pilots[pc],guest=a.state().pilots[tablet];
 guest.x=400;guest.y=595;
 assert.equal(a.guest.input({kind:'waypoint',x:680,y:110,sector:1,visit:0}),true);
 a.advance(100);
 assert.ok(a.remote().pilots[tablet].route.length>1);
 assert.equal(a.remote().pilots[pc].routeGoal,null);
 assert.equal(host.x,400);
 a.guest.input({kind:'move',x:710,y:560,sector:1,visit:0});a.advance(50);
 assert.equal(a.remote().pilots[tablet].routeGoal,null);
});

test('graceful founding-host exit hands over the carried core; successor delivers once in the same world',async()=>{
 let stage,committed=0,received=0;
 const h={host:{transfer:async lease=>{assert.equal(lease,stage.lease);committed++;return true;}},
  guest:{prepare(record){stage=record;return true;},confirmed(){received++;}}};
 const a=arena(null,null,[pc,tablet],1e6,h);
 const s=a.state();s.deliveries=2;s.drone.hp=0;
 const p=s.pilots[tablet];p.x=DOCK.x+130;p.y=DOCK.y;
 s.cores=[{x:p.x,y:p.y,carrier:tablet,dropped:999000,expires:1090000}];
 const leaving=a.host.transfer(pc);
 assert.equal(a.host.input({kind:'move',x:550,y:500}),false);
 assert.equal(a.guest.input({kind:'dock'}),false);
 assert.equal(await leaving,true);
 assert.equal(received,1);assert.equal(committed,1);
 a.host.close();a.guest.close();
 let soloState,save;
 const solo=connectSoloRoom({id:tablet,checkpoint:stage.checkpoint,clock:a.clock,scheduler:a.scheduler,
  onState:s=>soloState=s,onSave:c=>{save=c;return true;}});
 assert.equal(viewOf(soloState,tablet).pilotCount,1);
 assert.equal(viewOf(soloState,tablet).pilots[tablet].slot,'b');
 assert.equal(viewOf(soloState,tablet).cores[0].carrier,tablet);
 assert.equal(solo.input({kind:'dock'}),true);a.advance(3500);
 assert.equal(viewOf(soloState,tablet).deliveries,3);
 assert.equal(save.hostSlot,'b');assert.equal(save.state.sectors[1].deliveries,3);
 const returned=restoreCheckpoint(save,tablet,pc,2e6);
 assert.equal(returned.sectors[1].pilots[tablet].slot,'b');
 assert.equal(returned.sectors[1].pilots[pc].slot,'a');
 assert.equal(returned.sectors[1].deliveries,3);
 solo.close();
});

test('failed guest storage rejects handoff before submitting; lost commit receipt keeps former host frozen',async()=>{
 let submitted=0;
 const a=arena(null,null,[pc,tablet],1e6,{host:{transfer:()=>{submitted++;return true;}},guest:{prepare:()=>false}});
 assert.equal(await a.host.transfer(pc),false);
 assert.equal(submitted,0);
 assert.equal(a.host.input({kind:'dock'}),true);
 const b=arena(null,null,[pc,tablet],1e6,{host:{transfer:()=>Promise.reject(Error('lost response'))},guest:{prepare:()=>true}});
 assert.equal(await b.host.transfer(pc),null);
 assert.equal(b.host.input({kind:'dock'}),false);
 assert.equal(b.guest.input({kind:'dock'}),false);
});

test('cutting the connection before guest acknowledgement cannot transfer authority',async()=>{
 let submitted=0;
 const a=arena(null,null,[pc,tablet],1e6,{host:{transfer:()=>{submitted++;return true;}},guest:{prepare:()=>true}});
 a.g.send=()=>{};
 const result=a.host.transfer(pc);
 a.advance(10000);
 assert.equal(await result,false);
 assert.equal(submitted,0);
});

test('a peer keeps a replica, resumes without the creator and merges its own newer position on rejoin',()=>{
 let backup,authoritative=true;
 const a=arena(null,()=>true,[pc,tablet],1e6,{host:{},guest:{},isAuthority:()=>authoritative,
  guestSave(c){backup=c;return true;}});
 assert.equal(backup.hostSlot,'b');
 const p=a.state().pilots[tablet];Object.assign(p,{x:1460,y:560});
 a.guest.input({kind:'jump',sector:1,visit:0});
 assert.ok(backup.state.sectors[2].pilots[tablet]);
 authoritative=false;
 assert.equal(a.host.input({kind:'move',x:900,y:590}),false);
 a.advance(50);
 assert.match(a.ends[0],/Se perdió la partida/);
 let soloState,restarted;
 const solo=connectSoloRoom({id:tablet,checkpoint:backup,clock:a.clock,scheduler:a.scheduler,
  onState:s=>soloState=s,onSave:c=>{restarted=c;return true;}});
 assert.equal(viewOf(soloState,tablet).sector,2);
 assert.equal(viewOf(soloState,tablet).pilotCount,1);
 const pcParked=Object.values(restarted.state.sectors[1].pilots).find(p=>p.slot==='a');
 solo.input({kind:'waypoint',x:420,y:540,sector:2,visit:1});
 a.advance(2700);
 solo.close();
 const current=seedCheckpoint(pc,2e6);
 current.state.sectors[1].deliveries=7;current.state.sectors[2].drone.hp=70;
 const b=arena(current,()=>true,[pc,tablet],2e6,{host:{},guest:{},guestCheckpoint:restarted});
 assert.equal(b.remote().sector,2);
 assert.equal(b.remote().pilots[tablet].x,restarted.state.sectors[2].pilots[tablet].x);
 assert.equal(b.remoteWorld().sectors[1].pilots[pc].x,pcParked.x);
 assert.equal(b.remote().deliveries,7);
 assert.equal(b.remoteWorld().sectors[2].drone.hp,70);
});

test('the returning node cannot replace the shared world, the other seat or a newer saved position',()=>{
 const host=seedCheckpoint(pc,1000000),returning=structuredClone(host);
 const hostGuest=Object.values(host.state.sectors[1].pilots).find(p=>p.slot==='b');
 hostGuest.progressRev=15;
 returning.hostSlot='b';
 const guest=Object.values(returning.state.sectors[1].pilots).find(p=>p.slot==='b');
 Object.assign(guest,{progressRev:14,x:800,y:800});
 returning.state.sectors[1].deliveries=999;
 const h={host:{},guest:{},guestCheckpoint:returning};
 let a=arena(host,()=>true,[pc,tablet],1e6,h);
 assert.equal(a.remote().pilots[tablet].x,1240);
 assert.equal(a.remote().deliveries,0);
 Object.assign(guest,{progressRev:16,x:535,y:365});
 a=arena(host,()=>true,[pc,tablet],1e6,h);
 assert.equal(a.remote().pilots[tablet].x,1240,'do not restore inside a rock');
 returning.hostSlot='a';returning.state.sectors[1].pilots[pc].progressRev=999;
 a=arena(host,()=>true,[pc,tablet],1e6,h);
 assert.equal(a.remote().pilots[pc].progressRev,1);
});

test('returning peer does not replace the host’s saved flight with a fresh frame before hello',()=>{
 const [hostId,guestId]=[pc,tablet],frames=[];
 const h=new Wire(),g=new Wire();h.other=g;g.other=h;
 const tasks=[];
 const scheduler={every(fn){tasks.push(fn);return fn;},clear(){}};
 const checkpoint=seedState();
 const host=connectRtcRoom({id:hostId,host:true,channel:h,checkpoint,scheduler,onState:s=>frames.push(s),onEnd(){}});
 tasks[0]();assert.equal(frames.length,0);
 g.send(JSON.stringify({type:'hello',id:guestId,mapRevision:MAP_REVISION}));
 assert.equal(frames.length,1);assert.equal(frames[0].sectors[1].deliveries,25);
 host.close();
 function seedState(){
  const a=arena();
  const world=structuredClone(a.world());world.sectors[1].deliveries=25;
  a.host.close();a.guest.close();
  return {...makeCheckpoint(world,1e6),hostSlot:'a'};
 }
});

test('new maps let both peers fly outside the old bounds without changing old saves',()=>{
 const original=structuredClone(arena().world());
 delete original.mapRevision;
 const saved={at:1e6,state:original,hostSlot:'a',managed:true};
 const a=arena(saved);
 assert.equal(a.world().mapRevision,MAP_REVISION);
 assert.equal(original.mapRevision,undefined);
 assert.equal(a.remote().pilots[tablet].x,original.sectors[1].pilots[tablet].x);
 assert.equal(a.guest.input({kind:'waypoint',x:2250,y:620}),true);
 a.advance(7000);
 assert.ok(a.remote().pilots[tablet].x>2050);
 assert.ok(a.world().sectors[1].pilots[tablet].x>2050);
 const {state}=makeCheckpoint(a.world(),a.clock());
 assert.equal(state.mapRevision,MAP_REVISION);
 assert.ok(state.sectors[1].pilots[tablet].x>2050);
 a.guest.close();a.host.close();
});

test('host asks older peers to refresh instead of mixing map versions',()=>{
 const h=new Wire(),g=new Wire();h.other=g;g.other=h;
 const ended=[];
 const scheduler={every(){return 1;},clear(){}};
 const host=connectRtcRoom({id:pc,host:true,channel:h,scheduler,onState(){},onEnd:m=>ended.push(m)});
 g.send(JSON.stringify({type:'hello',id:tablet}));
 assert.deepEqual(h.frames.at(-1),{type:'bye',mapUpdate:true});
 assert.match(ended[0],/Recarguen/);
 host.close();
});
