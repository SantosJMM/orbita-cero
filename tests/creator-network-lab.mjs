import '../scripts/build-worker.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {localDatabase} from './lobby-db.mjs';
import {createHandoff} from '../dist/creator-lab/handoff.mjs';
import {createFrontier} from '../dist/creator-lab/frontier.mjs';
import {centerScenario,pilotView} from '../dist/creator-lab/adaptive.mjs';
const {default:site}=await import('../dist/server/index.js');
const key='1'.repeat(64),origin='https://orbita.test',base='/creator-lab/';
const modules=['lab.mjs','adaptive.mjs','model.mjs','handoff-ui.mjs','handoff.mjs','mock-wire.mjs','frontier-ui.mjs','frontier.mjs','lab.css'];

test('creator-lab Worker gates its entry and assets with the existing creator session',async()=>{
 const {db,adapter}=localDatabase(),env={DB:adapter,OC_CREATOR_ACCESS_HASH:createHash('sha256').update(key).digest('hex')};
 const read=(path,{account='owner',cookie='',method='GET'}={})=>site.fetch(new Request(origin+path,{
  method,headers:{...(account?{'oai-authenticated-user-id':account}:{}),...(cookie?{cookie}:{})}}),env);
 const post=(body,cookie='')=>site.fetch(new Request(origin+'/api/creator',{
  method:'POST',headers:{origin,'content-type':'application/json','oai-authenticated-user-id':'owner',cookie},body:JSON.stringify(body)}),env);
 assert.equal((await read(base+'index.html',{account:null})).status,401);
 assert.equal((await read(base+'index.html')).headers.get('location'),'/creator.html');
 assert.equal((await read(base+'index.html',{method:'HEAD'})).status,403);
 for(const file of modules)assert.equal((await read(base+file+'?v=1')).status,403);
 const signIn=await post({op:'login',key});
 assert.equal(signIn.status,200);
 const cookie=signIn.headers.get('set-cookie').split(';')[0];
 assert.equal((await read(base+'index.html',{account:'other',cookie})).status,303);
 const page=await read(base+'index.html',{cookie});
 assert.equal(page.status,200);assert.match(await page.text(),/Mundo vivo/);
 assert.match(page.headers.get('cache-control'),/no-store/);
 assert.match(page.headers.get('content-security-policy'),/connect-src 'none'/);
 for(const file of modules){
  const doc=await read(base+file,{cookie});
  assert.equal(doc.status,200);
  if(file.endsWith('.mjs'))assert.match(doc.headers.get('content-type'),/^text\/javascript/);
 }
 assert.equal((await read(base+'frontier.mjs',{cookie,method:'HEAD'})).status,200);
 assert.equal((await read(base+'frontier.mjs',{cookie,method:'HEAD'})).body,null);
 assert.equal((await read('/hangar.js')).status,200);
 assert.match(await (await read('/arena.html?modo=laboratorio')).text(),/Mundo vivo · vuelos automáticos/);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM lobby_rooms').get().n,0);
 await post({op:'logout'},cookie);
 assert.equal((await read(base+'frontier.mjs',{cookie})).status,403);
 db.close();
});

test('bundled minimap, handoff and NPC scenarios retain their verified outcomes',()=>{
 const camera=pilotView(centerScenario());assert.equal(camera.cells.length,4);
 const h=createHandoff();h.start({impact:'during'});
 for(let i=0;i<8;i++)h.advance();
 assert.deepEqual(h.inspect().active,['B']);assert.equal(h.inspect().ship.shield,75);
 const w=createFrontier();w.toggleLink();w.dispatch('A');w.dispatch('B');
 for(let i=0;i<20;i++)w.advance();
 assert.equal(w.inspect().credits,50);assert.equal(w.inspect().delivered,2);assert.equal(w.inspect().held,2);
});

test('normal flight entry never statically loads protected creator modules',async()=>{
 const response=await site.fetch(new Request(origin+'/game.js'),{});
 assert.equal(response.status,200);
 const source=await response.text();
 assert.doesNotMatch(source,/^import .*(?:lab-room\.js|cells\/cells-flight-ui\.mjs)/m);
 assert.match(source,/launch\.lab&&!nativeCells\?await import\('\.\/lab-room\.js\?/);
 assert.match(source,/await import\('\.\/cells\/cells-flight-ui\.mjs\?/);
 assert.match(source,/nativeCells\?playableCells&&!legacyCells\?await import\('\.\/cells\/multi\/flight-ui\.mjs\?/);
 assert.equal((await site.fetch(new Request(origin+'/creator-lab/mock-wire.mjs'),{})).status,401);
});

test('hangar exposes playable cells without granting access to the creator laboratory',async()=>{
 const {parseFlight,safeInvitation}=await import('../dist/pilot.js');
 const url=origin+'/arena.html?modo=celdas';
 assert.equal(parseFlight(url).cells,true);
 assert.equal(parseFlight(url).requested,true);
 assert.equal(parseFlight(url).lab,false);
 assert.equal(safeInvitation(url,origin),null);
 for(const name of ['cells-peer','cells-node','cells-flight-ui']){
  assert.equal((await site.fetch(new Request(origin+'/cells/'+name+'.mjs'),{})).status,200);
 }
 assert.equal((await site.fetch(new Request(origin+'/creator-lab/index.html'),{})).status,401);
 const hangar=await (await site.fetch(new Request(origin+'/'),{})).text();
 assert.match(hangar,/03 \/ Beta/);
 assert.match(hangar,/href="\.\/arena\.html\?modo=celdas">Jugar en Celdas/);
 const game=await (await site.fetch(new Request(origin+'/game.js'),{})).text();
 assert.match(game,/labFlag'\)\.hidden=playableCells/);
 assert.match(game,/mountFlightHud/);
 const ui=await site.fetch(new Request(origin+'/ui/flight-readout.mjs'),{});
 assert.equal(ui.status,200);
 assert.match(await ui.text(),/Celdas · Beta/);
 assert.doesNotMatch(game,/CELDAS EXPERIMENTAL · SIN PROGRESO/);
 const arena=await (await site.fetch(new Request(url),{})).text();
 assert.match(arena,/Este vuelo no suma al progreso del juego normal/);
 assert.match(arena,/LABORATORIO · SIN PROGRESO REAL/);
});

test('entering flight does not request a cross-document transition from a one-sided opt-in',async()=>{
 const css=await (await site.fetch(new Request(origin+'/hangar-navigation.css?v=2-v48'),{})).text();
 assert.doesNotMatch(css,/@view-transition|navigation\s*:\s*auto/);
 assert.match(css,/prefers-reduced-motion:\s*no-preference/);
 for(const url of ['/','/creator.html']){
  const page=await (await site.fetch(new Request(origin+url),{})).text();
  assert.match(page,/hangar-navigation\.css\?v=2-v48/);
 }
 const flight=await (await site.fetch(new Request(origin+'/flight-hud.css'),{})).text();
 assert.match(flight,/data-flight-reveal=ready/);
});
