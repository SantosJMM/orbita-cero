import {test} from 'node:test';
import assert from 'node:assert/strict';
import {career,fixture,key,pilot} from './careers-fixture.mjs';
import {multiSimulation} from '../dist/cells/multi/simulation.mjs';
import {multiTransport} from '../dist/cells/multi/transport.mjs';
import {isWorld} from '../dist/cells/multi/checkpoint.mjs';
import {openCareer,readCareer} from '../dist/cells/multi/identity.mjs';
import {acceptCareer} from '../dist/cells/ships/career.mjs';
import {careerOf,creditsOf,pvpOf} from '../dist/cells/ships/economy.mjs';
const mine=(state,seat)=>state.members.find(m=>m.id===seat.pilot).career;

test('credits and modules follow the pilot to the next flight, and the old flight cannot undo them',async()=>{
 const {enter,save,stored,db}=fixture(),ana=pilot('Ana');
 const first=await enter(ana);
 assert.deepEqual(mine(await first.sync(),first),{claim:1,state:null});
 const rich=career({earned:600,kills:12,delivered:12,shield:1});
 const reply=await save(first,1,{[first.pilot]:{claim:1,state:rich}});
 assert.equal(reply.checkpointAck,1);assert.equal(mine(reply,first),undefined,'a loaded career is not sent again');
 assert.deepEqual(stored(ana),rich);
 const second=await enter(ana);
 assert.deepEqual(mine(await second.sync(),second),{claim:2,state:rich});
 await save(first,2,{[first.pilot]:{claim:1,state:career({earned:900,kills:18,delivered:18,shield:1})}});
 assert.deepEqual(stored(ana),rich);
 // Going back to the first flight brings the current career with it.
 const more=career({earned:700,kills:14,delivered:14,shield:1,weapon:1});
 await save(second,1,{[second.pilot]:{claim:2,state:more}});
 const back={...first,connection:crypto.randomUUID()};
 assert.equal((await first.call('resume',{connection:back.connection,career:ana.career})).code,200);
 assert.deepEqual(mine(await first.sync({connection:back.connection}),first),{claim:3,state:more});
 // The flight can expire; the career does not depend on it.
 db.exec('DELETE FROM cell_pilots;DELETE FROM cell_flights');
 assert.deepEqual(stored(ana),more);
});

test('a career needs its own key, and one pilot cannot write the career of another flight',async()=>{
 const {enter,save,stored,post}=fixture(),ana=pilot('Ana'),beto=pilot('Beto');
 const a=await enter(ana),b=await enter(beto);
 const thief={id:crypto.randomUUID(),pilot:crypto.randomUUID(),key:key(),connection:crypto.randomUUID(),name:'Otro',weapon:'laser',invite:key(),op:'create'};
 assert.equal((await post('/api/cells-v2',{...thief,career:{...ana.career,key:key()}})).status,403);
 assert.equal((await post('/api/cells-v2',{...thief,career:{id:'x',key:key()}})).status,400);
 await save(b,1,{[a.pilot]:{claim:1,state:career({earned:100})},[b.pilot]:{claim:1,state:career({earned:50})}});
 assert.equal(stored(ana),null);assert.equal(stored(beto).earned,50);
});

