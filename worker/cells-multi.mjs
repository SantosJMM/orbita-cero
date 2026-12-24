import {fail, fingerprint, json, readBounded, secret, uuid} from './http.mjs';
// Browser-owned pilots, invitation capability, lease-fenced temporary simulator.
// No OpenAI account or caller-supplied account/user headers are trusted.
const MULTI_LIFE = 48 * 3600000,
 MULTI_LEASE = 6000,
 MULTI_GUEST = 120000;
const multiName = s =>
 typeof s === 'string' && [...s].length >= 2 && [...s].length <= 24 && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s) ? s : null;
const multiWeapon = s => ['laser', 'heavy'].includes(s);
const multiSeq = n => Number.isSafeInteger(n) && n >= 0;
export async function handleCellsMulti(req, db, now = Date.now()) {
 if (req.method !== 'POST') return fail('method', 405);
 if (req.headers.get('origin') !== new URL(req.url).origin) return fail('origin', 403);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 if (!db) return fail('unavailable', 503);
 const p = await readBounded(req, 240000);
 if (!uuid(p?.id) || !uuid(p?.pilot) || !secret(p?.key) || !uuid(p?.connection)) return fail('invalid', 400);
 const hash = await fingerprint(p.key),
  sql = (s, ...args) => db.prepare(s).bind(...args);
 const room = () => sql('SELECT * FROM cell_flights WHERE id=? AND expires>?', p.id, now).first();
 const pilot = () => sql('SELECT * FROM cell_pilots WHERE flight=? AND id=?', p.id, p.pilot).first();
 const name = multiName(p.name),
  weapon = multiWeapon(p.weapon) ? p.weapon : null;
 if (p.op === 'create') {
  if (!secret(p.invite) || p.invite === p.key || !name || !weapon) return fail('invalid', 400);
  const invite = await fingerprint(p.invite);
  const existing = await room(),
   existingPilot = await pilot();
  if (existing)
   return existingPilot?.key_hash === hash
    ? json({status: 'approved', expires: existing.expires})
    : fail('room-limit', 409);
  const address = req.headers.get('cf-connecting-ip');
  if (address) {
   const bucket = Math.floor(now / 600000),
    identity = await fingerprint('cells-create:' + bucket + ':' + address);
   await sql('DELETE FROM cell_creation_budget WHERE bucket<?', bucket - 1).run();
   const budget = await sql(
    'INSERT INTO cell_creation_budget(identity,bucket,uses) VALUES(?,?,1) ON CONFLICT(identity,bucket) DO UPDATE SET uses=uses+1 WHERE uses<12',
    identity,
    bucket,
   ).run();
   if (!budget.meta.changes) return fail('creation-rate', 429);
  }
  // Bounded cleanup and global budget protect an intentionally public endpoint.
  await db.batch([
   sql('DELETE FROM cell_signals WHERE flight IN (SELECT id FROM cell_flights WHERE expires<=? LIMIT 32)', now),
   sql('DELETE FROM cell_pilots WHERE flight IN (SELECT id FROM cell_flights WHERE expires<=? LIMIT 32)', now),
   sql('DELETE FROM cell_flights WHERE id IN (SELECT id FROM cell_flights WHERE expires<=? LIMIT 32)', now),
   sql(
    'INSERT OR IGNORE INTO cell_flights(id,invite_hash,leader,lease_until,expires,creator) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM cell_flights WHERE expires>?)<256',
    p.id,
    invite,
    p.pilot,
    now + MULTI_LEASE,
    now + MULTI_LIFE,
    p.pilot,
    now,
   ),
   sql(
    "INSERT OR IGNORE INTO cell_pilots(flight,id,key_hash,name,weapon,status,joined,seen,connection) SELECT id,?,?,?,?, 'approved',?,?,? FROM cell_flights WHERE id=? AND invite_hash=? AND leader=? AND checkpoint IS NULL",
    p.pilot,
    hash,
    name,
    weapon,
    now,
    now,
    p.connection,
    p.id,
    invite,
    p.pilot,
   ),
  ]);
  const r = await room(),
   m = await pilot();
  return r && m?.key_hash === hash ? json({status: 'approved', expires: r.expires}) : fail('room-limit', 409);
 }
 let r = await room();
 if (!r) return fail('expired', 410);
 let m = await pilot();
 if (m && m.key_hash !== hash) return fail('forbidden', 403);
 if (p.op === 'join') {
  if (!secret(p.invite) || (await fingerprint(p.invite)) !== r.invite_hash || !name || !weapon)
   return fail('invite-unavailable', 404);
  if (m?.status === 'approved') return json({status: 'approved', expires: r.expires});
  if (m && m.status === 'pending' && m.seen > now - MULTI_GUEST) return json({status: 'pending', expires: r.expires});
  await sql("DELETE FROM cell_pilots WHERE flight=? AND status!='approved' AND seen<=?", p.id, now - MULTI_GUEST).run();
  // 64 is a public resource envelope, not a fixed two-seat protocol.
  const result = await sql(
   "INSERT INTO cell_pilots(flight,id,key_hash,name,weapon,status,joined,seen,connection) SELECT ?,?,?,?,?,'pending',?,?,? WHERE (SELECT COUNT(*) FROM cell_pilots WHERE flight=? AND (status='approved' OR (status='pending' AND seen>?)))<64 ON CONFLICT(flight,id) DO UPDATE SET status='pending', seen=excluded.seen,connection=excluded.connection WHERE cell_pilots.key_hash=excluded.key_hash AND cell_pilots.status!='approved'",
   p.id,
   p.pilot,
   hash,
   name,
   weapon,
   now,
   now,
   p.connection,
   p.id,
   now - MULTI_GUEST,
  ).run();
  return result.meta.changes ? json({status: 'pending', expires: r.expires}) : fail('flight-capacity', 409);
 }
 if (!m) return fail('forbidden', 403);
 if (m.status !== 'approved') {
  if (p.op === 'resume')
   await sql(
    'UPDATE cell_pilots SET connection=? WHERE flight=? AND id=? AND key_hash=?',
    p.connection,
    p.id,
    p.pilot,
    hash,
   ).run();
  if (['resume', 'sync'].includes(p.op)) {
   const expired = m.status === 'pending' && now - m.seen >= MULTI_GUEST;
   // An actively waiting guest remains pending; disconnected requests expire.
   // A stale connection cannot refresh another tab's request.
   if (m.status === 'pending' && !expired && (p.op === 'resume' || m.connection === p.connection))
    await sql(
     "UPDATE cell_pilots SET seen=? WHERE flight=? AND id=? AND connection=? AND status='pending'",
     now,
     p.id,
     p.pilot,
     p.connection,
    ).run();
   return json({status: expired ? 'expired' : m.status, expires: r.expires});
  }
  return fail('forbidden', 403);
 }
 const currentLeader = () => r.leader === p.pilot && r.lease_until > now && p.epoch === r.epoch;
 // v89 flights predate the creator column; their first inserted membership
 // is the creator. New flights record the immutable creator explicitly.
 const creator =
  r.creator ?? (await sql('SELECT id FROM cell_pilots WHERE flight=? ORDER BY joined,rowid LIMIT 1', p.id).first())?.id;
 const isCreator = creator === p.pilot;
 const requests = () =>
  sql(
   "SELECT id,name FROM cell_pilots WHERE flight=? AND status='pending' AND seen>? ORDER BY joined,id",
   p.id,
   now - MULTI_GUEST,
  ).all();
 // Admission management is separate from the simulation lease. The original
 // creator may inspect and decide from the hangar without taking over flight.
 if (p.op === 'admissions')
  return json({status: 'approved', creator: isCreator, pending: isCreator ? (await requests()).results : []});
 if (p.op === 'admission-decision' || p.op === 'decide') {
  const viaFlight = p.op === 'decide' && m.connection === p.connection && currentLeader();
  if (!(isCreator || viaFlight) || !uuid(p.target) || typeof p.approve !== 'boolean') return fail('forbidden', 403);
  const change = await sql(
   "UPDATE cell_pilots SET status=? WHERE flight=? AND id=? AND status='pending' AND seen>? AND ( ?=1 OR EXISTS(SELECT 1 FROM cell_flights WHERE id=? AND leader=? AND epoch=? AND lease_until>? AND EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND connection=?)))",
   p.approve ? 'approved' : 'denied',
   p.id,
   p.target,
   now - MULTI_GUEST,
   isCreator ? 1 : 0,
   p.id,
   p.pilot,
   p.epoch ?? 0,
   now,
   p.id,
   p.pilot,
   p.connection,
  ).run();
  return change.meta.changes ? json({ok: true}) : fail('request-expired', 409);
 }
 // Only a newly resumed connection can supersede the old one; old heartbeats
 // are fenced by the connection UUID after resume. The local Web Lock also
 // prevents two simultaneous tabs from using one saved pilot credential.
 if (p.op === 'resume') {
  await sql(
   'UPDATE cell_pilots SET connection=?,seen=? WHERE flight=? AND id=? AND key_hash=?',
   p.connection,
   now,
   p.id,
   p.pilot,
   hash,
  ).run();
  return json({status: 'approved', expires: r.expires});
 }
 if (m.connection !== p.connection) return fail('connection-replaced', 409);
 if (p.op === 'signal') {
  if (
   !uuid(p.target) ||
   !uuid(p.targetConnection) ||
   !['offer', 'answer'].includes(p.description?.type) ||
   typeof p.description.sdp !== 'string' ||
   p.description.sdp.length > 10000 ||
   p.epoch !== r.epoch ||
   r.lease_until <= now ||
   !(p.pilot === r.leader || p.target === r.leader)
  )
   return fail('invalid', 400);
  const recipient = await sql(
   "SELECT connection FROM cell_pilots WHERE flight=? AND id=? AND status='approved' AND seen>?",
   p.id,
   p.target,
   now - MULTI_LEASE,
  ).first();
  if (recipient?.connection !== p.targetConnection) return fail('stale', 409);
  await sql(
   'INSERT INTO cell_signals(flight,epoch,sender,recipient,sender_conn,recipient_conn,description) VALUES(?,?,?,?,?,?,?) ON CONFLICT(flight,epoch,sender,recipient) DO UPDATE SET sender_conn=excluded.sender_conn,recipient_conn=excluded.recipient_conn,description=excluded.description',
   p.id,
   r.epoch,
   p.pilot,
   p.target,
   p.connection,
   p.targetConnection,
   JSON.stringify(p.description),
  ).run();
  return json({ok: true});
 }
 if (!['sync', 'leave'].includes(p.op)) return fail('invalid', 400);
 const leaving = p.op === 'leave';
 const commands =
  Array.isArray(p.commands) &&
  p.commands.length <= 40 &&
  p.commands.every(c => multiSeq(c?.seq) && c.seq > 0 && typeof c.command?.kind === 'string')
   ? p.commands
   : null;
 if (p.commands !== undefined && !commands) return fail('invalid', 400);
 const cmdSeq = commands?.at(-1)?.seq ?? 0,
  cmdText = JSON.stringify(commands ?? []);
 if (cmdText.length > 12000) return fail('invalid', 400);
 let checkpoint = null;
 if (p.checkpoint !== undefined) {
  const c = p.checkpoint;
  if (
   !currentLeader() ||
   !multiSeq(c?.seq) ||
   c.seq <= r.seq ||
   c?.epoch !== r.epoch ||
   !c.world ||
   typeof c.world !== 'object'
  )
   return fail('stale-checkpoint', 409);
  checkpoint = JSON.stringify(c);
  if (checkpoint.length > 180000) return fail('checkpoint-too-large', 413);
 }
 // Commit the state and release leadership together. A stale former
 // leader cannot write after expiry or after the epoch has changed.
 const statements = [
  sql(
   'UPDATE cell_pilots SET seen=?,commands=CASE WHEN command_seq<=? THEN ? ELSE commands END,command_seq=MAX(command_seq,?) WHERE flight=? AND id=? AND connection=?',
   leaving ? 0 : now,
   cmdSeq,
   cmdText,
   cmdSeq,
   p.id,
   p.pilot,
   p.connection,
  ),
 ];
 if (checkpoint)
  statements.push(
   sql(
    'UPDATE cell_flights SET checkpoint=?,seq=? WHERE id=? AND leader=? AND epoch=? AND lease_until>? AND seq<? AND EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND connection=?)',
    checkpoint,
    p.checkpoint.seq,
    p.id,
    p.pilot,
    p.epoch,
    now,
    p.checkpoint.seq,
    p.id,
    p.pilot,
    p.connection,
   ),
  );
 if (currentLeader())
  statements.push(
   sql(
    'UPDATE cell_flights SET lease_until=?,expires=? WHERE id=? AND leader=? AND epoch=? AND lease_until>? AND EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND connection=?)',
    leaving ? 0 : now + MULTI_LEASE,
    now + MULTI_LIFE,
    p.id,
    p.pilot,
    p.epoch,
    now,
    p.id,
    p.pilot,
    p.connection,
   ),
  );
 else if (!leaving) statements.push(sql('UPDATE cell_flights SET expires=? WHERE id=?', now + MULTI_LIFE, p.id));
 if (leaving)
  statements.push(
   sql(
    'UPDATE cell_pilots SET connection=? WHERE flight=? AND id=? AND connection=?',
    crypto.randomUUID(),
    p.id,
    p.pilot,
    p.connection,
   ),
  );
 const writes = await db.batch(statements);
 const checkpointAck = checkpoint && writes[1]?.meta.changes ? p.checkpoint.seq : null;
 if (leaving) return json({ok: true});
 r = await room();
 if ((await pilot())?.connection !== p.connection) return fail('connection-replaced', 409);
 if (r.lease_until <= now) {
  // Election: first active approved browser to CAS after old lease expiry.
  // Never elect a new simulator without the last checkpoint, except before
  // the original simulator has started its world.
  await sql(
   'UPDATE cell_flights SET leader=?,epoch=epoch+1,lease_until=? WHERE id=? AND epoch=? AND lease_until<=? AND (checkpoint IS NOT NULL OR leader=?) AND EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND connection=? AND seen>?)',
   p.pilot,
   now + MULTI_LEASE,
   p.id,
   r.epoch,
   now,
   p.pilot,
   p.id,
   p.pilot,
   p.connection,
   now - MULTI_LEASE,
  ).run();
  r = await room();
  await sql('DELETE FROM cell_signals WHERE flight=? AND epoch<?', p.id, r.epoch).run();
 }
 const members = (
  await sql(
   "SELECT id,name,weapon,connection,seen,joined FROM cell_pilots WHERE flight=? AND status='approved' ORDER BY joined,id",
   p.id,
  ).all()
 ).results.map(x => ({
  id: x.id,
  name: x.name,
  weapon: x.weapon,
  connection: x.connection,
  online: x.seen > now - MULTI_LEASE,
 }));
 const isLeader = r.leader === p.pilot && r.lease_until > now;
 const pending = isLeader || isCreator ? (await requests()).results : [];
 const inputs = isLeader
  ? (
     await sql(
      "SELECT id,commands FROM cell_pilots WHERE flight=? AND status='approved' AND seen>?",
      p.id,
      now - MULTI_LEASE,
     ).all()
    ).results.map(x => ({id: x.id, commands: JSON.parse(x.commands)}))
  : [];
 const signals = (
  await sql(
   'SELECT sender,sender_conn,description FROM cell_signals WHERE flight=? AND epoch=? AND recipient=? AND recipient_conn=?',
   p.id,
   r.epoch,
   p.pilot,
   p.connection,
  ).all()
 ).results.map(x => ({from: x.sender, connection: x.sender_conn, description: JSON.parse(x.description)}));
 return json({
  status: 'approved',
  leader: r.leader,
  epoch: r.epoch,
  lease: Math.max(0, Math.min(MULTI_LEASE, r.lease_until - now)),
  expires: r.expires,
  members,
  pending,
  inputs,
  signals,
  checkpointAck,
  checkpoint:
   r.checkpoint && ((isLeader && p.epoch !== r.epoch) || !multiSeq(p.seenSeq) || p.seenSeq < r.seq)
    ? JSON.parse(r.checkpoint)
    : null,
 });
}
