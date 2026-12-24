import {ids,mountView} from './reactive-view.mjs?v=1';
import {projectFlightReadout} from './flight-readout.mjs?v=100';

export function mountFlightHud(root){
 const view=mountView(root,{
  text:ids('detectText','detectRadius','fireRadius','edition','debugRenderer','debugFps','debugFrame','debugGap','debugWork','debugSync','debugResolution',
   'status','role','labCredits','labHudCredits','crossingA','crossingB','flightLink','flightNetStatus','flightDemoTitle','flightDemoStatus','flightDemoPause',
   'matchStatsLabel','pvpStats','labDimensions','mapScale','self','hullText','sectorLabel','partnerSector','portalLabel','boostLabel','position','navigation','score','laserLabel',
   'droneDistance','distanceZone','droneAwareness','enemyReinforcements','droneState','myDroneKills','myAssists','myDeliveries','droneScore','deliveries','mission','hint','salvageBalance','contractPay','dangerLine','contractLine','salvageStatus','escortStatus','escortCount'),
  hidden:ids('pvpStats','labDimensions','partnerSector','portal','boost','navigation','laserStatus','rangeLegend','distanceReadout','enemyReinforcements','flightEconomy','flightSalvage','salvageRoute','escortContract','pilotContract','dangerLine','escortLock'),
  disabled:ids('portal','boost','laserTouch','dock','lockdrone','respawn','fire','escortLock'),
  value:ids('hp'),
  data:{portal:['portal','ready'],distance:['distanceReadout','zone'],alert:['droneAwareness','alert']},
  aria:{portal:['portal','aria-label'],laser:['laserTouch','aria-pressed']},
  parentClass:{hint:['hint','hint-active']},
  parentHidden:ids('detectRadius'),
 });
 return {...view,refresh:input=>view.patch(projectFlightReadout(input))};
}
