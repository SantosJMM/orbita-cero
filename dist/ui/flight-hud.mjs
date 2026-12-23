import {ids,mountView} from './reactive-view.mjs?v=1';
import {projectFlightReadout} from './flight-readout.mjs?v=83r1';

export function mountFlightHud(root){
 const view=mountView(root,{
  text:ids('detectText','detectRadius','fireRadius','edition','debugRenderer','debugFps','debugFrame','debugGap','debugWork','debugSync','debugResolution',
   'status','role','labCredits','labHudCredits','crossingA','crossingB','flightLink','flightNetStatus','flightDemoTitle','flightDemoStatus','flightDemoPause',
   'matchStatsLabel','labDimensions','mapScale','self','sectorLabel','partnerSector','portalLabel','position','navigation','score','laserLabel',
   'droneDistance','distanceZone','droneAwareness','enemyReinforcements','droneState','myDroneKills','myAssists','myDeliveries','droneScore','deliveries','mission','hint','salvageBalance','salvageStatus','buyShield','shieldShopHint','buyWeapon','weaponShopHint','escortStatus','escortCount'),
  hidden:ids('labDimensions','partnerSector','portal','navigation','laserStatus','rangeLegend','distanceReadout','enemyReinforcements','flightEconomy','salvageRoute','escortContract','escortLock'),
  disabled:ids('portal','laserTouch','dock','lockdrone','respawn','fire','buyShield','buyWeapon','escortLock'),
  value:ids('hp'),
  data:{portal:['portal','ready'],distance:['distanceReadout','zone'],alert:['droneAwareness','alert']},
  aria:{portal:['portal','aria-label'],laser:['laserTouch','aria-pressed']},
  parentClass:{hint:['hint','hint-active']},
  parentHidden:ids('detectRadius'),
 });
 return {...view,refresh:input=>view.patch(projectFlightReadout(input))};
}
