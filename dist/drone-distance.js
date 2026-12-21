import {distance,DRONE_DETECT_RANGE,DRONE_FIRE_RANGE} from './sim.js?v=waypoint1-v40';

// Classification uses the unrounded simulation distance, not the drawn positions.
export function droneDistance(pilot,drone){
 if(!pilot?.hp||!drone?.hp)return null;
 const units=distance(pilot,drone);
 const zone=units<=(drone.range??DRONE_FIRE_RANGE)?'fire':units<(drone.detect??DRONE_DETECT_RANGE)?'detect':'outside';
 return {units,zone,text:units.toFixed(2)+' u'};
}
