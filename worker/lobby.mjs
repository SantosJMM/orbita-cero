const uuid=p=>typeof p==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(p);
const secret=p=>typeof p==='string'&&/^[a-f0-9]{64}$/.test(p);
const rtcCode=p=>typeof p==='string'&&p.length<=32000&&/^OC2\.[A-Za-z0-9_-]+$/.test(p);
const LEASE=24000, REQUEST_LIFE=120000;
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
 'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff',
}});
const fail=(error,status)=>json({error},status);
const fingerprint=async key=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),n=>n.toString(16).padStart(2,'0')).join('');
const hostOps=new Set(['open','heartbeat','close','decide','offer','complete','retry']);

async function readBounded(request,max=35000){
 const stream=request.body?.getReader();
 if(!stream)return null;
 const decoder=new TextDecoder();let bytes=0,body='';
 while(true){
  const {done,value}=await stream.read();
  if(done)break;
  bytes+=value.length;
  if(bytes>max){await stream.cancel();return null;}
  body+=decoder.decode(value,{stream:true});
 }
 try{return JSON.parse(body+decoder.decode());}catch{return null;}
}

export async function handleLobby(req,db,now=Date.now()){
 if(req.method!=='POST')return fail('method',405);
 const source=req.headers.get('origin');
 if(source!==new URL(req.url).origin)return fail('origin',403);
 const account=req.headers.get('oai-authenticated-user-id');
 if(!account)return fail('auth',401);
 if(!req.headers.get('content-type')?.startsWith('application/json'))return fail('format',415);
 if(!db)return fail('unavailable',503);
 const p=await readBounded(req);
 if(!uuid(p?.room)||typeof p.op!=='string')return fail('invalid',400);
 const sql=(query,...args)=>db.prepare(query).bind(...args);
 const existing=()=>sql('SELECT * FROM lobby_rooms WHERE id=? AND account=?',p.room,account).first();
 const request=()=>sql('SELECT * FROM lobby_requests WHERE room_id=? AND expires>?',p.room,now).first();
 const status=async()=>{const r=await request();return r?{attempt:r.attempt,status:r.status,answer:r.status==='answered'?r.answer:null}:null;};
 const guard='EXISTS (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND owner_key=? AND lease=? AND until_ms>?)';
 if(p.op==='presence'){
  const existingRoom=await existing();
  return json({active:!!existingRoom&&existingRoom.until_ms>now});
 }
 if(hostOps.has(p.op)){
  if(!secret(p.key)||!uuid(p.lease))return fail('invalid',400);
  const key=await fingerprint(p.key);
  const who=[p.room,account,key,p.lease,now],until=now+LEASE;
  if(p.op==='open'){
   const room=await existing();
   // Opening and lease takeover are guarded in SQL, not from stale reads.
   const result=await sql(`INSERT INTO lobby_rooms(id,account,owner_key,lease,until_ms) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET lease=excluded.lease,until_ms=excluded.until_ms
    WHERE lobby_rooms.account=excluded.account AND lobby_rooms.owner_key=excluded.owner_key
    AND (lobby_rooms.until_ms<=? OR lobby_rooms.lease=excluded.lease)`,p.room,account,key,p.lease,until,now).run();
   if(!result.meta.changes)return fail('owner-or-busy',409);
   if(room?.lease!==p.lease)await sql(`DELETE FROM lobby_requests WHERE room_id=? AND ${guard}`,p.room,...who).run();
   await sql('DELETE FROM lobby_requests WHERE expires<=?',now).run();
   return json({active:true,request:await status()});
  }
  if(p.op==='heartbeat'||p.op==='close'){
   const result=await sql(`UPDATE lobby_rooms SET until_ms=? WHERE ${guard} AND id=?`,p.op==='close'?now:until,...who,p.room).run();
   if(!result.meta.changes)return fail('lease',409);
   if(p.op==='close'){
    await sql(`DELETE FROM lobby_requests WHERE room_id=? AND EXISTS
      (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND owner_key=? AND lease=? AND until_ms<=?)`,
      p.room,...who).run();
    return json({active:false});
   }
   await sql('DELETE FROM lobby_requests WHERE room_id=? AND expires<=?',p.room,now).run();
   return json({active:true,request:await status()});
  }
  if(!uuid(p.attempt))return fail('invalid',400);
  let result;
  if(p.op==='decide'){
   if(typeof p.accept!=='boolean')return fail('invalid',400);
   const att=await request();
   if(att?.attempt!==p.attempt||att.status!=='pending')return fail('attempt',409);
   const change=sql(`UPDATE lobby_requests SET status=?,expires=? WHERE room_id=? AND attempt=? AND status='pending' AND expires>? AND ${guard}`,
    p.accept?'approved':'rejected',now+REQUEST_LIFE,p.room,p.attempt,now,...who);
   // Remember a device only after an actual channel opened, not merely when approving.
   result=await change.run();
  }else if(p.op==='offer'){
   if(!rtcCode(p.code))return fail('invalid',400);
   result=await sql(`UPDATE lobby_requests SET status='offered',offer=?,expires=?
    WHERE room_id=? AND attempt=? AND status='approved' AND expires>? AND ${guard}`,p.code,now+REQUEST_LIFE,p.room,p.attempt,now,...who).run();
  }else if(p.op==='complete'){
   const change=sql(`UPDATE lobby_requests SET status='connected',offer=NULL,answer=NULL,expires=? WHERE room_id=? AND attempt=? AND status='answered' AND expires>? AND ${guard}`,
    now+REQUEST_LIFE,p.room,p.attempt,now,...who);
   const remember=sql(`UPDATE lobby_rooms SET approved_guest=(SELECT guest_key FROM lobby_requests WHERE room_id=? AND attempt=? AND status='connected')
    WHERE id=? AND ${guard} AND EXISTS (SELECT 1 FROM lobby_requests WHERE room_id=? AND attempt=? AND status='connected')`,
    p.room,p.attempt,p.room,...who,p.room,p.attempt);
   [result]=await db.batch([change,remember]);
  }else{
   result=await sql(`UPDATE lobby_requests SET status='rejected',offer=NULL,answer=NULL,expires=?
    WHERE room_id=? AND attempt=? AND status IN ('approved','offered','answered') AND expires>? AND ${guard}`,
    now+15000,p.room,p.attempt,now,...who).run();
  }
  return result.meta.changes?json({ok:true}):fail('attempt',409);
 }

 if(!['request','guest-status','answer'].includes(p.op)||!secret(p.key)||!uuid(p.attempt))return fail('invalid',400);
 const room=await existing();
 if(!room||room.until_ms<=now)return fail('offline',409);
 const guest=await fingerprint(p.key);
 if(p.op==='request'){
  const att=await request();
  if(att?.attempt===p.attempt&&att.guest_key===guest)return json({ok:true});
  // An approved guest may replace its own expired browser session on reload,
  // but cannot overwrite another guest or approve itself.
  const result=await sql(`INSERT INTO lobby_requests(room_id,attempt,guest_key,status,expires)
   SELECT id,?,?,CASE WHEN approved_guest=? THEN 'approved' ELSE 'pending' END,?
   FROM lobby_rooms WHERE id=? AND account=? AND until_ms>?
   ON CONFLICT(room_id) DO UPDATE SET attempt=excluded.attempt,guest_key=excluded.guest_key,status=excluded.status,
   expires=excluded.expires,offer=NULL,answer=NULL
   WHERE lobby_requests.attempt!=excluded.attempt AND (lobby_requests.expires<=? OR lobby_requests.status='rejected' OR lobby_requests.guest_key=excluded.guest_key)`,
   p.attempt,guest,guest,now+REQUEST_LIFE,p.room,account,now,now).run();
  return result.meta.changes?json({ok:true}):fail('busy',409);
 }
 if(p.op==='guest-status'){
  const att=await request();
  if(att?.attempt!==p.attempt||att.guest_key!==guest)return fail('attempt',409);
  return json({status:att.status,offer:att.status==='offered'?att.offer:null});
 }
 if(!rtcCode(p.code))return fail('invalid',400);
 const result=await sql(`UPDATE lobby_requests SET status='answered',answer=?,expires=?
  WHERE room_id=? AND attempt=? AND guest_key=? AND status='offered' AND expires>?
  AND EXISTS (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND until_ms>?)`,
  p.code,now+REQUEST_LIFE,p.room,p.attempt,guest,now,p.room,account,now).run();
 return result.meta.changes?json({ok:true}):fail('attempt',409);
}
