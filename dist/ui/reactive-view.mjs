// Binds view-only primitives to existing markup. Retain element identity, focus,
// native controls and listeners. Never put simulation or transport objects here.
import van from '../vendor/van-1.6.2.min.js';
import {reactive,raw} from '../vendor/van-x-0.6.4.mjs';

export function mountView(root, fields) {
 const bindings=new Map();
 const initial={};
 for(const [kind, ids] of Object.entries(fields)){
  initial[kind]={};
  for(const [key, spec] of Object.entries(ids)){
   const [id, member]=typeof spec==='string'?[spec]:spec;
   const node=root.getElementById(id);
   if(!node)throw new Error('Missing view element: '+id);
   const {target=node,read,write}=binding(kind,node,member);
   initial[kind][key]=read();
   if(!bindings.has(target))bindings.set(target,[]);
   bindings.get(target).push({kind,key,write});
  }
 }
 const model=reactive(initial);
 for(const [node,group] of bindings){
  van.hydrate(node,()=>{
   for(const {kind,key,write} of group)write(model[kind][key]);
   return node;
  });
 }
 return {
  model,
  patch(update){
   const values=raw(model);
   for(const [kind,next] of Object.entries(update))
    for(const [key,val] of Object.entries(next))
     if(!Object.is(values[kind][key],val))model[kind][key]=val;
  },
 };
}

export const ids=(...names)=>Object.fromEntries(names.map(name=>[name,name]));

function binding(kind,node,member){
 const property={text:'textContent',hidden:'hidden',disabled:'disabled',value:'value'}[kind];
 if(property){
  return {read:()=>node[property],write:value=>{
   if(node[property]!==value)node[property]=value;
  }};
 }
 if(kind==='parentHidden')return binding('hidden',node.parentElement);
 if(kind==='parentClass'){
  const target=node.parentElement;
  return {target,read:()=>target.classList.contains(member),
   write:value=>{if(target.classList.contains(member)!==value)target.classList.toggle(member,value);}};
 }
 if(kind==='data')return {read:()=>node.dataset[member]??'',
  write:value=>{if(node.dataset[member]!==value)node.dataset[member]=value;}};
 if(kind==='aria')return {read:()=>node.getAttribute(member)??'',
  write:value=>{if(node.getAttribute(member)!==value)node.setAttribute(member,value);}};
 throw new Error('Unknown binding: '+kind);
}
