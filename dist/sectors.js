import {MAP_SIZE,LAB_SECTOR,labPoint} from "./lab-geometry.js?v=2-v40";

export const {w:W,h:H}=MAP_SIZE;
export const DOCK={x:820,y:540,r:100};
export const ROCKS=[
 {x:535,y:365,r:50},{x:1120,y:350,r:57},{x:690,y:775,r:61},
 {x:1190,y:755,r:49},{x:415,y:745,r:36},{x:960,y:135,r:40}
];
const labSector={
 id:LAB_SECTOR,name:'Campo de pruebas por celdas',w:W,h:H,
 dock:labPoint(DOCK),rocks:[...ROCKS.map(labPoint),
   {x:360,y:240,r:57},{x:2640,y:430,r:68},{x:720,y:1590,r:66},{x:2480,y:1535,r:72}],
 drone:labPoint({x:820,y:295}),
 spawn:{a:labPoint({x:400,y:595}),b:labPoint({x:1240,y:595})},
 gate:null,tint:0x69e4ff,
};
// The first layout keeps its world coordinates: old saves, gates and
// navigation links resume unchanged. New rocks sit outside that old footprint.
const outer1=[
 {x:1840,y:300,r:65},{x:2170,y:720,r:78},{x:2780,y:400,r:57},
 {x:650,y:1360,r:74},{x:1450,y:1600,r:64},{x:2280,y:1470,r:91},{x:2820,y:1650,r:69}
];
const outer2=[
 {x:1790,y:455,r:68},{x:2370,y:310,r:82},{x:2790,y:830,r:66},
 {x:390,y:1530,r:74},{x:1020,y:1300,r:65},{x:1870,y:1550,r:88},{x:2520,y:1690,r:78}
];
const sectors={
 1:{id:1,w:W,h:H,name:'Operación extracción',dock:DOCK,rocks:[...ROCKS,...outer1],drone:{x:820,y:295},
    spawn:{a:{x:400,y:595},b:{x:1240,y:595}},
    gate:{x:1460,y:540,r:65,to:2},arrival:{a:{x:1345,y:507},b:{x:1345,y:573}},
    tint:0x69e4ff},
 2:{id:2,w:W,h:H,name:'Cinturón violeta',dock:{x:1080,y:680,r:100},
    rocks:[{x:485,y:370,r:65},{x:583,y:622,r:58},{x:717,y:482,r:62},{x:891,y:255,r:64},
           {x:1270,y:346,r:56},{x:1300,y:830,r:61},{x:876,y:902,r:46},...outer2],
    drone:{x:1020,y:395},spawn:{a:{x:905,y:726},b:{x:1220,y:735}},
    gate:{x:180,y:540,r:65,to:1},arrival:{a:{x:295,y:507},b:{x:295,y:573}},
    tint:0xd49bff},
};
export const SECTOR_IDS=[1,2];
export const sectorOf=id=>id===LAB_SECTOR?labSector:sectors[id===2?2:1];
export const sectorTitle=id=>id===LAB_SECTOR?'Laboratorio':'Sector '+String(id).padStart(2,'0');
