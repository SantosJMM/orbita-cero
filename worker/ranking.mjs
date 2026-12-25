import {spentOf} from '../dist/cells/ships/career.mjs';
import {DEFAULT_SHIP} from '../dist/cells/ships/loadout.mjs';
import {fail, fingerprint, json, readBounded, secret, uuid} from './http.mjs';

const TOP = 20;

// Public PvP ranking. A pilot who sends their own credential also receives
// their place and career; nobody else's identifier leaves the Worker.
export async function handleRanking(req, db) {
 if (req.method !== 'POST') return fail('method', 405);
 if (req.headers.get('origin') !== new URL(req.url).origin) return fail('origin', 403);
 if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('format', 415);
 if (!db) return fail('unavailable', 503);
 const p = await readBounded(req, 1000);
 if (!p || (p.id !== undefined && (!uuid(p.id) || !secret(p.key)))) return fail('invalid', 400);
 const sql = (query, ...args) => db.prepare(query).bind(...args);

 const rows = (
  await sql(
   `SELECT id,name,points,kills,deaths FROM cell_careers WHERE kills>0
    ORDER BY points DESC,kills DESC,deaths,id LIMIT ?`,
   TOP,
  ).all()
 ).results;
 const own = p.id
  ? await sql('SELECT * FROM cell_careers WHERE id=? AND key_hash=?', p.id, await fingerprint(p.key)).first()
  : null;
 const top = rows.map(({id, name, points, kills, deaths}, i) => ({
  place: i + 1,
  name,
  points,
  kills,
  deaths,
  self: id === own?.id,
 }));
 if (!own?.state) return json({top, me: null});

 const {earned, delivered, shield, weapon, ...rest} = JSON.parse(own.state);
 let place = top.find(x => x.self)?.place ?? null;
 if (!place && own.kills)
  place =
   1 +
   (
    await sql(
     `SELECT COUNT(*) AS n FROM cell_careers WHERE kills>0 AND (points>?1 OR (points=?1 AND (kills>?2
       OR (kills=?2 AND (deaths<?3 OR (deaths=?3 AND id<?4))))))`,
     own.points,
     own.kills,
     own.deaths,
     own.id,
    ).first()
   ).n;
 const credits = Math.max(0, earned - spentOf({shield, weapon, ...rest}));
 const {points, kills, deaths, name} = own;
 return json({top, me: {place, name, points, kills, deaths, credits, delivered, shield, weapon, ship: rest.ship ?? DEFAULT_SHIP, ships: rest.ships ?? []}});
}
