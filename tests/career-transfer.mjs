import {test} from 'node:test';
import assert from 'node:assert/strict';
import {career,fixture,key,pilot} from './careers-fixture.mjs';
import {makeCode,readCode,redeemCareer,shareCareer} from '../dist/cells/multi/transfer.mjs';
import {openCareer,readCareer,replaceCareer} from '../dist/cells/multi/identity.mjs';

async function setup(){
 const f=fixture(),ana=pilot('Ana'),seat=await f.enter(ana);
 const request=(path,init)=>f.post(path,JSON.parse(init.body));
 return {...f,ana,seat,request};
}
test('codes are easy to type and never ambiguous',()=>{
 assert.match(makeCode(),/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
 assert.equal(readCode(' abcd-ef0i lo12 '),'ABCDEF011012');
 for(const bad of ['','ABCD','ABCD-EFGH-JKMU','ABCD-EFGH-JKMN-P',null])assert.equal(readCode(bad),null);
});
test('a code carries the career once, and the server never stores the key or the code',async()=>{
 const {db,ana,seat,save,request,ranking}=await setup();
 await assert.rejects(shareCareer(ana.career,request),/Juega un vuelo/);
 await save(seat,1,{[seat.pilot]:{claim:1,state:career({earned:300,kills:6,delivered:6})}});
 const old=await shareCareer(ana.career,request),code=await shareCareer(ana.career,request);
 const rows=JSON.stringify(db.prepare('SELECT * FROM cell_career_codes').all());
 assert.ok(!rows.includes(ana.career.key)&&!rows.includes(readCode(code)));
 await assert.rejects(redeemCareer(old,request),/no es válido/,'a new code cancels the previous one');
 const moved=await redeemCareer(code.toLowerCase().replaceAll('-',' '),request);
 assert.deepEqual(moved,{career:{id:ana.career.id,key:ana.career.key},name:'Ana'});
 assert.equal((await ranking({career:moved.career})).me.credits,300);
 await assert.rejects(redeemCareer(code,request),/ya se usó/);
 await assert.rejects(redeemCareer('ABC',request),/12 letras/);
 await assert.rejects(redeemCareer(code,async()=>{throw Error('offline');}),/No se pudo conectar/);
});
test('codes expire and need the real key of the career',async()=>{
 const {db,ana,seat,save,request,post}=await setup();
 await save(seat,1,{[seat.pilot]:{claim:1,state:career({earned:50,kills:1,delivered:1})}});
 await assert.rejects(shareCareer({...ana.career,key:key()},request),/Juega un vuelo/);
 const code=await shareCareer(ana.career,request);
 db.exec('UPDATE cell_career_codes SET expires=expires-600001');
 await assert.rejects(redeemCareer(code,request),/caducó/);
 assert.equal((await post('/api/career',{op:'redeem',lookup:'x'})).status,400);
 assert.equal((await post('/api/career',{op:'other',lookup:key()})).status,400);
});
test('entering from a second device stops the first flight, and going back works',async()=>{
 const {ana,seat,enter}=await setup();
 assert.equal((await seat.sync()).status,'approved');
 const phone=await enter(ana);
 const stopped=await seat.sync();
 assert.equal(stopped.code,409);assert.equal(stopped.error,'career-elsewhere');
 assert.equal((await phone.sync()).status,'approved');
 const connection=crypto.randomUUID();
 assert.equal((await seat.call('resume',{connection,career:ana.career})).code,200);
 assert.equal((await seat.sync({connection})).status,'approved');
 assert.equal((await phone.sync()).error,'career-elsewhere');
});
test('using a code replaces the credential of the browser',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 openCareer(storage);
 const next={id:crypto.randomUUID(),key:key()};
 assert.equal(replaceCareer(storage,next),true);assert.deepEqual(readCareer(storage),next);
 assert.equal(replaceCareer({getItem:()=>null,setItem(){throw Error('full');}},next),false);
});
