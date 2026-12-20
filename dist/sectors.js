export const W=1640,H=1080;
export const DOCK={x:820,y:540,r:100};
export const ROCKS=[
 {x:535,y:365,r:50},{x:1120,y:350,r:57},{x:690,y:775,r:61},
 {x:1190,y:755,r:49},{x:415,y:745,r:36},{x:960,y:135,r:40}
];
const sectors={
 1:{id:1,name:'Operación extracción',dock:DOCK,rocks:ROCKS,drone:{x:820,y:295},
    spawn:{a:{x:400,y:595},b:{x:1240,y:595}},
    gate:{x:1460,y:540,r:65,to:2},arrival:{a:{x:1345,y:507},b:{x:1345,y:573}},
    tint:0x69e4ff},
 2:{id:2,name:'Cinturón violeta',dock:{x:1080,y:680,r:100},
    rocks:[{x:485,y:370,r:65},{x:583,y:622,r:58},{x:717,y:482,r:62},{x:891,y:255,r:64},
           {x:1270,y:346,r:56},{x:1300,y:830,r:61},{x:876,y:902,r:46}],
    drone:{x:1020,y:395},spawn:{a:{x:905,y:726},b:{x:1220,y:735}},
    gate:{x:180,y:540,r:65,to:1},arrival:{a:{x:295,y:507},b:{x:295,y:573}},
    tint:0xd49bff},
};
export const SECTOR_IDS=[1,2];
export const sectorOf=id=>sectors[id===2?2:1];
export const sectorTitle=id=>'Sector '+String(id).padStart(2,'0');
