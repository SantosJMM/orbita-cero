import {accountOf, fail, fingerprint, json, readBounded, secret, uuid} from './http.mjs';
const CREATOR_COOKIE = '__Host-oc-creator';
const CREATOR_DURATION = 8 * 60 * 60;
const creatorActions = new Set([
 'session',
 'login',
 'logout',
 'logout-all',
 'overview',
 'moderate',
 'cleanup-plan',
 'cleanup-commit',
]);
const cookie = (value, age) =>
 CREATOR_COOKIE + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + age;
const randomSession = () =>
 Array.from(crypto.getRandomValues(new Uint8Array(32)), v => v.toString(16).padStart(2, '0')).join('');
const fixedMatch = (a, b) => {
 if (!secret(a) || !secret(b)) return false;
 let delta = 0;
 for (let i = 0; i < 64; i++) delta |= a.charCodeAt(i) ^ b.charCodeAt(i);
 return delta === 0;
};
function creatorToken(headers) {
 const match = (headers.get('cookie') ?? '')
  .split(';')
  .map(x => x.trim())
  .filter(x => x.startsWith(CREATOR_COOKIE + '='));
 if (match.length !== 1) return null;
 const value = match[0].slice(CREATOR_COOKIE.length + 1);
 return secret(value) ? value : null;
}
function creatorResponse(data, session, age) {
 const res = json(data);
 res.headers.append('set-cookie', cookie(session, age));
 return res;
}
const creatorSessionRow = (db, digest, account, credential, now) =>
 digest &&
 db
  .prepare('SELECT digest FROM creator_sessions WHERE digest=? AND account=? AND credential=? AND expires>?')
  .bind(digest, account, credential, now)
  .first();
export async function creatorLabAccess(req, env, now = Date.now()) {
 const account = accountOf(req);
 if (!account) return 401;
 const db = env?.DB,
  credential = env?.OC_CREATOR_ACCESS_HASH;
 if (!db) return 503;
 if (!secret(credential)) return 403;
 const token = creatorToken(req.headers);
 if (!token) return 403;
 try {
  return (await creatorSessionRow(db, await fingerprint(token), account, credential, now)) ? 200 : 403;
 } catch {
  return 503;
 }
}
export async function handleCreator(req, env, now = Date.now()) {
 if (req.method !== 'POST') return fail('method', 405);
 const origin = new URL(req.url).origin;
 if (req.headers.get('origin') !== origin) return fail('origin', 403);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 const account = accountOf(req);
 if (!account) return fail('auth', 401);
 const db = env?.DB,
  credential = env?.OC_CREATOR_ACCESS_HASH;
 if (!db) return fail('unavailable', 503);
 const packet = await readBounded(req, 2048);
 if (!creatorActions.has(packet?.op)) return fail('invalid', 400);
 const sql = (query, ...args) => db.prepare(query).bind(...args);
 const record = (what, room = null) =>
  sql(
   'INSERT INTO creator_audit(id,account,action,room_id,at) VALUES(?,?,?,?,?)',
   crypto.randomUUID(),
   account,
   what,
   room,
   now,
  );
 if (!secret(credential))
  return packet.op === 'session' ? json({authorized: false, configured: false}) : fail('not-configured', 503);
 const token = creatorToken(req.headers),
  digest = token ? await fingerprint(token) : null;
 const current = () => creatorSessionRow(db, digest, account, credential, now);
 if (packet.op === 'session') return json({authorized: !!(await current()), configured: true});
 if (packet.op === 'login') {
  if (!secret(packet.key) || !fixedMatch(await fingerprint(packet.key), credential)) return fail('denied', 403);
  const newToken = randomSession(),
   until = now + CREATOR_DURATION * 1000;
  const old = sql(
   'DELETE FROM creator_sessions WHERE account=? AND (expires<=? OR credential!=? OR digest=?)',
   account,
   now,
   credential,
   digest ?? '',
  );
  const session = sql(
   'INSERT INTO creator_sessions(digest,account,credential,expires) VALUES(?,?,?,?)',
   await fingerprint(newToken),
   account,
   credential,
   until,
  );
  await db.batch([old, session, record('login')]);
  return creatorResponse({authorized: true}, newToken, CREATOR_DURATION);
 }
 if (!(await current())) return fail('denied', 403);
 if (packet.op === 'logout' || packet.op === 'logout-all') {
  const all = packet.op === 'logout-all';
  await db.batch([
   all
    ? sql('DELETE FROM creator_sessions WHERE account=?', account)
    : sql('DELETE FROM creator_sessions WHERE digest=? AND account=?', digest, account),
   record(packet.op),
  ]);
  return creatorResponse({authorized: false}, '', 0);
 }
 if (packet.op === 'overview') {
  const rooms = (
   await sql(
    `SELECT l.id,CASE WHEN l.until_ms>? THEN 1 ELSE 0 END AS active,MAX(l.until_ms-?,0) AS remaining_ms,
    CASE WHEN l.approved_guest IS NULL THEN 0 ELSE 1 END AS paired,COALESCE(c.paused,0) AS paused,
    CASE WHEN r.expires>? THEN r.status ELSE NULL END AS request_status
    FROM lobby_rooms l LEFT JOIN creator_room_controls c ON c.room_id=l.id AND c.account=l.account
    LEFT JOIN lobby_requests r ON r.room_id=l.id
    WHERE l.account=? AND l.deleted_ms IS NULL ORDER BY active DESC,l.until_ms DESC LIMIT 40`,
    now,
    now,
    now,
    account,
   ).all()
  ).results;
  const audit = (
   await sql(
    'SELECT action,room_id,at,affected FROM creator_audit WHERE account=? ORDER BY at DESC,rowid DESC LIMIT 24',
    account,
   ).all()
  ).results;
  return json({rooms, audit, checkedAt: now});
 }
 if (packet.op === 'cleanup-plan' || packet.op === 'cleanup-commit')
  return creatorCleanup({packet, db, sql, digest, account, credential, now});
 if (!uuid(packet.room) || !['pause', 'resume'].includes(packet.action)) return fail('invalid', 400);
 const activeSession =
  'EXISTS (SELECT 1 FROM creator_sessions WHERE digest=? AND account=? AND credential=? AND expires>?)';
 const saved = await sql(
  'SELECT id FROM lobby_rooms WHERE id=? AND account=? AND deleted_ms IS NULL',
  packet.room,
  account,
 ).first();
 if (!saved) return fail('unknown-room', 404);
 const auditId = crypto.randomUUID(),
  pause = packet.action === 'pause' ? 1 : 0,
  gate = [digest, account, credential, now];
 const write = sql(
  `INSERT INTO creator_room_controls(room_id,account,paused,changed)
  SELECT id,account,?,? FROM lobby_rooms WHERE id=? AND account=? AND deleted_ms IS NULL AND ${activeSession}
  ON CONFLICT(room_id) DO UPDATE SET paused=excluded.paused,changed=excluded.changed
   WHERE creator_room_controls.account=excluded.account`,
  pause,
  now,
  packet.room,
  account,
  ...gate,
 );
 const log = sql(
  `INSERT INTO creator_audit(id,account,action,room_id,at)
  SELECT ?,account,?,id,? FROM lobby_rooms WHERE id=? AND account=? AND deleted_ms IS NULL AND ${activeSession}`,
  auditId,
  packet.action,
  now,
  packet.room,
  account,
  ...gate,
 );
 const [change] = await db.batch([write, log]);
 return change.meta.changes ? json({ok: true, paused: !!pause}) : fail('denied', 403);
}

