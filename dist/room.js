import {DRONE} from './sim.js?v=106';

const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const isId=id=>typeof id==='string'&&ID.test(id);

export function validInput(input){
 if(!input||typeof input!=='object')return false;
 if(input.sector!==undefined&&(![1,2].includes(input.sector)||!Number.isSafeInteger(input.visit)||input.visit<0))return false;
 switch(input.kind){
 case 'move':case 'steer':case 'waypoint':return Number.isFinite(input.x)&&Number.isFinite(input.y);
 case 'target':case 'clear-target':case 'fire':return (input.target===DRONE||isId(input.target))&&Number.isSafeInteger(input.life)&&input.life>=0;
 case 'stop':case 'dock':case 'respawn':case 'gate':case 'jump':return true;
 default:return false;
 }
}