test('impossible careers are refused: losses, unpaid modules, sudden wealth and solo PvP results',()=>{
 const saved=career({earned:500,kills:10,delivered:10,shield:1},{kills:2,deaths:1,bounties:1});
 const accept=(next,extra={})=>acceptCareer({next,saved,base:saved,elapsed:60000,rivals:true,...extra});
 assert.equal(accept({...saved,earned:540,shield:2}),null,'two levels cost 550 credits');
 assert.ok(accept({...saved,earned:1000,shield:2,kills:11}));
 for(const bad of [{earned:400},{kills:9},{delivered:9},{shield:0},{weapon:3},{weapon:4},{earned:1e8},{earned:-1},{pvp:null}])
  assert.equal(accept({...saved,...bad}),null,JSON.stringify(bad));
 assert.ok(accept({...saved,pvp:{kills:3,deaths:1,bounties:4}}),'one defeat can give three points');
 const duel={...saved,pvp:{kills:3,deaths:1,bounties:2}};
 assert.deepEqual(accept(duel).pvp,duel.pvp);
 assert.deepEqual(accept({...duel,earned:550},{rivals:false}),{...saved,earned:550});
 assert.deepEqual(accept({...saved,pvp:{kills:500,deaths:1,bounties:400}}).pvp,saved.pvp);
 assert.equal(accept({...saved,pvp:{kills:3,deaths:1,bounties:10}}),null);
});

test('the simulator loads a career once, adds this flight to it and keeps it through a takeover',()=>{
 let t=1000;const id=crypto.randomUUID(),base=career({earned:700,kills:14,delivered:14,shield:1},{kills:4,deaths:3,bounties:2});
 const roster=claim=>[{id,name:'Ana',weapon:'laser',online:true,...(claim?{career:{claim,state:base}}:{})}];
 const start=restore=>multiSimulation({instance:id,clock:()=>t,restore});
 let sim=start();sim.members(roster(1));
 const ship=()=>sim.save().pilots[id];
 assert.equal(creditsOf(ship()),550);assert.equal(ship().fit.shield,60);assert.equal(ship().progress,undefined);
 const world=JSON.parse(JSON.stringify(sim.save()));
 world.pilots[id].progress={kills:3,delivered:2,lastLife:{A:3},cores:[]};world.pilots[id].pvp={kills:1,deaths:0,bounties:1};
 assert.ok(isWorld(world));
 sim=start(world);sim.members(roster(1));
 assert.equal(creditsOf(ship()),700);assert.deepEqual(pvpOf(ship()),{kills:5,deaths:3,bounties:3});
 assert.deepEqual(sim.careers()[id],{claim:1,state:career({earned:850,kills:17,delivered:16,shield:1},{kills:5,deaths:3,bounties:3})});
 // A newer entry replaces the ship, and shots aimed at the old one miss.
 sim.members(roster(2));
 assert.equal(ship().life,2);assert.deepEqual(careerOf(ship()),base);assert.equal(ship().progress,undefined);
 sim.members([{...roster()[0],online:false}]);
 assert.equal(sim.careers()[id].claim,2,'a parked ship is still saved');
 const forged=JSON.parse(JSON.stringify(sim.save()));forged.parked[id].career.base.earned=-1;
 assert.equal(isWorld(forged),false);
});

test('real clients keep a career between flights and hold one flight at a time',async()=>{
 const {post,stored}=fixture(),data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 assert.equal(readCareer(storage),null);
 const own=openCareer(storage);assert.deepEqual(openCareer(storage),own);
 assert.equal(openCareer({getItem(){throw Error();},setItem(){throw Error();}}),null);
 const request=(path,init)=>post(path,JSON.parse(init.body)),ana={name:'Ana',weapon:'laser',career:{...own,name:'Ana'}};
 const wait=async done=>{for(let i=0;i<60&&!done();i++)await new Promise(r=>setTimeout(r,50));assert.ok(done());};
 const open=()=>{let view=null;const net=multiTransport({request,direct:null,local:null,onView:v=>{view=v;}});return {net,ship:()=>Object.values(view?.sectors[1].pilots??{})[0]};};
 const first=open();await first.net.create(ana);await wait(()=>{first.net.tick();return first.ship();});
 await wait(()=>stored(ana));
 if(globalThis.navigator?.locks)await assert.rejects(open().net.create(ana),/otra pestaña/);
 await first.net.close();
 const second=open();await second.net.create(ana);await wait(()=>{second.net.tick();return second.ship();});
 assert.equal(second.ship().career.claim,2);
 await second.net.close();
});
