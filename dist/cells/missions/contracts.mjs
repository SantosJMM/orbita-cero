// Short solo contracts. Every pilot always has one active; finishing or
// skipping it moves to the next. Only the simulator reports events, and the
// wallet is derived from the number of contracts completed.
export const CONTRACTS=Object.freeze([
 Object.freeze({kind:'streak',goal:3,pay:60,event:'delivery',line:'Entrega 3 núcleos sin caer'}),
 Object.freeze({kind:'scout',goal:1,pay:40,event:'silent-scout',line:'Derriba un Explorador antes de que avise'}),
 Object.freeze({kind:'interceptor',goal:1,pay:40,event:'interceptor',line:'Derriba un Interceptor'}),
]);
const MAX=1_000_000;
const byKind=kind=>CONTRACTS.find(c=>c.kind===kind);
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;

export function contractOf(progress){
 const active=byKind(progress?.contract?.kind)??CONTRACTS[0];
 return {...active,count:active.kind===progress?.contract?.kind?progress.contract.count:0};
}
export const contractCredits=progress=>CONTRACTS.reduce((sum,c)=>sum+(progress?.contracts?.[c.kind]??0)*c.pay,0);

export function skipContract(progress){
 const at=CONTRACTS.findIndex(c=>c.kind===contractOf(progress).kind);
 progress.contract={kind:CONTRACTS[(at+1)%CONTRACTS.length].kind,count:0};
}
export function contractEvent(progress,event){
 const active=contractOf(progress);
 if(active.event!==event)return false;
 progress.contract={kind:active.kind,count:active.count+1};
 if(active.count+1<active.goal)return false;
 const done=progress.contracts??{};
 progress.contracts={...done,[active.kind]:Math.min(MAX,(done[active.kind]??0)+1)};
 skipContract(progress);
 return true;
}
// Losing the ship only resets the streak.
export function contractFall(progress){
 if(progress?.contract?.kind==='streak')progress.contract.count=0;
}
export const defeatEvent=(kind,enemy)=>kind==='interceptor'?'interceptor':
 kind==='scout'&&!enemy.reported?'silent-scout':null;

// Copies valid contract fields, or returns null for a malformed record.
export function readContracts({contract,contracts}){
 const result={};
 if(contract!==undefined){
  const spec=byKind(contract?.kind);
  if(!spec||!count(contract.count)||contract.count>=spec.goal)return null;
  result.contract={kind:spec.kind,count:contract.count};
 }
 if(contracts!==undefined){
  if(!contracts||typeof contracts!=='object'||Array.isArray(contracts)||
   !Object.entries(contracts).every(([kind,n])=>byKind(kind)&&count(n)))return null;
  result.contracts={...contracts};
 }
 return result;
}
