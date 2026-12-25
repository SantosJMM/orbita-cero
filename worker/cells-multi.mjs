import {fail, fingerprint, json, networkOf, readBounded, secret, uuid} from './http.mjs';
import {MAX_COMMAND_SEQ, MAX_SEQ_STEP, isWorld} from '../dist/cells/multi/checkpoint.mjs';
import {acceptCareer} from '../dist/cells/ships/career.mjs';
// Browser-owned pilots, invitation capability, lease-fenced temporary simulator.
// No OpenAI account or caller-supplied account/user headers are trusted.
const FLIGHT_LIFE = 48 * 3600000;
const LEADER_LEASE = 6000;
const REQUEST_LIFE = 120000;
const MAX_FLIGHTS = 256;
const MAX_NETWORK_FLIGHTS = 16;
// Without a network address every visitor shares one, larger budget.
const CREATE_WINDOW = 600000;
const CREATE_LIMIT = 12;
const SHARED_CREATE_LIMIT = 60;
// A public resource envelope, not a fixed two-seat protocol.
const MAX_PILOTS = 64;
const MAX_REQUESTS = 16;
const MAX_NETWORK_REQUESTS = 4;
const MAX_SDP = 10000;
const MAX_CHECKPOINT = 180000;

const pilotName = s =>
 typeof s === 'string' && [...s].length >= 2 && [...s].length <= 24 && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s) ? s : null;
const pilotWeapon = s => (['laser', 'heavy'].includes(s) ? s : null);
const sequence = n => Number.isSafeInteger(n) && n >= 0;

export async function handleCellsMulti(req, db, now = Date.now()) {
 if (req.method !== 'POST') return fail('method', 405);
 if (req.headers.get('origin') !== new URL(req.url).origin) return fail('origin', 403);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 if (!db) return fail('unavailable', 503);
 const p = await readBounded(req, 240000);
 if (!uuid(p?.id) || !uuid(p?.pilot) || !secret(p?.key) || !uuid(p?.connection)) return fail('invalid', 400);

 const sql = (query, ...args) => db.prepare(query).bind(...args);
 const ctx = {
  req,
  db,
  now,
  p,
  sql,
  hash: await fingerprint(p.key),
  network: networkOf(req),
  room: () => sql('SELECT * FROM cell_flights WHERE id=? AND expires>?', p.id, now).first(),
  pilot: () => sql('SELECT * FROM cell_pilots WHERE flight=? AND id=?', p.id, p.pilot).first(),
 };
 if (['create', 'join', 'resume'].includes(p.op) && p.career !== undefined) {
  if (!uuid(p.career?.id) || !secret(p.career.key)) return fail('invalid', 400);
  ctx.career = {id: p.career.id, hash: await fingerprint(p.career.key), name: pilotName(p.career.name) ?? 'Piloto'};
  const owner = await sql('SELECT key_hash FROM cell_careers WHERE id=?', ctx.career.id).first();
  if (owner && owner.key_hash !== ctx.career.hash) return fail('forbidden', 403);
 }
 if (p.op === 'create') return createFlight(ctx);

 const r = await ctx.room();
 if (!r) return fail('expired', 410);
 const m = await ctx.pilot();
 if (m && m.key_hash !== ctx.hash) return fail('forbidden', 403);
 if (p.op === 'join') return joinFlight(ctx, r, m);
 if (!m) return fail('forbidden', 403);
 if (m.status !== 'approved') return awaitAdmission(ctx, r, m);

 // v89 flights predate the creator column; their first inserted membership
 // is the creator. New flights record the immutable creator explicitly.
 const creator =
  r.creator ?? (await sql('SELECT id FROM cell_pilots WHERE flight=? ORDER BY joined,rowid LIMIT 1', p.id).first())?.id;
 const isCreator = creator === p.pilot;
 // Admission management is separate from the simulation lease. The original
 // creator may inspect and decide from the hangar without taking over flight.
 if (p.op === 'admissions')
  return json({status: 'approved', creator: isCreator, pending: isCreator ? await pendingRequests(ctx) : []});
 if (p.op === 'admission-decision' || p.op === 'decide') return decideAdmission(ctx, r, m, isCreator);
 if (p.op === 'remove') return removePilot(ctx, isCreator);
 if (p.op === 'resume') return resumeFlight(ctx, r);

 if (m.connection !== p.connection) return fail('connection-replaced', 409);
 if (p.op === 'signal') return storeSignal(ctx, r);
 if (p.op === 'sync' && m.career) {
  // The same pilot entered another flight, maybe from another device. Stop
  // here: this flight can no longer save their career.
  const held = await sql('SELECT flight,seat FROM cell_careers WHERE id=?', m.career).first();
  if (held && (held.flight !== p.id || held.seat !== p.pilot)) return fail('career-elsewhere', 409);
 }
 if (p.op === 'sync' || p.op === 'leave') return syncFlight(ctx, r, isCreator);
 return fail('invalid', 400);
}

