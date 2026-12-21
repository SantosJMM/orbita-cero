import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
const directory=new URL('../drizzle/',import.meta.url);
const migrations=readdirSync(directory).filter(x=>x.endsWith('.sql')).sort().map(x=>readFileSync(new URL(x,directory),'utf8'));
export function localDatabase(){
 const db=new DatabaseSync(':memory:');
 for(const migration of migrations)db.exec(migration);
 const adapter={
  prepare(query){return {bind(...args){const st=db.prepare(query);return {
   run:()=>{if (/^SELECT\b/i.test(query.trim())) return {results:st.all(...args),meta:{changes:0}};const r=st.run(...args);return {meta:{changes:r.changes}};},
   first:()=>st.get(...args)??null,
   all:()=>({results:st.all(...args)}),
  };}};},
  batch(statements){
   db.exec('BEGIN');
   try{const out=statements.map(s=>s.run());db.exec('COMMIT');return out;}
   catch(e){db.exec('ROLLBACK');throw e;}
  },
 };
 return {db,adapter};
}
