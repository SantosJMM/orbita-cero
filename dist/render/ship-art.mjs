import {SHIP_PROFILES,DEFAULT_SHIP} from '../cells/ships/loadout.mjs?v=3-v74';
import {enemyProfiles} from '../cells/pve/domain/profiles.mjs?v=3-v72';

const liveries=Object.freeze({a:'vigia-i',b:'vigia-ambar',labA:'vigia-menta',labB:'vigia-violeta'});
const assetKey=id=>'orbita-hull-'+id;
export function artFor(kind,slot,profile){
 if(kind==='pilot'){
  const hull=(SHIP_PROFILES[profile]??SHIP_PROFILES[DEFAULT_SHIP]).art;
  return assetKey(hull===SHIP_PROFILES[DEFAULT_SHIP].art?(liveries[slot]??hull):hull);
 }
 return assetKey((enemyProfiles[kind]??enemyProfiles.guard).art);
}
export function preloadShipArt(loader){
 const art=new Set([...Object.values(liveries),...Object.values(SHIP_PROFILES).map(s=>s.art),
  ...Object.values(enemyProfiles).map(s=>s.art)]);
 for(const id of art)loader.image(assetKey(id),new URL('../art/ships/'+id+'.png?v=1',import.meta.url).href);
}