const holdsLease = ({p, now}, r) => r.leader === p.pilot && r.lease_until > now && p.epoch === r.epoch;

const pendingRequests = async ({sql, p, now}) =>
 (
  await sql(
   `SELECT id,name FROM cell_pilots WHERE flight=? AND status='pending' AND seen>? ORDER BY joined,id`,
   p.id,
   now - REQUEST_LIFE,
  ).all()
 ).results;

// A career lives outside flights and belongs to one seat at a time. Entering
// another flight raises the claim, so late saves from the previous one no
// longer match and cannot undo newer progress.
async function claimCareer({db, now, p, sql, hash, career}) {
 if (!career) return;
 const seat = [p.id, p.pilot];
 const statements = [
  sql(
   'INSERT OR IGNORE INTO cell_careers(id,key_hash,name,claimed,updated) VALUES(?,?,?,?,?)',
   career.id,
   career.hash,
   career.name,
   now,
   now,
  ),
  sql('UPDATE cell_careers SET name=? WHERE id=? AND key_hash=? AND name!=?', career.name, career.id, career.hash, career.name),
 ];
 // A seat from before careers existed keeps its own progress until it expires.
 if (p.op !== 'resume')
  statements.push(
   sql('UPDATE cell_pilots SET career=? WHERE flight=? AND id=? AND key_hash=? AND career IS NULL', career.id, ...seat, hash),
  );
 statements.push(
  sql(
   `UPDATE cell_careers SET flight=?,seat=?,claim=claim+1,claimed=?,base=state
    WHERE id=? AND key_hash=? AND (flight IS NOT ? OR seat IS NOT ?)
    AND EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND career=?)`,
   ...seat,
   now,
   career.id,
   career.hash,
   ...seat,
   ...seat,
   career.id,
  ),
 );
 await db.batch(statements);
}

