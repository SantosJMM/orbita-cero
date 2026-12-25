import {fail, fingerprint, json, readBounded, secret, uuid} from './http.mjs';

const CODE_LIFE = 600000;

// Moves a career credential to another browser. The Worker keeps the key
// sealed with a code that only the two browsers know, for ten minutes at most.
export async function handleCareer(req, db, now = Date.now()) {
 if (req.method !== 'POST') return fail('method', 405);
 if (req.headers.get('origin') !== new URL(req.url).origin) return fail('origin', 403);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 if (!db) return fail('unavailable', 503);
 const p = await readBounded(req, 1000);
 if (!secret(p?.lookup)) return fail('invalid', 400);
 const sql = (query, ...args) => db.prepare(query).bind(...args);

 if (p.op === 'share') {
  if (!uuid(p.id) || !secret(p.key) || !secret(p.sealed)) return fail('invalid', 400);
  const own = await sql('SELECT state FROM cell_careers WHERE id=? AND key_hash=?', p.id, await fingerprint(p.key)).first();
  if (!own?.state) return fail('no-career', 404);
  await db.batch([
   sql('DELETE FROM cell_career_codes WHERE expires<=? OR career=?', now, p.id),
   sql(
    'INSERT INTO cell_career_codes(career,lookup,sealed,expires) VALUES(?,?,?,?)',
    p.id,
    p.lookup,
    p.sealed,
    now + CODE_LIFE,
   ),
  ]);
  return json({expires: now + CODE_LIFE});
 }
 if (p.op === 'redeem') {
  // One statement reads and removes the code, so only one browser can use it.
  const row = await sql(
   'DELETE FROM cell_career_codes WHERE lookup=? AND expires>? RETURNING career,sealed',
   p.lookup,
   now,
  ).first();
  const owner = row && (await sql('SELECT name FROM cell_careers WHERE id=?', row.career).first());
  return owner ? json({id: row.career, sealed: row.sealed, name: owner.name}) : fail('code', 404);
 }
 return fail('invalid', 400);
}
