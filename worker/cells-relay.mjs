import {accountOf, fail, fingerprint, json, readBounded, secret, uuid} from './http.mjs';
// Same-site two-seat mailboxes. Flight simulation never runs on the Worker.
export async function handleCellsRelay(req, db, now = Date.now()) {
 if (req.method !== 'POST') return fail('method', 405);
 if (req.headers.get('origin') !== new URL(req.url).origin) return fail('origin', 403);
 const account = accountOf(req);
 if (!account) return fail('auth', 401);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 if (!db) return fail('unavailable', 503);
 const p = await readBounded(req, 30000);
 if (!uuid(p?.id) || !secret(p?.key)) return fail('invalid', 400);
 const key = await fingerprint(p.key),
  recent = now - 120000,
  renewUntil = now + 3600000;
 const sql = (query, ...params) => db.prepare(query).bind(...params);
 const read = () => sql('SELECT * FROM cells_relay WHERE id=? AND expires>?', p.id, now).first();
 if (p.op === 'create') {
  if (!secret(p.invite) || p.invite === p.key) return fail('invalid', 400);
  const invite = await fingerprint(p.invite),
   expires = renewUntil;
  const [, created] = await db.batch([
   sql('DELETE FROM cells_relay WHERE id IN (SELECT id FROM cells_relay WHERE expires<=? LIMIT 64)', now),
   sql(
    `INSERT OR IGNORE INTO cells_relay(id,account,host_key,invite_key,expires,a_ms)
    SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM cells_relay WHERE account=? AND expires>? AND (a_ms>? OR b_ms>?))<8`,
    p.id,
    account,
    key,
    invite,
    expires,
    now,
    account,
    now,
    recent,
    recent,
   ),
  ]);
  const row = created.meta.changes ? null : await read();
  return created.meta.changes || (row?.account === account && row.host_key === key)
   ? json({ok: true, expires: row?.expires ?? expires})
   : fail('room-limit', 409);
 }
 const row = await read();
 if (!row) return fail('expired', 410);
 const host = row.account === account && row.host_key === key;
 const guest = (row.guest_account ?? row.account) === account && row.guest_key === key;
 const requester = row.request_account === account && row.request_key === key;
 const side = host ? 'a' : guest ? 'b' : null,
  owner = row.account;
 const admission = () =>
  host && row.request_state === 'pending' && now - row.request_ms < 120000
   ? {id: row.request_id, accountHint: row.request_account.slice(-8)}
   : null;
 if (p.op === 'join') {
  if (guest) return json({ok: true, status: 'approved'});
  if (!secret(p.invite) || (await fingerprint(p.invite)) !== row.invite_key || row.host_key === key || row.guest_key)
   return fail('invite-unavailable', 404);
  if (requester && now - row.request_ms < 120000) return json({ok: true, status: row.request_state});
  if (account === owner && !(row.request_state === 'pending' && now - row.request_ms < 120000)) {
   const joined = await sql(
    `UPDATE cells_relay SET guest_key=?,guest_account=?,b_ms=?
    WHERE id=? AND account=? AND expires>? AND guest_key IS NULL
    AND (request_state IS NULL OR request_state<>'pending' OR request_ms<=?)`,
    key,
    account,
    now,
    p.id,
    owner,
    now,
    now - 120000,
   ).run();
   return joined.meta.changes ? json({ok: true, status: 'approved'}) : fail('invite-unavailable', 404);
  }
  const requested = await sql(
   `UPDATE cells_relay SET request_account=?,request_key=?,request_id=?,request_state='pending',request_ms=?
   WHERE id=? AND account=? AND expires>? AND guest_key IS NULL
   AND (request_state IS NULL OR request_state<>'pending' OR request_ms<=?)`,
   account,
   key,
   crypto.randomUUID(),
   now,
   p.id,
   owner,
   now,
   now - 120000,
  ).run();
  return requested.meta.changes ? json({ok: true, status: 'pending'}) : fail('invite-unavailable', 404);
 }
 if (p.op === 'join-status') {
  if (guest) return json({status: 'approved'});
  if (requester && now - row.request_ms < 120000) return json({status: row.request_state});
  return fail('invite-unavailable', 404);
 }
 if (p.op === 'decide') {
  if (!host || !uuid(p.request) || typeof p.approve !== 'boolean') return fail('forbidden', 403);
  const decision = p.approve
   ? "guest_key=request_key,guest_account=request_account,b_ms=request_ms,request_state='approved'"
   : "request_state='denied'";
  const changed = await sql(
   `UPDATE cells_relay SET ${decision} WHERE id=? AND account=? AND host_key=? AND guest_key IS NULL
   AND request_id=? AND request_state='pending' AND request_ms>? AND expires>?`,
   p.id,
   owner,
   key,
   p.request,
   now - 120000,
   now,
  ).run();
  return changed.meta.changes ? json({ok: true}) : fail('invite-unavailable', 404);
 }
 if (!['sync', 'leave', 'resume'].includes(p.op)) return fail('invalid', 400);
 if (!side) return fail('forbidden', 403);
 if (p.op === 'resume') return json({ok: true, expires: row.expires});
 const remote = side === 'a' ? 'b' : 'a',
  ownMs = side + '_ms',
  ownMail = side + '_mail',
  ownRev = side + '_rev';
 const opposite = remote + '_mail',
  paired = Boolean(row.guest_key);
 const n = x => Number.isSafeInteger(x) && x >= 0 && x < 1000000;
 if (!n(p.rev) || p.rev === 0) return fail('invalid', 400);
 if (p.op === 'leave') {
  // Retire only the caller. An older in-flight poll cannot renew this seat.
  await sql(
   'UPDATE cells_relay SET ' +
    ownMs +
    '=0,' +
    ownRev +
    '=? WHERE id=? AND account=? AND expires>? AND ' +
    ownRev +
    '<?',
   p.rev,
   p.id,
   owner,
   now,
   p.rev,
  ).run();
  return json({ok: true});
 }
 if (!paired) {
  // An explicitly solo-capable host can start the real flight before a
  // guest exists. Use the same fenced authority and lease as failover.
  // The database never creates a second pilot or simulates game state.
  if (host && p.authority === 1 && p.startSolo === true) {
   const leaseMs = 6000,
    until = now + 48 * 60 * 60 * 1000;
   await sql(
    `UPDATE cells_relay SET a_ms=?,a_rev=?,expires=MAX(expires,?),flight_armed=1,
    authority_epoch=CASE WHEN solo_owner IS NULL THEN authority_epoch+1 ELSE authority_epoch END,
    solo_owner=COALESCE(solo_owner,'a')
    WHERE id=? AND account=? AND expires>? AND guest_key IS NULL AND a_rev<?`,
    now,
    p.rev,
    until,
    p.id,
    owner,
    now,
    p.rev,
   ).run();
   const current = await read();
   if (!current) return fail('expired', 410);
   return json({
    paired: false,
    rev: current.a_rev,
    expires: current.expires,
    pending: admission(),
    remoteLive: false,
    authority: {
     epoch: current.authority_epoch,
     solo: current.solo_owner?.toUpperCase() ?? null,
     lease: Math.min(leaseMs, Math.max(0, current.a_ms + leaseMs - now)),
    },
    mail: {ack: 0, frames: []},
   });
  }
  if (now - row[ownMs] >= 15000 && p.rev > row[ownRev]) {
   const updated = await sql(
    'UPDATE cells_relay SET ' +
     ownMs +
     '=?,' +
     ownRev +
     '=?,expires=MAX(expires,?) WHERE id=? AND account=? AND expires>? AND ' +
     ownRev +
     '<?',
    now,
    p.rev,
    renewUntil,
    p.id,
    owner,
    now,
    p.rev,
   ).run();
   if (updated.meta.changes) row.expires = Math.max(row.expires, renewUntil);
  }
  return json({
   paired: false,
   rev: row[ownRev],
   expires: row.expires,
   pending: admission(),
   mail: {ack: 0, frames: []},
  });
 }
 const m = p.mail;
 const sig = m?.signal;
 if (m?.requestIce != null && (side !== 'b' || !uuid(m.requestIce))) return fail('invalid-signal', 400);
 if (sig != null && (!uuid(sig.gen) || (sig.recovery != null && (side !== 'a' || !uuid(sig.recovery)))))
  return fail('invalid-signal', 400);
 if (
  m?.telemetry != null &&
  (!Array.isArray(m.telemetry) ||
   m.telemetry.length > 3 ||
   !m.telemetry.every(
    x =>
     n(x?.n) &&
     x.n > 0 &&
     ['view', 'ping', 'pong'].includes(x.message?.type) &&
     x.message.session === p.id &&
     x.message.side === side.toUpperCase() &&
     uuid(x.message.instance),
   ) ||
   JSON.stringify(m.telemetry).length > 4200)
 )
  return fail('invalid-telemetry', 400);
 if (
  sig != null &&
  (sig.type !== (side === 'a' ? 'offer' : 'answer') ||
   typeof sig.sdp !== 'string' ||
   sig.sdp.length > 10000 ||
   !sig.sdp.startsWith('v=0') ||
   !/(^|\n)m=application /i.test(sig.sdp) ||
   /(^|\n)m=(?!application )/i.test(sig.sdp))
 )
  return fail('invalid-signal', 400);
 if (
  !n(m?.ack) ||
  !Array.isArray(m.frames) ||
  m.frames.length > 32 ||
  !m.frames.every(
   (x, i) =>
    n(x?.n) &&
    x.n > 0 &&
    (!i || x.n === m.frames[i - 1].n + 1) &&
    x.message?.session === p.id &&
    x.message?.side === side.toUpperCase() &&
    uuid(x.message?.instance) &&
    typeof x.message.type === 'string' &&
    x.message.type.length < 24,
  ) ||
  JSON.stringify(m).length > 24000
 )
  return fail('invalid-mail', 400);
 // A paired flight can be resumed the next day. Invitations without a
 // second seat still use the short deadline above, and leases stay at 6 s.
 const pairedUntil = now + 48 * 60 * 60 * 1000;
 if (p.rev > row[ownRev] && now - row[ownMs] >= 120) {
  // Only server-selected column names are interpolated.
  const updated = await sql(
   `UPDATE cells_relay SET ${ownRev}=?,${ownMs}=?,${ownMail}=?,expires=MAX(expires,?)
   WHERE id=? AND account=? AND expires>? AND ${ownRev}<? AND ${ownMs}<=?`,
   p.rev,
   now,
   JSON.stringify(m),
   pairedUntil,
   p.id,
   owner,
   now,
   p.rev,
   now - 120,
  ).run();
  if (updated.meta.changes) row.expires = Math.max(row.expires, pairedUntil);
 }
 const remoteLive = row[remote + '_ms'] > 0 && now - row[remote + '_ms'] < 12000;
 if (p.authority !== 1)
  return json({paired: true, rev: row[ownRev], expires: row.expires, remoteLive, mail: JSON.parse(row[opposite])});
 const leaseMs = 6000,
  cutoff = now - leaseMs;
 const freshRow = await read();
 if (!freshRow) return fail('expired', 410);
 if (!freshRow.flight_armed && p.canContinue === true && freshRow.a_ms > cutoff && freshRow.b_ms > cutoff) {
  await sql(
   'UPDATE cells_relay SET flight_armed=1 WHERE id=? AND account=? AND a_ms>? AND b_ms>?',
   p.id,
   owner,
   cutoff,
   cutoff,
  ).run();
 }
 // Losing the direct route is not a departure. Only a released/expired
 // seat permits a new generation, and the compare-and-set is atomic.
 if (
  freshRow.flight_armed &&
  p.canContinue === true &&
  freshRow[ownMs] > cutoff &&
  freshRow[remote + '_ms'] <= cutoff &&
  freshRow.solo_owner !== side
 ) {
  await sql(
   'UPDATE cells_relay SET solo_owner=?,authority_epoch=authority_epoch+1 WHERE id=? AND account=? AND authority_epoch=? AND ' +
    ownMs +
    '>? AND ' +
    remote +
    '_ms<=?',
   side,
   p.id,
   owner,
   freshRow.authority_epoch,
   cutoff,
   cutoff,
  ).run();
 }
 const current = await read();
 if (!current) return fail('expired', 410);
 const lease = Math.min(leaseMs, Math.max(0, current[ownMs] + leaseMs - now));
 return json({
  paired: true,
  rev: current[ownRev],
  expires: current.expires,
  remoteLive: current[remote + '_ms'] > cutoff,
  authority: {epoch: current.authority_epoch, solo: current.solo_owner?.toUpperCase() ?? null, lease},
  mail: JSON.parse(current[opposite]),
 });
}
