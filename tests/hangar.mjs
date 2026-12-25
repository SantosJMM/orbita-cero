import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeCode} from '../dist/rtc-peer.js';
import {readPilot,savePilot,normalizedName,parseFlight,homeURL,flightURL,roomFlightURL,roomHangarURL,previewURL,safeInvitation} from '../dist/pilot.js';
import {matchLink} from '../dist/match-links.js';

const base='https://orbita.test/';
const sala='fab41544-9f10-43f0-bf57-55e2bc4c1f03',id='a69d017f-9c03-47eb-9b22-be508f0ab804';
const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:1 1 udp 2122260223 tablet.local 51647 typ host generation 0 network-id 1\r\n';
const store=()=>{const data=new Map();return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};};
test('a landing or unrecognized link does not request any simulation or room',()=>{
 for(const url of [base,base+'index.html',base+'arena.html',base+'?sala=bad',base+'?modo=bad',base+'#arbitrary'])
  assert.equal(parseFlight(url).requested,false);
 assert.equal(parseFlight(base+'arena.html?modo=crear').create,true);
 for(const old of ['arena.html?modo=practica','?sala=fa341544-9f1','?sala=fa341544-9f1&modo=practica'])
  assert.equal(parseFlight(base+old).cells,true,'an old single-player link opens the game');
 assert.equal(parseFlight(base+'?sala='+sala+'&modo=crear').create,false);
});
test('profile persists on reload, rename keeps identity, and other browsers are separate',()=>{
 const laptop=store(),tablet=store();
 assert.equal(readPilot(laptop),null);
 assert.deepEqual(savePilot(laptop,'   Santos  Marte ',()=>id),{id,name:'Santos Marte'});
 assert.equal(readPilot(tablet),null);
 assert.deepEqual(savePilot(laptop,'Órbita',()=>sala),{id,name:'Órbita'});
 assert.deepEqual(savePilot(tablet,'Piloto Dos',()=>sala),{id:sala,name:'Piloto Dos'});
 assert.equal(normalizedName('x'),null);
 assert.equal(normalizedName('ok\u202e'),null);
 assert.equal(normalizedName('🛸🛸'),null);
 assert.equal(savePilot({getItem(){},setItem(){throw Error('storage disabled');}},'Piloto',()=>id),null);
});
test('a permanent link survives onboarding and can never carry create-mode from the flight view',()=>{
 const input=base+'?sala='+sala;
 const launch=flightURL(input);
 assert.equal(launch.href,base+'arena.html?sala='+sala);
 assert.equal(parseFlight(launch).id,sala);
 assert.equal(parseFlight(launch).autoJoin,false);
 assert.equal(parseFlight(roomFlightURL(input)).autoJoin,true);
 assert.equal(previewURL(roomFlightURL(input)).href,input);
 assert.equal(homeURL(launch).href,base);
 assert.equal(matchLink(base+'arena.html?modo=crear',sala),input);
});
test('join accepts this site only, preserves valid manual invitations, and does not open arbitrary URLs',()=>{
 const offer=encodeCode('offer',id,sdp,sala),answer=encodeCode('answer',id,sdp,sala);
 const share=matchLink(base,sala,'invitacion',offer);
 assert.equal(parseFlight(safeInvitation(share,base)).offer,offer);
 assert.equal(safeInvitation(base+'?sala='+sala,base)?.searchParams.get('sala'),sala);
 assert.equal(safeInvitation(matchLink(base,id,'invitacion',offer),base),null);
 assert.equal(safeInvitation(matchLink(base,sala,'respuesta',answer),base),null);
 assert.equal(safeInvitation(base+'?sala='+sala+'#invitacion=x',base),null);
 assert.equal(safeInvitation('https://orbita.evil/?sala='+sala,base),null);
 assert.equal(safeInvitation('javascript:alert(1)',base),null);
 assert.equal(safeInvitation(base+'api/lobby?sala='+sala,base),null);
});

test('resume URL keeps the room and intent, but copied invitations stay in the hangar',()=>{
 const shared=matchLink(base,sala);
 const playing=roomHangarURL(roomFlightURL(shared),true);
 assert.equal(playing.href,base+'?sala='+sala+'&modo=jugar');
 assert.equal(parseFlight(playing).autoJoin,true);
 assert.equal(roomHangarURL(playing).href,shared);
 assert.equal(matchLink(playing,sala),shared);
 assert.equal(roomHangarURL(base+'?sala=invalida&modo=jugar',true).href,base);
});
test('automatic resume requires known membership and the same play conditions as the button',async()=>{
 const {flightResumeDecision}=await import('../dist/flight-resume.js');
 const member={state:'known',member:true,active:true,paused:false};
 assert.equal(flightResumeDecision(member,false),'flight');
 assert.equal(flightResumeDecision({...member,member:false},true),'hangar');
 assert.equal(flightResumeDecision({state:'deleted'},true),'hangar');
 assert.equal(flightResumeDecision({state:'unknown'},true),'wait');
 assert.equal(flightResumeDecision({...member,active:false},false),'wait');
 assert.equal(flightResumeDecision({...member,active:false},true),'flight');
 assert.equal(flightResumeDecision({...member,paused:true},false),'hangar');
 assert.equal(flightResumeDecision({...member,paused:true},true),'flight');
});
