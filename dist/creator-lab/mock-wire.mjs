// Discrete in-memory transport. Nodes exchange cloned envelopes, never state references.
export function createWire({onEvent=()=>{}}={}){
 const receivers=new Map(),queue=[];
 let now=0,nextId=0,linked=true;
 const usesLink=m=>[m.from,m.to].sort().join(':')==='A:B';
 return {
  get tick(){return now;},
  get linked(){return linked;},
  setLink(up){linked=Boolean(up);},
  inspect(){return structuredClone(queue.map(m=>({...m,held:usesLink(m)&&!linked})));},
  onMessage(peer,fn){
   if(receivers.has(peer))throw new Error('Endpoint already registered');
   receivers.set(peer,fn);
   return ()=>receivers.delete(peer);
  },
  send(from,to,type,body,{delay=1,latestOnly=false}={}){
   if(!receivers.has(to)||!Number.isInteger(delay)||delay<1)throw new Error('Invalid envelope');
   if(latestOnly){
    const old=queue.findIndex(m=>m.from===from&&m.to===to&&m.type===type);
    if(old>=0)queue.splice(old,1);
   }
   const m={id:++nextId,from,to,type,body:structuredClone(body),due:now+delay};
   queue.push(m);onEvent('sent',structuredClone(m));return m.id;
  },
  advance(beforeDelivery){
   ++now;beforeDelivery?.(now);
   const due=queue.filter(m=>m.due<=now&&(!usesLink(m)||linked)).sort((a,b)=>a.due-b.due||a.id-b.id);
   for(const m of due){
    const idx=queue.indexOf(m);
    if(idx<0||usesLink(m)&&!linked)continue;
    queue.splice(idx,1);onEvent('received',structuredClone(m));receivers.get(m.to)?.(structuredClone(m));
   }
   return now;
  }
 };
}
