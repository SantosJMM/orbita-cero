export async function creatorCall(op,payload={}){
 const response=await fetch('/api/creator',{method:'POST',credentials:'same-origin',cache:'no-store',
  headers:{'content-type':'application/json'},body:JSON.stringify({op,...payload})});
 let data;
 try{data=await response.json();}catch{throw Error('No respondió el panel del creador.');}
 if(!response.ok){
  const error=Error({
   denied:'La clave no es válida o la sesión venció.',auth:'Inicia sesión en el sitio para usar este panel.',
   'not-configured':'Todavía no se configuró la clave del creador.', 'unknown-room':'Ese servidor ya no está disponible.',
   'cleanup-stale':'La lista o el estado de los servidores cambió, o la confirmación venció. Revisa la lista y vuelve a intentarlo.',
   'cleanup-confirm':'Escribe la palabra de confirmación indicada.',
  }[data.error]??'No respondió el panel del creador.');
  error.code=data.error;throw error;
 }
 return data;
}
