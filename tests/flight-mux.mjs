import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HANGAR_CHANNEL,isMuxFlight,wireFlightMux} from '../dist/flight-mux.js';

class Media extends EventTarget{
 constructor(label){super();this.label=label;this.readyState='open';this.bufferedAmount=0;}
 send(data){if(this.readyState==='open')queueMicrotask(()=>{if(this.other.readyState==='open')this.other.dispatchEvent(new MessageEvent('message',{data}));});}
 close(){
  if(this.readyState==='closed')return;
  this.readyState='closed';this.other.readyState='closed';
  queueMicrotask(()=>{this.dispatchEvent(new Event('close'));this.other.dispatchEvent(new Event('close'));});
 }
}
const pair=label=>{const a=new Media(label),b=new Media(label);a.other=b;b.other=a;return [a,b];};
class Peer extends EventTarget{
 flights=[];
 createDataChannel(label){
  const [ours,theirs]=pair(label);this.flights.push(ours);
  queueMicrotask(()=>this.other.dispatchEvent(Object.assign(new Event('datachannel'),{channel:theirs})));
  return ours;
 }
}
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('control exists in the hangar; the same peer adds a flight channel only after both pilots opt in',async()=>{
 const left=new Peer(),right=new Peer();left.other=right;right.other=left;
 const [lc,rc]=pair(HANGAR_CHANNEL);const timer={every:()=>1,clear:()=>{}};
 const l=wireFlightMux(left,lc,timer),r=wireFlightMux(right,rc,timer);
 let hostView=null,guestView=null;
 const undoHost=l.set('host',channel=>{hostView=channel;});
 await turn();assert.equal(left.flights.length,0);
 const undoGuest=r.set('guest',channel=>{guestView=channel;});
 await turn();assert.equal(left.flights.length,1);assert.equal(right.flights.length,0);
 assert.equal(hostView.other,guestView);assert.ok(isMuxFlight(hostView.label));
 undoGuest();await turn();
 assert.equal(lc.readyState,'open');assert.equal(rc.readyState,'open');assert.equal(hostView.readyState,'closed');
 r.set('guest',channel=>{guestView=channel;});await turn();
 assert.equal(left.flights.length,2);assert.equal(hostView.other,guestView);
 undoHost();
 assert.equal(lc.readyState,'open');
 l.close();r.close();
});