async function creatorCleanup({packet, db, sql, digest, account, credential, now}) {
 const live = 'EXISTS (SELECT 1 FROM creator_sessions WHERE digest=? AND account=? AND credential=? AND expires>?)';
 const guard = [digest, account, credential, now];
 if (packet.op === 'cleanup-plan') {
  const all = packet.scope === 'all';
  if (!all && (packet.scope !== 'one' || !uuid(packet.room))) return fail('invalid', 400);
  const id = crypto.randomUUID(),
   expires = now + 5 * 60 * 1000;
  const tidy = sql(
   'DELETE FROM creator_cleanup_plans WHERE expires<=? OR (account=? AND actor=? AND confirmation IS NULL)',
   now,
   account,
   digest,
  );
  const plan = sql(
   'INSERT INTO creator_cleanup_plans(id,account,actor,scope,expires) SELECT ?,?,?,?,? WHERE ' + live,
   id,
   account,
   digest,
   packet.scope,
   expires,
   ...guard,
  );
  const selection = sql(
   'INSERT INTO creator_cleanup_targets(plan_id,room_id,was_active) ' +
    'SELECT ?,r.id,CASE WHEN r.until_ms>? THEN 1 ELSE 0 END FROM lobby_rooms r WHERE r.account=? AND r.deleted_ms IS NULL ' +
    'AND EXISTS (SELECT 1 FROM creator_cleanup_plans WHERE id=? AND actor=?)' +
    (all ? '' : ' AND r.id=?'),
   id,
   now,
   account,
   id,
   digest,
   ...(all ? [] : [packet.room]),
  );
  const records = sql(
   'SELECT COUNT(*) AS count,COALESCE(SUM(was_active),0) AS active FROM creator_cleanup_targets WHERE plan_id=?',
   id,
  );
  const activeRooms = sql(
   'SELECT room_id FROM creator_cleanup_targets WHERE plan_id=? AND was_active=1 ORDER BY room_id LIMIT 10',
   id,
  );
  const [, created, , summary, activeList] = await db.batch([tidy, plan, selection, records, activeRooms]);
  if (!created.meta.changes) return fail('denied', 403);
  const {count, active} = summary.results[0];
  if (!all && !count) return fail('unknown-room', 404);
  return json({
   plan: id,
   count,
   active,
   activeRooms: activeList.results.map(x => x.room_id),
   expires,
   room: all ? null : packet.room,
  });
 }
 if (!uuid(packet.plan)) return fail('invalid', 400);
 const plan = await sql(
  'SELECT scope FROM creator_cleanup_plans WHERE id=? AND account=? AND actor=? AND expires>? AND confirmation IS NULL',
  packet.plan,
  account,
  digest,
  now,
 ).first();
 if (!plan) return fail('cleanup-stale', 409);
 if (packet.phrase !== (plan.scope === 'all' ? 'LIMPIAR' : 'ELIMINAR')) return fail('cleanup-confirm', 400);
 const marker = crypto.randomUUID();
 const validated = sql(
  'UPDATE creator_cleanup_plans AS p SET confirmation=? WHERE p.id=? AND p.account=? AND p.actor=? AND p.expires>? AND p.confirmation IS NULL ' +
   'AND ' +
   live +
   ' AND EXISTS (SELECT 1 FROM creator_cleanup_targets WHERE plan_id=p.id) ' +
   'AND NOT EXISTS (SELECT 1 FROM creator_cleanup_targets t LEFT JOIN lobby_rooms r ON r.id=t.room_id AND r.account=p.account ' +
   ' WHERE t.plan_id=p.id AND (r.id IS NULL OR r.deleted_ms IS NOT NULL OR (r.until_ms>? AND t.was_active=0))) ' +
   "AND (p.scope='one' OR NOT EXISTS (SELECT 1 FROM lobby_rooms r WHERE r.account=p.account AND r.deleted_ms IS NULL " +
   ' AND NOT EXISTS (SELECT 1 FROM creator_cleanup_targets t WHERE t.plan_id=p.id AND t.room_id=r.id)))',
  marker,
  packet.plan,
  account,
  digest,
  now,
  ...guard,
  now,
 );
 // Delete gameplay access in the same transaction as the consent check.
 // Keep only an inert marker for the old link so no stale device revives it.
 const targets =
  'SELECT t.room_id FROM creator_cleanup_targets t JOIN creator_cleanup_plans p ON p.id=t.plan_id WHERE p.id=? AND p.confirmation=?';
 const chosen = [packet.plan, marker];
 const close = sql(
  'UPDATE lobby_rooms SET deleted_ms=?,until_ms=0,owner_key=?,lease=?,approved_guest=NULL WHERE account=? AND id IN (' +
   targets +
   ')',
  now,
  '',
  '',
  account,
  ...chosen,
 );
 const requests = sql('DELETE FROM lobby_requests WHERE room_id IN (' + targets + ')', ...chosen);
 const controls = sql(
  'DELETE FROM creator_room_controls WHERE account=? AND room_id IN (' + targets + ')',
  account,
  ...chosen,
 );
 const aud = sql(
  'INSERT INTO creator_audit(id,account,action,room_id,at,affected) SELECT ?,account,?,' +
   "(CASE WHEN scope='one' THEN (SELECT room_id FROM creator_cleanup_targets WHERE plan_id=creator_cleanup_plans.id) ELSE NULL END),?," +
   '(SELECT COUNT(*) FROM creator_cleanup_targets WHERE plan_id=creator_cleanup_plans.id) FROM creator_cleanup_plans WHERE id=? AND confirmation=?',
  crypto.randomUUID(),
  plan.scope === 'one' ? 'delete-room' : 'delete-all',
  now,
  ...chosen,
 );
 const read = sql(targets, ...chosen);
 const presence = sql('DELETE FROM hangar_presence WHERE room_id IN (' + targets + ')', ...chosen);
 const admissions = sql('DELETE FROM hangar_admissions WHERE room_id IN (' + targets + ')', ...chosen);
 const wire = sql('DELETE FROM hangar_wire WHERE room_id IN (' + targets + ')', ...chosen);
 const [checked, changes, , , , list] = await db.batch([
  validated,
  close,
  requests,
  controls,
  aud,
  read,
  presence,
  admissions,
  wire,
 ]);
 return checked.meta.changes
  ? json({ok: true, count: changes.meta.changes, rooms: list.results.map(x => x.room_id)})
  : fail('cleanup-stale', 409);
}
