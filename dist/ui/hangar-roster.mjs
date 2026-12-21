import van from '../vendor/van-1.6.2.min.js';
import {list,reactive,replace} from '../vendor/van-x-0.6.4.mjs';

const {a,div,li,small,span,strong,ul}=van.tags;
export const nodeCountLabel=n=>n===1?'1 nodo conectado':n+' nodos conectados';

export function mountHangarRoster(container,linkFor){
 const rooms=reactive({});
 list(container,rooms,(row,_remove,id)=>div({class:'roster-room'},
  div({class:'roster-head'},
   a({href:linkFor(id)},'Servidor '+id.slice(0,8).toUpperCase()),
   span({class:'roster-count'},()=>row.val.unknown?'Presencia sin confirmar':nodeCountLabel(row.val.nodes.length)),
  ),
  ()=>ul({class:'node-list'},
   !row.val.unknown&&!row.val.nodes.length?li({class:'roster-note'},'Ningún nodo anunció presencia.'):null,
   row.val.nodes.map(node=>li(
    strong(node.name,node.self?small(' · Tú'):null),
    span({class:'node-mode','data-area':node.area},node.area==='flight'?'En vuelo':'En hangar'),
    node.coordinator?small({class:'node-host'},'Anfitrión temporal'):null,
   )),
  ),
 ));
 return (snapshot,selfName)=>replace(rooms,Object.fromEntries(snapshot.map(([id,room])=>[id,{
  unknown:Boolean(room.unknown),nodes:room.nodes.map(node=>({...node,name:node.self?selfName:node.name})),
 }])));
}
