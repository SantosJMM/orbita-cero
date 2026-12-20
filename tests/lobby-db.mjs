import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const migration=readFileSync(new URL('../drizzle/0000_lobby.sql',import.meta.url),'utf8');
export function localDatabase(){
 const db=new DatabaseSync(':memory:');
 db.exec(migration);
 const adapter={
  prepare(query){return {bind(...args){const st=db.prepare(query);return {
   run:()=>{const r=st.run(...args);return {meta:{changes:r.changes}};},
   first:()=>st.get(...args)??null,
  };}};},
  batch(statements){
   db.exec('BEGIN');
   try{const out=statements.map(s=>s.run());db.exec('COMMIT');return out;}
   catch(e){db.exec('ROLLBACK');throw e;}
  },
 };
 return {db,adapter};
}
