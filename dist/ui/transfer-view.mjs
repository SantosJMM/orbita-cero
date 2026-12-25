import {readCode,redeemCareer,shareCareer} from '../cells/multi/transfer.mjs?v=108';

// Hangar panel that creates a code or uses one. `progress` describes what this
// browser would lose, because using a code replaces the career it holds.
export function mountTransfer(by,{credential,progress,onCareer}){
 const status=by('transferStatus'),input=by('transferInput'),form=by('transferForm'),buttons=[by('transferCreate'),by('transferOpen'),by('transferUse')];
 let confirmed=null;
 const reset=()=>{confirmed=null;by('transferUse').textContent='Usar código';};
 async function run(message,work){
  for(const b of buttons)b.disabled=true;
  status.textContent=message;
  try{status.textContent=await work();}catch(e){status.textContent=e.message;}
  finally{for(const b of buttons)b.disabled=false;}
 }
 by('transferCreate').onclick=()=>{
  form.hidden=true;reset();by('transferCode').hidden=true;
  const own=credential();
  if(!own){status.textContent='Aún no hay progreso que llevar. Juega un vuelo primero.';return;}
  void run('Creando código…',async()=>{
   by('transferCode').textContent=await shareCareer(own);by('transferCode').hidden=false;
   return 'Escríbelo en el otro dispositivo antes de 10 minutos. Sirve una sola vez. No lo compartas: quien lo use controlará tu piloto.';
  });
 };
 by('transferOpen').onclick=()=>{by('transferCode').hidden=true;form.hidden=false;reset();status.textContent='';input.focus();};
 input.oninput=reset;
 form.onsubmit=e=>{
  e.preventDefault();
  const code=readCode(input.value);
  void run('Comprobando código…',async()=>{
   if(code&&confirmed!==code){
    const line=await progress();
    if(line){
     confirmed=code;by('transferUse').textContent='Reemplazar mi progreso';
     return 'Este dispositivo ya tiene progreso: '+line+'. Si sigues, lo pierdes y queda el del código.';
    }
   }
   const {career,name}=await redeemCareer(input.value);
   if(!onCareer(career,name))throw Error('No se pudo guardar en este navegador. Crea otro código e inténtalo de nuevo.');
   form.hidden=true;input.value='';reset();
   return 'Listo. Este dispositivo ya usa el progreso de '+name+'.';
  });
 };
}
