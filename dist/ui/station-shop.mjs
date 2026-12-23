// The terminal is presentation only. The simulator validates and applies every
// purchase; a catalog preview can never become a gameplay command.
import {ids,mountView} from './reactive-view.mjs?v=1';
import {MODULES,REINFORCED_SHIELD,WEAPON_AMPLIFIER,shieldCapacity,weaponOf} from '../cells/ships/loadout.mjs?v=82';
import {CORE_CREDITS,creditsOf,moduleOffer} from '../cells/ships/economy.mjs?v=83r1';
import {docked} from '../sim.js?v=waypoint1-v40';
import {LAB_SECTOR} from '../lab-geometry.js?v=2-v40';

const products=Object.freeze([
 {module:REINFORCED_SHIELD,button:'buyShield',hint:'shieldShopHint',price:'shieldPrice',badge:'shieldBadge'},
 {module:WEAPON_AMPLIFIER,button:'buyWeapon',hint:'weaponShopHint',price:'weaponPrice',badge:'weaponBadge'},
]);
export function canAccessStation({playableCells,own,sector,demo}){
 return Boolean(playableCells&&sector===LAB_SECTOR&&own?.hp>0&&own.fit&&
  demo?.run&&demo.leaseOK&&(demo.ready||(demo.solo&&demo.solo.side===demo.side))&&docked(own,sector));
}
export function projectStationShop(context,pending=null){
 const {own}=context,allowed=canAccessStation(context),balance=creditsOf(own);
 const text={
  stationAccessHint:allowed?'Estás en la estación. Tienda disponible.':context.playableCells&&own?.hp&&own.fit&&docked(own,LAB_SECTOR)?'Esperando sincronización…':'Acércate a la estación para comprar.',
  shopBalance:balance+' cr.',
  shieldBonus:'+'+MODULES[REINFORCED_SHIELD].shieldBonus,
  weaponBonus:'+'+MODULES[WEAPON_AMPLIFIER].damagePercent+'%',
 };
 const disabled={openStationShop:!allowed};
 for(const {module,button,hint,price,badge} of products){
  const item=MODULES[module],offer=moduleOffer(own,module),equipped=offer==='equipped';
  text[price]=item.price+' cr.';
  text[badge]=equipped?'Equipado':'Disponible';
  const waiting=pending===module;
  disabled[button]=!allowed||offer!=='ready'||pending!==null;
  text[button]=equipped?item.name+' equipado':waiting?'Instalando…':item.action+' · '+item.price+' cr.';
  text[hint]=equipped?(module===REINFORCED_SHIELD?'Capacidad máxima: '+shieldCapacity(own.fit):weaponOf(own).damage+' de daño por disparo'):
   waiting?'Esperando confirmación del simulador.':offer==='defeated'?'Reaparece antes de comprar.':
   offer==='funds'?(module===REINFORCED_SHIELD&&balance===0?'Entrega un núcleo para ganar '+CORE_CREDITS+' créditos.':'Faltan '+(item.price-balance)+' cr.'):
   !allowed?'Disponible únicamente en la estación.':offer==='ready'?'Listo para instalar.':'Ranura no disponible.';
 }
 return {text,disabled};
}
export function mayPurchase(context,module){
 return products.some(item=>item.module===module)&&canAccessStation(context)&&moduleOffer(context.own,module)==='ready';
}

export function mountStationShop(root,{context,onOpen,onPurchase,onForcedClose,clock=Date.now}){
 const dialog=root.getElementById('stationShop'),open=root.getElementById('openStationShop');
 const view=mountView(root,{
  text:ids('stationAccessHint','shopBalance','shieldPrice','weaponPrice','shieldBadge','weaponBadge','shieldBonus','weaponBonus','buyShield','buyWeapon','shieldShopHint','weaponShopHint','shopReceipt'),
  disabled:ids('openStationShop','buyShield','buyWeapon'),
 });
 let pending=null;
 const setReceipt=message=>{view.model.text.shopReceipt=message;};
 function refresh(input=context()){
  const allowed=canAccessStation(input);
  if(dialog.open&&!allowed){
   dialog.close();onForcedClose?.();
  }
  if(pending){
   if(moduleOffer(input.own,pending.module)==='equipped'){
    setReceipt(MODULES[pending.module].name+' instalado.');pending=null;
   }else if(clock()>=pending.until){
    setReceipt('No se confirmó la compra. Comprueba tu saldo e inténtalo nuevamente.');pending=null;
   }
  }
  view.patch(projectStationShop(input,pending?.module??null));
 }
 open.onclick=()=>{
  const input=context();
  if(!canAccessStation(input)||dialog.open)return;
  onOpen?.();
  if(!pending)setReceipt('');
  refresh(input);dialog.showModal();
 };
 root.getElementById('closeStationShop').onclick=()=>dialog.close();
 const filters=[...dialog.querySelectorAll('[data-shop-filter]')],cards=[...dialog.querySelectorAll('[data-shop-category]')];
 for(const button of filters)button.onclick=()=>{
  const key=button.dataset.shopFilter;
  for(const filter of filters)filter.setAttribute('aria-pressed',String(button===filter));
  for(const card of cards)card.hidden=key!=='all'&&card.dataset.shopCategory!==key;
 };
 for(const product of products){
  root.getElementById(product.button).onclick=()=>{
   if(!dialog.open||pending||!mayPurchase(context(),product.module))return;
   if(onPurchase(product.module)){
    pending={module:product.module,until:clock()+5000};
    setReceipt('Solicitando instalación…');
   }else setReceipt('No se pudo enviar la compra. Inténtalo de nuevo.');
   refresh();
  };
 }
 return {refresh};
}
