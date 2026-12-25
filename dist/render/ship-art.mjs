import {SHIP_PROFILES,DEFAULT_SHIP} from '../cells/ships/loadout.mjs?v=107';
import {enemyProfiles} from '../cells/pve/domain/profiles.mjs?v=107';

// Each hull has one texture per seat color; the laboratory has two more.
const liveries=Object.freeze({
 vigia:{a:'vigia-i',b:'vigia-ambar',labA:'vigia-menta',labB:'vigia-violeta'},
 saeta:{a:'saeta',b:'saeta-ambar'},
 bastion:{a:'bastion',b:'bastion-ambar'},
});
const assetKey=id=>'orbita-hull-'+id;
export function artFor(kind,slot,profile){
 if(kind==='pilot'){
  const id=Object.hasOwn(SHIP_PROFILES,profile??'')?profile:DEFAULT_SHIP;
  return assetKey(liveries[id][slot]??SHIP_PROFILES[id].art);
 }
 return assetKey((enemyProfiles[kind]??enemyProfiles.guard).art);
}
export function preloadShipArt(loader){
 const art=new Set([...Object.values(liveries).flatMap(Object.values),
  ...Object.values(enemyProfiles).map(s=>s.art)]);
 for(const id of art)loader.image(assetKey(id),new URL('../art/ships/'+id+'.png?v=2',import.meta.url).href);
}