async function createFlight(ctx) {
 const {db, now, p, sql, hash, network} = ctx;
 const name = pilotName(p.name);
 const weapon = pilotWeapon(p.weapon);
 if (!secret(p.invite) || p.invite === p.key || !name || !weapon) return fail('invalid', 400);
 const invite = await fingerprint(p.invite);
 const existing = await ctx.room();
 if (existing)
  return (await ctx.pilot())?.key_hash === hash
   ? json({status: 'approved', expires: existing.expires})
   : fail('room-limit', 409);

 const bucket = Math.floor(now / CREATE_WINDOW);
 const identity = await fingerprint('cells-create:' + bucket + ':' + (network ?? 'shared'));
 await sql('DELETE FROM cell_creation_budget WHERE bucket<?', bucket - 1).run();
 const budget = await sql(
  `INSERT INTO cell_creation_budget(identity,bucket,uses) VALUES(?,?,1)
   ON CONFLICT(identity,bucket) DO UPDATE SET uses=uses+1 WHERE uses<?`,
  identity,
  bucket,
  network ? CREATE_LIMIT : SHARED_CREATE_LIMIT,
 ).run();
 if (!budget.meta.changes) return fail('creation-rate', 429);

 // One network keeps a bounded number of flights. Its oldest unattended ones
 // make room for a new flight; flights with an active simulator stay.
 const origin = network && (await fingerprint('cells-origin:' + network));
 const surplus = `SELECT id FROM cell_flights WHERE origin=? AND expires>? AND lease_until<=? ORDER BY expires
  LIMIT MAX(0,(SELECT COUNT(*) FROM cell_flights WHERE origin=? AND expires>?)-?)`;
 const surplusArgs = [origin, now, now, origin, now, MAX_NETWORK_FLIGHTS - 1];

 // Bounded cleanup and global budget protect an intentionally public endpoint.
 const expired = 'SELECT id FROM cell_flights WHERE expires<=? LIMIT 32';
 await db.batch([
  sql(`DELETE FROM cell_signals WHERE flight IN (${expired})`, now),
  sql(`DELETE FROM cell_pilots WHERE flight IN (${expired})`, now),
  sql(`DELETE FROM cell_flights WHERE id IN (${expired})`, now),
  sql('DELETE FROM cell_careers WHERE id IN (SELECT id FROM cell_careers WHERE state IS NULL AND updated<=? LIMIT 32)', now - FLIGHT_LIFE),
  sql(`DELETE FROM cell_signals WHERE flight IN (${surplus})`, ...surplusArgs),
  sql(`DELETE FROM cell_pilots WHERE flight IN (${surplus})`, ...surplusArgs),
  sql(`DELETE FROM cell_flights WHERE id IN (${surplus})`, ...surplusArgs),
  sql(
   `INSERT OR IGNORE INTO cell_flights(id,invite_hash,leader,lease_until,expires,creator,origin)
    SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM cell_flights WHERE expires>?)<?
    AND (SELECT COUNT(*) FROM cell_flights WHERE origin=? AND expires>?)<?`,
   p.id,
   invite,
   p.pilot,
   now + LEADER_LEASE,
   now + FLIGHT_LIFE,
   p.pilot,
   origin,
   now,
   MAX_FLIGHTS,
   origin,
   now,
   MAX_NETWORK_FLIGHTS,
  ),
  sql(
   `INSERT OR IGNORE INTO cell_pilots(flight,id,key_hash,name,weapon,status,joined,seen,connection)
    SELECT id,?,?,?,?,'approved',?,?,? FROM cell_flights
    WHERE id=? AND invite_hash=? AND leader=? AND checkpoint IS NULL`,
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
 const r = await ctx.room();
 const m = await ctx.pilot();
 if (!r || m?.key_hash !== hash) return fail('room-limit', 409);
 await claimCareer(ctx);
 return json({status: 'approved', expires: r.expires});
}

async function joinFlight(ctx, r, m) {
 const {now, p, sql, hash, network} = ctx;
 const name = pilotName(p.name);
 const weapon = pilotWeapon(p.weapon);
 if (!secret(p.invite) || (await fingerprint(p.invite)) !== r.invite_hash || !name || !weapon)
  return fail('invite-unavailable', 404);
 const stale = now - REQUEST_LIFE;
 if (m?.status === 'approved' || (m?.status === 'pending' && m.seen > stale))
  return json({status: m.status, expires: r.expires});
 // A refused or removed pilot has to wait before asking again.
 if (m && m.status !== 'pending' && m.seen > stale) return json({status: m.status, expires: r.expires});
 await sql(`DELETE FROM cell_pilots WHERE flight=? AND status!='approved' AND seen<=?`, p.id, stale).run();
 // The queue is separate from the approved seats, and refused requests still
 // count for their network, so one visitor cannot fill it with new identities.
 const origin = network && (await fingerprint('cells-origin:' + network));
 const {approved, waiting, nearby} = await sql(
  `SELECT COALESCE(SUM(status='approved'),0) AS approved,
    COALESCE(SUM(status='pending' AND seen>?),0) AS waiting,
    COALESCE(SUM(status!='approved' AND origin=? AND seen>?),0) AS nearby
   FROM cell_pilots WHERE flight=?`,
  stale,
  origin,
  stale,
  p.id,
 ).first();
 if (approved >= MAX_PILOTS) return fail('flight-capacity', 409);
 if (waiting >= MAX_REQUESTS || nearby >= MAX_NETWORK_REQUESTS) return fail('queue-full', 429);
 const result = await sql(
  `INSERT INTO cell_pilots(flight,id,key_hash,name,weapon,status,joined,seen,connection,origin)
   SELECT ?,?,?,?,?,'pending',?,?,?,?
   WHERE (SELECT COUNT(*) FROM cell_pilots WHERE flight=? AND status='pending' AND seen>?)<?
   ON CONFLICT(flight,id) DO UPDATE SET status='pending',seen=excluded.seen,connection=excluded.connection
   WHERE cell_pilots.key_hash=excluded.key_hash AND cell_pilots.status!='approved'`,
  p.id,
  p.pilot,
  hash,
  name,
  weapon,
  now,
  now,
  p.connection,
  origin,
  p.id,
  stale,
  MAX_REQUESTS,
 ).run();
 if (!result.meta.changes) return fail('queue-full', 429);
 await claimCareer(ctx);
 return json({status: 'pending', expires: r.expires});
}

async function awaitAdmission(ctx, r, m) {
 const {now, p, sql, hash} = ctx;
 if (!['resume', 'sync'].includes(p.op)) return fail('forbidden', 403);
 if (p.op === 'resume') await claimCareer(ctx);
 if (p.op === 'resume')
  await sql(
   'UPDATE cell_pilots SET connection=? WHERE flight=? AND id=? AND key_hash=?',
   p.connection,
   p.id,
   p.pilot,
   hash,
  ).run();
 const expired = m.status === 'pending' && now - m.seen >= REQUEST_LIFE;
 // An actively waiting guest remains pending; disconnected requests expire.
 // A stale connection cannot refresh another tab's request.
 if (m.status === 'pending' && !expired && (p.op === 'resume' || m.connection === p.connection))
  await sql(
   `UPDATE cell_pilots SET seen=? WHERE flight=? AND id=? AND connection=? AND status='pending'`,
   now,
   p.id,
   p.pilot,
   p.connection,
  ).run();
 return json({status: expired ? 'expired' : m.status, expires: r.expires});
}

async function decideAdmission(ctx, r, m, isCreator) {
 const {now, p, sql} = ctx;
 const viaFlight = p.op === 'decide' && m.connection === p.connection && holdsLease(ctx, r);
 if (!(isCreator || viaFlight) || !uuid(p.target) || typeof p.approve !== 'boolean') return fail('forbidden', 403);
 const change = await sql(
  `UPDATE cell_pilots SET status=?,seen=MAX(seen,?) WHERE flight=? AND id=? AND status='pending' AND seen>?
   AND (?='denied' OR (SELECT COUNT(*) FROM cell_pilots WHERE flight=? AND status='approved')<?)
   AND (?=1 OR EXISTS(SELECT 1 FROM cell_flights WHERE id=? AND leader=? AND epoch=? AND lease_until>?
    AND EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND connection=?)))`,
  p.approve ? 'approved' : 'denied',
  p.approve ? 0 : now,
  p.id,
  p.target,
  now - REQUEST_LIFE,
  p.approve ? 'approved' : 'denied',
  p.id,
  MAX_PILOTS,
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

// Only the creator removes pilots: any member can win the simulation lease, so
// that role must not be able to expel the others. A new connection value also
// fences requests of the removed pilot that are already on their way.
async function removePilot({db, now, p, sql}, isCreator) {
 if (!isCreator || !uuid(p.target) || p.target === p.pilot) return fail('forbidden', 403);
 const [change] = await db.batch([
  sql(
   `UPDATE cell_pilots SET status='removed',seen=?,connection=?,commands='[]'
    WHERE flight=? AND id=? AND status='approved'`,
   now,
   crypto.randomUUID(),
   p.id,
   p.target,
  ),
  // Free the lease at once so another pilot continues from the last save.
  sql('UPDATE cell_flights SET lease_until=0 WHERE id=? AND leader=?', p.id, p.target),
  sql('DELETE FROM cell_signals WHERE flight=? AND (sender=? OR recipient=?)', p.id, p.target, p.target),
 ]);
 return change.meta.changes ? json({ok: true}) : fail('unknown-pilot', 409);
}

// Only a newly resumed connection can supersede the old one; old heartbeats
// are fenced by the connection UUID after resume. The local Web Lock also
// prevents two simultaneous tabs from using one saved pilot credential.
async function resumeFlight(ctx, r) {
 const {now, p, sql, hash} = ctx;
 await sql(
  'UPDATE cell_pilots SET connection=?,seen=? WHERE flight=? AND id=? AND key_hash=?',
  p.connection,
  now,
  p.id,
  p.pilot,
  hash,
 ).run();
 await claimCareer(ctx);
 return json({status: 'approved', expires: r.expires});
}

async function storeSignal({now, p, sql}, r) {
 const {type, sdp} = p.description ?? {};
 if (
  !uuid(p.target) ||
  !uuid(p.targetConnection) ||
  !['offer', 'answer'].includes(type) ||
  typeof sdp !== 'string' ||
  sdp.length > MAX_SDP ||
  p.epoch !== r.epoch ||
  r.lease_until <= now ||
  !(p.pilot === r.leader || p.target === r.leader)
 )
  return fail('invalid', 400);
 const recipient = await sql(
  `SELECT connection FROM cell_pilots WHERE flight=? AND id=? AND status='approved' AND seen>?`,
  p.id,
  p.target,
  now - LEADER_LEASE,
 ).first();
 if (recipient?.connection !== p.targetConnection) return fail('stale', 409);
 await sql(
  `INSERT INTO cell_signals(flight,epoch,sender,recipient,sender_conn,recipient_conn,description)
   VALUES(?,?,?,?,?,?,?)
   ON CONFLICT(flight,epoch,sender,recipient) DO UPDATE SET
    sender_conn=excluded.sender_conn,recipient_conn=excluded.recipient_conn,description=excluded.description`,
  p.id,
  r.epoch,
  p.pilot,
  p.target,
  p.connection,
  p.targetConnection,
  // Never keep extra fields: only the SDP length was checked.
  JSON.stringify({type, sdp}),
 ).run();
 return json({ok: true});
}

async function syncFlight(ctx, r, isCreator) {
 const {db, now, p, sql} = ctx;
 const leaving = p.op === 'leave';
 const leading = holdsLease(ctx, r);
 const commands = p.commands ?? [];
 if (
  !Array.isArray(commands) ||
  commands.length > 40 ||
  !commands.every(c => sequence(c?.seq) && c.seq > 0 && c.seq <= MAX_COMMAND_SEQ && typeof c.command?.kind === 'string')
 )
  return fail('invalid', 400);
 const commandSeq = commands.at(-1)?.seq ?? 0;
 const commandText = JSON.stringify(commands);
 if (commandText.length > 12000) return fail('invalid', 400);

 let checkpoint = null;
 if (p.checkpoint !== undefined) {
  const c = p.checkpoint;
  if (!leading || !sequence(c?.seq) || c.seq <= r.seq || c.epoch !== r.epoch) return fail('stale-checkpoint', 409);
  // A huge step would leave no room for later saves; a malformed world would
  // break every pilot who takes over the simulation.
  if (c.seq - r.seq > MAX_SEQ_STEP || !isWorld(c.world)) return fail('invalid-checkpoint', 400);
  checkpoint = JSON.stringify(c);
  if (checkpoint.length > MAX_CHECKPOINT) return fail('checkpoint-too-large', 413);
 }

 // Every write below is fenced by the caller's current connection. Commit the
 // state and release leadership together: a stale former leader cannot write
 // after expiry or after the epoch has changed.
 const connected = 'EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND connection=?)';
 const connection = [p.id, p.pilot, p.connection];
 const statements = [
  sql(
   `UPDATE cell_pilots SET seen=?,commands=CASE WHEN command_seq<=? THEN ? ELSE commands END,
     command_seq=MAX(command_seq,?) WHERE flight=? AND id=? AND connection=?`,
   leaving ? 0 : now,
   commandSeq,
   commandText,
   commandSeq,
   ...connection,
  ),
 ];
 if (checkpoint)
  statements.push(
   sql(
    `UPDATE cell_flights SET checkpoint=?,seq=?
     WHERE id=? AND leader=? AND epoch=? AND lease_until>? AND seq<? AND ${connected}`,
    checkpoint,
    p.checkpoint.seq,
    p.id,
    p.pilot,
    p.epoch,
    now,
    p.checkpoint.seq,
    ...connection,
   ),
  );
 if (checkpoint) statements.push(...(await careerWrites(ctx, connected, connection)));
 if (leading)
  statements.push(
   sql(
    `UPDATE cell_flights SET lease_until=?,expires=?
     WHERE id=? AND leader=? AND epoch=? AND lease_until>? AND ${connected}`,
    leaving ? 0 : now + LEADER_LEASE,
    now + FLIGHT_LIFE,
    p.id,
    p.pilot,
    p.epoch,
    now,
    ...connection,
   ),
  );
 else if (!leaving) statements.push(sql('UPDATE cell_flights SET expires=? WHERE id=?', now + FLIGHT_LIFE, p.id));
 if (leaving)
  statements.push(
   sql(
    'UPDATE cell_pilots SET connection=? WHERE flight=? AND id=? AND connection=?',
    crypto.randomUUID(),
    ...connection,
   ),
  );
 const writes = await db.batch(statements);
 const checkpointAck = checkpoint && writes[1]?.meta.changes ? p.checkpoint.seq : null;
 if (leaving) return json({ok: true});

 r = await ctx.room();
 const current = await ctx.pilot();
 if (current && current.status !== 'approved') return json({status: current.status, expires: r.expires});
 if (current?.connection !== p.connection) return fail('connection-replaced', 409);
 if (r.lease_until <= now) {
  // Election: first active approved browser to CAS after old lease expiry.
  // Never elect a new simulator without the last checkpoint, except before
  // the original simulator has started its world.
  await sql(
   `UPDATE cell_flights SET leader=?,epoch=epoch+1,lease_until=?
    WHERE id=? AND epoch=? AND lease_until<=? AND (checkpoint IS NOT NULL OR leader=?)
    AND EXISTS(SELECT 1 FROM cell_pilots WHERE flight=? AND id=? AND connection=? AND seen>?)`,
   p.pilot,
   now + LEADER_LEASE,
   p.id,
   r.epoch,
   now,
   p.pilot,
   ...connection,
   now - LEADER_LEASE,
  ).run();
  r = await ctx.room();
  await sql('DELETE FROM cell_signals WHERE flight=? AND epoch<?', p.id, r.epoch).run();
 }
 return flightState(ctx, r, isCreator, checkpointAck);
}

// Saves the careers that changed, in the same batch as the checkpoint. The
// flight row only has this sequence number if that checkpoint was accepted.
async function careerWrites({now, p, sql}, connected, connection) {
 const sent = p.careers;
 if (!sent || typeof sent !== 'object' || Array.isArray(sent) || !Object.keys(sent).length) return [];
 const rows = (await sql('SELECT id,seat,claim,claimed,base,state FROM cell_careers WHERE flight=?', p.id).all()).results;
 return rows.flatMap(row => {
  const mine = Object.hasOwn(sent, row.seat) ? sent[row.seat] : null;
  if (mine?.claim !== row.claim) return [];
  const saved = row.state ? JSON.parse(row.state) : null;
  const next = acceptCareer({
   next: mine.state,
   saved,
   base: row.base ? JSON.parse(row.base) : null,
   elapsed: now - row.claimed,
   rivals: rows.length > 1,
  });
  const state = next && JSON.stringify(next);
  if (!state || state === row.state) return [];
  return sql(
   `UPDATE cell_careers SET state=?,points=?,kills=?,deaths=?,updated=?
    WHERE id=? AND claim=? AND ${connected}
    AND EXISTS(SELECT 1 FROM cell_flights WHERE id=? AND leader=? AND epoch=? AND seq=?)`,
   state,
   next.pvp.bounties,
   next.pvp.kills,
   next.pvp.deaths,
   now,
   row.id,
   row.claim,
   ...connection,
   p.id,
   p.pilot,
   p.epoch,
   p.checkpoint.seq,
  );
 });
}

// Careers the simulator has not loaded yet, by seat.
async function newCareers({p, sql}) {
 const rows = (await sql('SELECT seat,claim,state FROM cell_careers WHERE flight=?', p.id).all()).results;
 return Object.fromEntries(
  rows
   .filter(row => p.careers?.[row.seat]?.claim !== row.claim)
   .map(row => [row.seat, {claim: row.claim, state: row.state ? JSON.parse(row.state) : null}]),
 );
}

async function flightState(ctx, r, isCreator, checkpointAck) {
 const {now, p, sql} = ctx;
 const isLeader = r.leader === p.pilot && r.lease_until > now;
 const approved = (
  await sql(
   `SELECT id,name,weapon,connection,seen${isLeader ? ',commands' : ''} FROM cell_pilots
    WHERE flight=? AND status='approved' ORDER BY joined,id`,
   p.id,
  ).all()
 ).results.map(x => ({...x, online: x.seen > now - LEADER_LEASE}));
 const careers = isLeader ? await newCareers(ctx) : {};
 const signals = (
  await sql(
   `SELECT sender,sender_conn,description FROM cell_signals
    WHERE flight=? AND epoch=? AND recipient=? AND recipient_conn=?`,
   p.id,
   r.epoch,
   p.pilot,
   p.connection,
  ).all()
 ).results;
 const needsCheckpoint = (isLeader && p.epoch !== r.epoch) || !sequence(p.seenSeq) || p.seenSeq < r.seq;
 return json({
  status: 'approved',
  leader: r.leader,
  epoch: r.epoch,
  lease: Math.max(0, Math.min(LEADER_LEASE, r.lease_until - now)),
  expires: r.expires,
  creator: isCreator,
  members: approved.map(({id, name, weapon, connection, online}) => ({
   id,
   name,
   weapon,
   connection,
   online,
   ...(careers[id] ? {career: careers[id]} : {}),
  })),
  pending: isLeader || isCreator ? await pendingRequests(ctx) : [],
  inputs: isLeader ? approved.filter(x => x.online).map(x => ({id: x.id, commands: JSON.parse(x.commands)})) : [],
  signals: signals.map(x => ({from: x.sender, connection: x.sender_conn, description: JSON.parse(x.description)})),
  checkpointAck,
  checkpoint: r.checkpoint && needsCheckpoint ? JSON.parse(r.checkpoint) : null,
 });
}
