// The entry overlay is not a timer. It opens onto a painted pilot frame,
// or onto recovery controls when startup explicitly cannot proceed.
export function flightReveal({needsEntry=false,show}){
 let entry=!needsEntry,failed=false,shown=false;
 return {
  resolveEntry({blocked=false}={}){entry=true;failed=blocked;},
  frame(hasPilot){
   if(shown||!entry||(!hasPilot&&!failed))return false;
   shown=true;show({blocked:failed});return true;
  },
 };
}
