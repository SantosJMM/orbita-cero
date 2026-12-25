// The terminal is presentation only. The simulator validates and applies every
// purchase; a catalog preview can never become a gameplay command.
import {ids,mountView} from './reactive-view.mjs?v=1';
import {MODULES,MAX_LEVEL,moduleAt,moduleLevel,shieldCapacity,weaponOf} from '../cells/ships/loadout.mjs?v=100';
import {CORE_CREDITS,creditsOf,moduleOffer} from '../cells/ships/economy.mjs?v=101';
import {docked} from '../sim.js?v=101';
import {LAB_SECTOR} from '../lab-geometry.js?v=2-v40';

const products=Object.freeze([
 {field:'shieldModule',action:'Reforzar escudo',bonus:'shieldBonus',button:'buyShield',hint:'shieldShopHint',price:'shieldPrice',badge:'shieldBadge'},
 {field:'weaponModule',action:'Potenciar arma',bonus:'weaponBonus',button:'buyWeapon',hint:'weaponShopHint',price:'weaponPrice',badge:'weaponBadge'},
]);
export function canAccessStation({playableCells,own,sector,demo}){
 return Boolean(playableCells&&sector===LAB_SECTOR&&own?.hp>0&&own.fit&&
  demo?.run&&demo.leaseOK&&(demo.ready||(demo.solo&&demo.solo.side===demo.side))&&docked(own,sector));
}
export function projectStationShop(context,pending=null){
 const {own}=context,allowed=canAccessStation(context),balance=creditsOf(own);
 const text={
  stationAccessHint:allowed?'Estás en la estación. Ya puedes comprar.':context.playableCells&&own?.hp&&own.fit&&docked(own,LAB_SECTOR)?'Conectando…':'Acércate a la estación para comprar.',
  shopBalance:balance+' cr.',
 };
 const disabled={openStationShop:!allowed};
 for(const {field,action,bonus,button,hint,price,badge} of products){
  // The card always offers the next level, or shows the last one as complete.
  const level=moduleLevel(own?.fit,field),complete=level===MAX_LEVEL;
  const module=moduleAt(field,complete?level:level+1),item=MODULES[module],offer=moduleOffer(own,module);
  const isShield=field==='shieldModule';
  text[bonus]=isShield?'+'+item.shieldBonus:'+'+item.damagePercent+'%';
  text[price]=complete?'Completo':item.price+' cr.';
  text[badge]=complete?'Nivel máximo':level?'Nivel '+level+' de '+MAX_LEVEL:'Disponible';
  const waiting=pending===module;
  const installed=isShield?'Capacidad actual: '+shieldCapacity(own?.fit):level?weaponOf(own).damage+' de daño por disparo':'';
  disabled[button]=!allowed||offer!=='ready'||pending!==null;
  text[button]=complete?item.name+' equipado':waiting?'Instalando…':(level?'Subir a nivel '+(level+1):action)+' · '+item.price+' cr.';
  text[hint]=complete?installed:
   waiting?'Instalando el módulo…':offer==='defeated'?'Reaparece antes de comprar.':
   offer==='funds'?(isShield&&balance===0?'Entrega un núcleo para ganar '+CORE_CREDITS+' créditos.':'Faltan '+(item.price-balance)+' cr.'):
   !allowed?'Solo puedes comprar en la estación.':offer==='ready'?(level?'Listo para instalar. '+installed+'.':'Listo para instalar.'):'No puedes instalar este módulo ahora.';
 }
 return {text,disabled};
}
export function mayPurchase(context,module){
 return canAccessStation(context)&&moduleOffer(context.own,module)==='ready';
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
    setReceipt('No se completó la compra. Revisa tu saldo e inténtalo de nuevo.');pending=null;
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
   const input=context(),module=moduleAt(product.field,moduleLevel(input.own?.fit,product.field)+1);
   if(!dialog.open||pending||!mayPurchase(input,module))return;
   if(onPurchase(module)){
    pending={module,until:clock()+5000};
    setReceipt('Instalando…');
   }else setReceipt('No se pudo enviar la compra. Inténtalo de nuevo.');
   refresh();
  };
 }
 return {refresh};
}
