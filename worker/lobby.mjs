import {accountOf, fail, fingerprint, json, readBounded, rtcCode, secret, uuid} from './http.mjs';
const LEASE = 24000,
 REQUEST_LIFE = 120000;
const hostOps = new Set(['open', 'heartbeat', 'close', 'decide', 'offer', 'complete', 'retry', 'transfer', 'claim']);

export async function handleLobby(req, db, now = Date.now()) {
 if (req.method !== 'POST') return fail('method', 405);
 const source = req.headers.get('origin');
 if (source !== new URL(req.url).origin) return fail('origin', 403);
 const account = accountOf(req);
 if (!account) return fail('auth', 401);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 if (!db) return fail('unavailable', 503);
 const p = await readBounded(req);
 if (!uuid(p?.room) || typeof p.op !== 'string') return fail('invalid', 400);
 const sql = (query, ...args) => db.prepare(query).bind(...args);
 const existing = () => sql('SELECT * FROM lobby_rooms WHERE id=? AND account=?', p.room, account).first();
 const request = () => sql('SELECT * FROM lobby_requests WHERE room_id=? AND expires>?', p.room, now).first();
 const status = async () => {
  const r = await request();
  return r ? {attempt: r.attempt, status: r.status, answer: r.status === 'answered' ? r.answer : null} : null;
 };
 const guard =
  'EXISTS (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND owner_key=? AND lease=? AND until_ms>? AND deleted_ms IS NULL)';
 if (p.op === 'presence') {
  const existingRoom = await existing();
  return existingRoom?.deleted_ms != null
   ? json({active: false, deleted: true})
   : json({active: !!existingRoom && existingRoom.until_ms > now});
 }
 if (p.op === 'transfer-status') {
  if (!secret(p.key) || !uuid(p.lease)) return fail('invalid', 400);
  const key = await fingerprint(p.key),
   r = await existing();
  return r?.deleted_ms != null
   ? fail('room-deleted', 410)
   : json({accepted: r?.owner_key === key && r.lease === p.lease});
 }
 if (p.op === 'enter') {
  if (!secret(p.key) || !uuid(p.lease) || typeof p.hasCopy !== 'boolean') return fail('invalid', 400);
  const key = await fingerprint(p.key),
   until = now + LEASE,
   prior = await existing();
  if (!prior) return json({mode: 'wait'});
  if (prior.deleted_ms != null) return fail('room-deleted', 410);
  if (prior.owner_key !== key && prior.approved_guest !== key) return fail('forbidden', 403);
  // Resolve normal admission as a successful outcome, never by provoking
  // an error from open/claim. Only one authorized node can activate a room.
  if (p.hasCopy && prior.until_ms <= now) {
   const change = sql(
    'UPDATE lobby_rooms SET approved_guest=CASE WHEN owner_key=? THEN approved_guest ELSE owner_key END,' +
     'owner_key=?,lease=?,until_ms=? WHERE id=? AND account=? AND deleted_ms IS NULL AND until_ms<=? AND (owner_key=? OR approved_guest=?)',
    key,
    key,
    p.lease,
    until,
    p.room,
    account,
    now,
    key,
    key,
   );
   const prune = sql(
    'DELETE FROM lobby_requests WHERE room_id=? AND EXISTS ' +
     '(SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND owner_key=? AND lease=? AND until_ms=? AND deleted_ms IS NULL)',
    p.room,
    p.room,
    account,
    key,
    p.lease,
    until,
   );
   const [changed] = await db.batch([change, prune]);
   if (changed.meta.changes) return json({mode: 'host', validForMs: LEASE});
  }
  const r = await existing();
  if (r?.deleted_ms != null) return fail('room-deleted', 410);
  if (!r || r.until_ms <= now) return json({mode: 'wait'});
  if (r.owner_key === key)
   return r.lease === p.lease ? json({mode: 'host', validForMs: r.until_ms - now}) : json({mode: 'busy'});
  if (r.approved_guest !== key) return fail('forbidden', 403);
  const controls = await sql(
   'SELECT paused FROM creator_room_controls WHERE room_id=? AND account=?',
   p.room,
   account,
  ).first();
  return json({mode: controls?.paused ? 'paused' : 'join'});
 }
 if (hostOps.has(p.op)) {
  if (!secret(p.key) || !uuid(p.lease)) return fail('invalid', 400);
  const key = await fingerprint(p.key);
  const who = [p.room, account, key, p.lease, now],
   until = now + LEASE;
  if (p.op === 'claim') {
   // A confirmed participant may restart the room, but never while
   // another coordinator holds a live lease. The two keys swap roles,
   // not identities. No snapshot, credits, or gameplay enter the lobby.
   const move = sql(
    `UPDATE lobby_rooms SET owner_key=approved_guest,approved_guest=owner_key,lease=?,until_ms=?
    WHERE id=? AND account=? AND approved_guest=? AND until_ms<=? AND deleted_ms IS NULL`,
    p.lease,
    until,
    p.room,
    account,
    key,
    now,
   );
   const prune = sql(`DELETE FROM lobby_requests WHERE room_id=? AND ${guard}`, p.room, ...who);
   const [moved] = await db.batch([move, prune]);
   if (!moved.meta.changes) {
    const r = await existing();
    if (r?.deleted_ms != null) return fail('room-deleted', 410);
    if (r?.owner_key !== key || r.lease !== p.lease || r.until_ms <= now) return fail('owner-or-busy', 409);
   }
   return json({active: true, request: await status()});
  }
  if (p.op === 'open') {
   const room = await existing();
   // Opening and lease takeover are guarded in SQL, not from stale reads.
   const result = await sql(
    `INSERT INTO lobby_rooms(id,account,owner_key,lease,until_ms) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET lease=excluded.lease,until_ms=excluded.until_ms
    WHERE lobby_rooms.account=excluded.account AND lobby_rooms.owner_key=excluded.owner_key AND lobby_rooms.deleted_ms IS NULL
    AND (lobby_rooms.until_ms<=? OR lobby_rooms.lease=excluded.lease)`,
    p.room,
    account,
    key,
    p.lease,
    until,
    now,
   ).run();
   if (!result.meta.changes)
    return (await existing())?.deleted_ms != null ? fail('room-deleted', 410) : fail('owner-or-busy', 409);
   if (room?.lease !== p.lease)
    await sql(`DELETE FROM lobby_requests WHERE room_id=? AND ${guard}`, p.room, ...who).run();
   await sql('DELETE FROM lobby_requests WHERE expires<=?', now).run();
   return json({active: true, request: await status()});
  }
  if (p.op === 'transfer') {
   if (!uuid(p.nextLease) || p.nextLease === p.lease) return fail('invalid', 400);
   // Atomically change the device holding the lease, not the room/account.
   // No checkpoint or gameplay data is accepted or stored by this endpoint.
   const change = sql(
    `UPDATE lobby_rooms
    SET owner_key=approved_guest,approved_guest=owner_key,lease=?,until_ms=?
    WHERE id=? AND account=? AND owner_key=? AND lease=? AND until_ms>?
      AND approved_guest IS NOT NULL AND approved_guest!=owner_key`,
    p.nextLease,
    until,
    ...who,
   );
   const prune = sql(
    `DELETE FROM lobby_requests WHERE room_id=? AND EXISTS
    (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND approved_guest=? AND lease=?)`,
    p.room,
    p.room,
    account,
    key,
    p.nextLease,
   );
   const [moved] = await db.batch([change, prune]);
   if (moved.meta.changes) return json({accepted: true});
   const r = await existing();
   return r?.approved_guest === key && r.lease === p.nextLease ? json({accepted: true}) : fail('transfer', 409);
  }
  if (p.op === 'heartbeat' || p.op === 'close') {
   const result = await sql(
    `UPDATE lobby_rooms SET until_ms=? WHERE ${guard} AND id=?`,
    p.op === 'close' ? now : until,
    ...who,
    p.room,
   ).run();
   if (!result.meta.changes)
    return (await existing())?.deleted_ms != null ? fail('room-deleted', 410) : fail('lease', 409);
   if (p.op === 'close') {
    await sql(
     `DELETE FROM lobby_requests WHERE room_id=? AND EXISTS
      (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND owner_key=? AND lease=? AND until_ms<=?)`,
     p.room,
     ...who,
    ).run();
    return json({active: false});
   }
   await sql('DELETE FROM lobby_requests WHERE room_id=? AND expires<=?', p.room, now).run();
   return json({active: true, request: await status()});
  }
  if (!uuid(p.attempt)) return fail('invalid', 400);
  let result;
  if (p.op === 'decide') {
   if (typeof p.accept !== 'boolean') return fail('invalid', 400);
   const att = await request();
   if (att?.attempt !== p.attempt || att.status !== 'pending') return fail('attempt', 409);
   const change = sql(
    `UPDATE lobby_requests SET status=?,expires=? WHERE room_id=? AND attempt=? AND status='pending' AND expires>? AND ${guard}`,
    p.accept ? 'approved' : 'rejected',
    now + REQUEST_LIFE,
    p.room,
    p.attempt,
    now,
    ...who,
   );
   // Remember a device only after an actual channel opened, not merely when approving.
   result = await change.run();
  } else if (p.op === 'offer') {
   if (!rtcCode(p.code)) return fail('invalid', 400);
   result = await sql(
    `UPDATE lobby_requests SET status='offered',offer=?,expires=?
    WHERE room_id=? AND attempt=? AND status='approved' AND expires>? AND ${guard}`,
    p.code,
    now + REQUEST_LIFE,
    p.room,
    p.attempt,
    now,
    ...who,
   ).run();
  } else if (p.op === 'complete') {
   const change = sql(
    `UPDATE lobby_requests SET status='connected',offer=NULL,answer=NULL,expires=? WHERE room_id=? AND attempt=? AND status='answered' AND expires>? AND ${guard}`,
    now + REQUEST_LIFE,
    p.room,
    p.attempt,
    now,
    ...who,
   );
   const remember = sql(
    `UPDATE lobby_rooms SET approved_guest=(SELECT guest_key FROM lobby_requests WHERE room_id=? AND attempt=? AND status='connected')
    WHERE id=? AND ${guard} AND EXISTS (SELECT 1 FROM lobby_requests q WHERE q.room_id=? AND q.attempt=? AND q.status='connected' AND (lobby_rooms.approved_guest IS NULL OR lobby_rooms.approved_guest=q.guest_key))`,
    p.room,
    p.attempt,
    p.room,
    ...who,
    p.room,
    p.attempt,
   );
   [result] = await db.batch([change, remember]);
  } else {
   result = await sql(
    `UPDATE lobby_requests SET status='rejected',offer=NULL,answer=NULL,expires=?
    WHERE room_id=? AND attempt=? AND status IN ('approved','offered','answered') AND expires>? AND ${guard}`,
    now + 15000,
    p.room,
    p.attempt,
    now,
    ...who,
   ).run();
  }
  return result.meta.changes ? json({ok: true}) : fail('attempt', 409);
 }

 if (!['request', 'guest-status', 'answer'].includes(p.op) || !secret(p.key) || !uuid(p.attempt))
  return fail('invalid', 400);
 const room = await existing();
 if (room?.deleted_ms != null) return fail('room-deleted', 410);
 if (!room || room.until_ms <= now) return fail('offline', 409);
 const guest = await fingerprint(p.key);
 if (p.op === 'request') {
  const att = await request();
  if (att?.attempt === p.attempt && att.guest_key === guest) return json({ok: true});
  const paused = () =>
   sql('SELECT paused FROM creator_room_controls WHERE room_id=? AND account=?', p.room, account).first();
  if ((await paused())?.paused) return fail('room-paused', 409);
  // An approved guest may replace its own expired browser session on reload,
  // but cannot overwrite another guest or approve itself.
  const result = await sql(
   `INSERT INTO lobby_requests(room_id,attempt,guest_key,status,expires)
   SELECT id,?,?,CASE WHEN approved_guest=? THEN 'approved' ELSE 'pending' END,?
   FROM lobby_rooms WHERE id=? AND account=? AND until_ms>? AND deleted_ms IS NULL AND (approved_guest IS NULL OR approved_guest=?) AND owner_key!=?
   AND NOT EXISTS (SELECT 1 FROM creator_room_controls c WHERE c.room_id=lobby_rooms.id AND c.account=lobby_rooms.account AND c.paused=1)
   ON CONFLICT(room_id) DO UPDATE SET attempt=excluded.attempt,guest_key=excluded.guest_key,status=excluded.status,
   expires=excluded.expires,offer=NULL,answer=NULL
   WHERE lobby_requests.attempt!=excluded.attempt AND (lobby_requests.expires<=? OR lobby_requests.status='rejected' OR lobby_requests.guest_key=excluded.guest_key)`,
   p.attempt,
   guest,
   guest,
   now + REQUEST_LIFE,
   p.room,
   account,
   now,
   guest,
   guest,
   now,
  ).run();
  return result.meta.changes ? json({ok: true}) : fail((await paused())?.paused ? 'room-paused' : 'busy', 409);
 }
 if (p.op === 'guest-status') {
  const att = await request();
  if (att?.attempt !== p.attempt || att.guest_key !== guest) return fail('attempt', 409);
  return json({status: att.status, offer: att.status === 'offered' ? att.offer : null});
 }
 if (!rtcCode(p.code)) return fail('invalid', 400);
 const result = await sql(
  `UPDATE lobby_requests SET status='answered',answer=?,expires=?
  WHERE room_id=? AND attempt=? AND guest_key=? AND status='offered' AND expires>?
  AND EXISTS (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND until_ms>?)`,
  p.code,
  now + REQUEST_LIFE,
  p.room,
  p.attempt,
  guest,
  now,
  p.room,
  account,
  now,
 ).run();
 return result.meta.changes ? json({ok: true}) : fail('attempt', 409);
}
