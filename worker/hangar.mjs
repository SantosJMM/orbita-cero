import {accountOf, fail, fingerprint, json, readBounded, rtcCode, secret, uuid} from './http.mjs';
const HANGAR_PULSE = 35000,
 HANGAR_REQUEST = 10 * 60 * 1000,
 HANGAR_REJECTION = 120000;
const hangarOps = new Set([
 'inspect',
 'create',
 'request',
 'decide',
 'leave-flight',
 'wire-read',
 'wire-offer',
 'wire-answer',
 'wire-receipt',
]);
function hangarCallsign(value) {
 if (typeof value !== 'string' || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) return null;
 const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
 return [...name].length >= 2 && [...name].length <= 24 && /[\p{L}\p{N}]/u.test(name) ? name : null;
}
export async function handleHangar(req, db, now = Date.now()) {
 if (req.method !== 'POST') return fail('method', 405);
 if (req.headers.get('origin') !== new URL(req.url).origin) return fail('origin', 403);
 const account = accountOf(req);
 if (!account) return fail('auth', 401);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 if (!db) return fail('unavailable', 503);
 const p = await readBounded(req, 35000);
 if (!uuid(p?.room) || !secret(p?.key) || !hangarOps.has(p?.op)) return fail('invalid', 400);
 const key = await fingerprint(p.key),
  sql = (query, ...args) => db.prepare(query).bind(...args);
 const room = () =>
  sql(
   'SELECT r.*,COALESCE(c.paused,0) AS paused FROM lobby_rooms r LEFT JOIN creator_room_controls c ON c.room_id=r.id AND c.account=r.account WHERE r.id=? AND r.account=?',
   p.room,
   account,
  ).first();
 const pending = () =>
  sql(
   'SELECT request_id,guest_key,callsign,status,until_ms FROM hangar_admissions WHERE room_id=? AND until_ms>?',
   p.room,
   now,
  ).first();
 if (p.op === 'create') {
  await sql(
   'INSERT INTO lobby_rooms(id,account,owner_key,lease,until_ms) VALUES(?,?,?,?,0) ON CONFLICT(id) DO NOTHING',
   p.room,
   account,
   key,
   '',
  ).run();
  const r = await room();
  // An idempotent retry cannot overwrite a room, seize an active lease, or revive a deletion.
  if (r?.deleted_ms != null) return fail('room-deleted', 410);
  return r?.owner_key === key ? json({created: true, active: r.until_ms > now}) : fail('forbidden', 403);
 }
 const r = await room();
 if (!r) return p.op === 'inspect' ? json({state: 'missing'}) : fail('unknown-room', 404);
 if (r.deleted_ms != null) return p.op === 'inspect' ? json({state: 'deleted'}) : fail('room-deleted', 410);
 const owner = r.owner_key === key,
  member = owner || r.approved_guest === key;
 if (p.op.startsWith('wire-')) {
  if (!member || !r.approved_guest) return fail('wire-member', 403);
  const lower = r.owner_key < r.approved_guest ? r.owner_key : r.approved_guest;
  const offerer = lower === key;
  const entitlement =
   'EXISTS (SELECT 1 FROM lobby_rooms x WHERE x.id=? AND x.account=? AND x.deleted_ms IS NULL AND x.approved_guest IS NOT NULL AND (x.owner_key=? OR x.approved_guest=?))';
  const identity = [p.room, account, key, key];
  if (p.op === 'wire-read') {
   const current = await sql(
    'SELECT attempt,offer,answer FROM hangar_wire WHERE room_id=? AND until_ms>? AND ' + entitlement,
    p.room,
    now,
    ...identity,
   ).first();
   return json({
    role: offerer ? 'offer' : 'answer',
    attempt: current?.attempt ?? null,
    offer: offerer ? null : (current?.offer ?? null),
    answer: offerer ? (current?.answer ?? null) : null,
   });
  }
  if (!uuid(p.attempt)) return fail('invalid', 400);
  if (p.op === 'wire-receipt') {
   if (!offerer) return fail('forbidden', 403);
   // The offerer sends this only after the control channel opens.
   await sql(
    'DELETE FROM hangar_wire WHERE room_id=? AND attempt=? AND ' + entitlement,
    p.room,
    p.attempt,
    ...identity,
   ).run();
   return json({ok: true});
  }
  if (!rtcCode(p.code)) return fail('invalid', 400);
  if (p.op === 'wire-offer') {
   if (!offerer) return fail('forbidden', 403);
   const result = await sql(
    'INSERT INTO hangar_wire(room_id,attempt,offer,until_ms) SELECT ?,?,?,? WHERE ' +
     entitlement +
     ' ON CONFLICT(room_id) DO UPDATE SET attempt=excluded.attempt,offer=excluded.offer,answer=NULL,until_ms=excluded.until_ms',
    p.room,
    p.attempt,
    p.code,
    now + 40000,
    ...identity,
   ).run();
   return result.meta.changes ? json({ok: true}) : fail('wire-member', 403);
  }
  if (offerer) return fail('forbidden', 403);
  const result = await sql(
   'UPDATE hangar_wire SET answer=? WHERE room_id=? AND attempt=? AND until_ms>? AND (answer IS NULL OR answer=?) AND ' +
    entitlement,
   p.code,
   p.room,
   p.attempt,
   now,
   p.code,
   ...identity,
  ).run();
  return result.meta.changes ? json({ok: true}) : fail('wire-stale', 409);
 }
 if (p.op === 'leave-flight') {
  if (!member) return fail('forbidden', 403);
  await sql('UPDATE hangar_presence SET flight_until_ms=0 WHERE room_id=? AND node_key=?', p.room, key).run();
  return json({cleared: true});
 }
 if (p.op === 'inspect') {
  const area = p.area === 'hangar' || p.area === 'flight' ? p.area : null;
  if (area && member) {
   const name = hangarCallsign(p.name),
    end = now + HANGAR_PULSE;
   await sql(
    'INSERT INTO hangar_presence(room_id,node_key,area,until_ms,callsign,hangar_until_ms,flight_until_ms) ' +
     'SELECT id,?,?,?,?,?,? FROM lobby_rooms WHERE id=? AND account=? AND deleted_ms IS NULL AND (owner_key=? OR approved_guest=?) ' +
     'ON CONFLICT(room_id,node_key) DO UPDATE SET area=excluded.area,until_ms=MAX(hangar_presence.until_ms,excluded.until_ms), ' +
     'callsign=COALESCE(excluded.callsign,hangar_presence.callsign),hangar_until_ms=MAX(hangar_presence.hangar_until_ms,excluded.hangar_until_ms), ' +
     'flight_until_ms=MAX(hangar_presence.flight_until_ms,excluded.flight_until_ms)',
    key,
    area,
    end,
    name,
    area === 'hangar' ? end : 0,
    area === 'flight' ? end : 0,
    p.room,
    account,
    key,
    key,
   ).run();
  }
  const incoming = await pending();
  if (!incoming && owner) await sql('DELETE FROM hangar_admissions WHERE room_id=? AND until_ms<=?', p.room, now).run();
  const active = r.until_ms > now;
  const rows = (
   await sql(
    'SELECT node_key,callsign,hangar_until_ms,flight_until_ms FROM hangar_presence WHERE room_id=? AND (node_key=? OR node_key=?)',
    p.room,
    r.owner_key,
    r.approved_guest ?? '',
   ).all()
  ).results;
  const effective = [r.owner_key, r.approved_guest]
   .filter(Boolean)
   .map((id, index) => {
    const live = rows.find(row => row.node_key === id),
     coordinator = id === r.owner_key && active;
    const area = coordinator || live?.flight_until_ms > now ? 'flight' : live?.hangar_until_ms > now ? 'hangar' : null;
    return area
     ? {
        self: id === key,
        name: live?.callsign ?? (index === 0 ? 'Piloto de la sala' : 'Piloto invitado'),
        area,
        coordinator,
       }
     : null;
   })
   .filter(Boolean);
  const peer = effective.find(x => !x.self);
  return json({
   state: 'known',
   active,
   member,
   paused: !!r.paused,
   full: !!r.approved_guest,
   peerOnline: !!peer,
   peerArea: peer?.area ?? null,
   ...(member ? {nodeCount: effective.length, nodes: effective} : {}),
   requested: !member && incoming?.guest_key === key ? incoming.status : null,
   incoming:
    owner && !r.approved_guest && incoming?.status === 'pending'
     ? {id: incoming.request_id, name: incoming.callsign, until: incoming.until_ms}
     : null,
  });
 }
 if (p.op === 'request') {
  if (member) return json({admitted: true});
  if (r.paused) return fail('room-paused', 409);
  if (r.approved_guest) return fail('full', 409);
  const name = hangarCallsign(p.name);
  if (!name) return fail('invalid', 400);
  const before = await pending();
  if (before?.guest_key === key && before.status === 'pending') return json({requested: true});
  const result = await sql(
   'INSERT INTO hangar_admissions(room_id,request_id,guest_key,callsign,status,until_ms) ' +
    "SELECT l.id,?,?,?,'pending',? FROM lobby_rooms l WHERE l.id=? AND l.account=? AND l.deleted_ms IS NULL AND l.approved_guest IS NULL AND l.owner_key!=? " +
    'AND NOT EXISTS (SELECT 1 FROM creator_room_controls c WHERE c.room_id=l.id AND c.account=l.account AND c.paused=1) ' +
    'ON CONFLICT(room_id) DO UPDATE SET request_id=excluded.request_id,guest_key=excluded.guest_key,callsign=excluded.callsign,status=excluded.status,until_ms=excluded.until_ms ' +
    "WHERE hangar_admissions.until_ms<=? OR (hangar_admissions.status='rejected' AND hangar_admissions.guest_key!=excluded.guest_key)",
   crypto.randomUUID(),
   key,
   name,
   now + HANGAR_REQUEST,
   p.room,
   account,
   key,
   now,
  ).run();
  return result.meta.changes ? json({requested: true}) : fail('pending', 409);
 }
 if (!owner) return fail('forbidden', 403);
 if (!uuid(p.request) || typeof p.accept !== 'boolean') return fail('invalid', 400);
 if (r.paused && p.accept) return fail('room-paused', 409);
 if (p.accept) {
  const requestMatch =
   "SELECT guest_key FROM hangar_admissions WHERE room_id=? AND request_id=? AND status='pending' AND until_ms>?";
  const changed = sql(
   'UPDATE lobby_rooms SET approved_guest=(' +
    requestMatch +
    ') WHERE id=? AND account=? AND owner_key=? AND deleted_ms IS NULL AND approved_guest IS NULL ' +
    'AND NOT EXISTS (SELECT 1 FROM creator_room_controls c WHERE c.room_id=lobby_rooms.id AND c.account=lobby_rooms.account AND c.paused=1) ' +
    'AND EXISTS (' +
    requestMatch +
    ')',
   p.room,
   p.request,
   now,
   p.room,
   account,
   key,
   p.room,
   p.request,
   now,
  );
  const discard = sql(
   'DELETE FROM hangar_admissions WHERE room_id=? AND request_id=? AND EXISTS ' +
    '(SELECT 1 FROM lobby_rooms r WHERE r.id=? AND r.account=? AND r.owner_key=? AND r.approved_guest=hangar_admissions.guest_key)',
   p.room,
   p.request,
   p.room,
   account,
   key,
  );
  const prune = sql(
   'DELETE FROM lobby_requests WHERE room_id=? AND EXISTS ' +
    '(SELECT 1 FROM lobby_rooms r WHERE r.id=? AND r.account=? AND r.owner_key=? AND r.approved_guest IS NOT NULL AND r.approved_guest!=lobby_requests.guest_key)',
   p.room,
   p.room,
   account,
   key,
  );
  const [result] = await db.batch([changed, discard, prune]);
  return result.meta.changes ? json({admitted: true}) : fail('request-ended', 409);
 }
 const result = await sql(
  "UPDATE hangar_admissions SET status='rejected',callsign='',until_ms=? WHERE room_id=? AND request_id=? AND status='pending' AND until_ms>? " +
   'AND EXISTS (SELECT 1 FROM lobby_rooms WHERE id=? AND account=? AND owner_key=? AND deleted_ms IS NULL AND approved_guest IS NULL)',
  now + HANGAR_REJECTION,
  p.room,
  p.request,
  now,
  p.room,
  account,
  key,
 ).run();
 return result.meta.changes ? json({admitted: false}) : fail('request-ended', 409);
}
