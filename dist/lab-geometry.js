// Flight laboratory uses the same geometry as the cell/vision model.
export const LAB_SECTOR=3;
export const MAP_SIZE=Object.freeze({w:3200,h:2000});
export const MAP_REVISION=2;
export const LAB_MAP=Object.freeze({...MAP_SIZE,columns:2,rows:2});
export const LAB_CELL=Object.freeze({w:LAB_MAP.w/LAB_MAP.columns,h:LAB_MAP.h/LAB_MAP.rows});
export const LAB_VIEW=Object.freeze({h:1000,wide:1600,tablet:1000*4/3});
// Translate the existing encounter without scaling weapons, ships or terrain.
export const LAB_OFFSET=Object.freeze({x:LAB_CELL.w-820,y:360});
export const labPoint=({x,y,...rest})=>({x:x+LAB_OFFSET.x,y:y+LAB_OFFSET.y,...rest});

export function labViewport(width,height,aspect){
 const referenceWidth=aspect==='tablet'?LAB_VIEW.tablet:LAB_VIEW.wide;
 const zoom=Math.max(width/referenceWidth,height/LAB_VIEW.h)||1;
 return {w:width/zoom,h:height/zoom,zoom,referenceWidth};
}
