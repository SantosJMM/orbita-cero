import {creatorCall} from './creator-client.js?v=96';
import {rememberRemoved} from './removed-rooms.js?v=96';
const by=id=>document.getElementById(id),status=by('creatorStatus'),shell=by('creatorDashboard'),login=by('creatorEnrollment');
let latest=null,working=false,cleanup=null,cleanupTrigger=null,committing=false;
const dialog=by('cleanupDialog'),phrase=by('cleanupPhrase'),confirmCleanup=by('cleanupConfirm'),errorCleanup=by('cleanupError');
const date=new Intl.DateTimeFormat('es',{dateStyle:'short',timeStyle:'short'});
const translate={pending:'solicitud pendiente',approved:'entrada aprobada',offered:'conectando',answered:'conectando',connected:'conexión confirmada',rejected:'solicitud rechazada'};
const actionNames={login:'Sesión iniciada',logout:'Sesión cerrada','logout-all':'Sesiones cerradas',pause:'Entradas pausadas',resume:'Entradas reanudadas','delete-room':'Servidor eliminado','delete-all':'Limpieza de servidores'};
const announce=(text,error=false)=>{status.textContent=text;status.classList.toggle('error',error);};
const node=(tag,value)=>Object.assign(document.createElement(tag),{textContent:value});
function update(data){
 latest=data;by('cleanupAll').disabled=!data.rooms.length;
 const rooms=by('creatorRooms'),audit=by('creatorAudit');
 rooms.replaceChildren(...(data.rooms.length?data.rooms.map(room=>{
  const li=node('li',''),line=node('div','');
  const meta=(room.active?'Activo · permiso restante '+Math.ceil(room.remaining_ms/1000)+' s':'Inactivo')+
   (room.paired?' · dos dispositivos autorizados':' · esperando segundo piloto')+(room.request_status?' · '+(translate[room.request_status]??room.request_status):'');
  line.append(node('strong','Servidor '+room.id.slice(0,8).toUpperCase()),node('small',meta));
  const b=node('button',room.paused?'Reanudar entradas':'Pausar nuevas entradas');
  b.type='button';b.className='secondary';
  b.setAttribute('aria-label',b.textContent+' al servidor '+room.id.slice(0,8).toUpperCase());
  b.addEventListener('click',()=>busy(b,async()=>{
   await creatorCall('moderate',{room:room.id,action:room.paused?'resume':'pause'});
   await refresh(room.paused?'Se reanudaron las entradas.':'Nuevas entradas pausadas. La partida activa sigue.');
  }));
  const drop=node('button','Eliminar servidor');
  drop.type='button';drop.className='danger';
  drop.setAttribute('aria-label','Eliminar servidor '+room.id.slice(0,8).toUpperCase());
  drop.onclick=()=>void startCleanup(drop,room.id);
  const buttons=node('div','');buttons.className='creator-buttons';buttons.append(b,drop);
  li.append(line,buttons);return li;
 }):[node('li','Todavía no hay servidores para esta cuenta.')]));
 audit.replaceChildren(...(data.audit.length?data.audit.map(e=>{
  const li=node('li',''),when=node('time',date.format(e.at));
  when.dateTime=new Date(e.at).toISOString();
  li.append(node('span',(actionNames[e.action]??e.action)+(e.room_id?' · '+e.room_id.slice(0,8).toUpperCase():e.affected?' · '+e.affected+' servidores':'')),when);
  return li;
 }):[node('li','No hay acciones registradas.')]));
}
async function refresh(message='Diagnóstico actualizado.'){
 update(await creatorCall('overview'));announce(message);
}
function reset(message,configured=true){
 if(dialog.open)dialog.close();latest=null;shell.hidden=true;login.hidden=!configured;announce(message);
}
async function busy(button,fn){
 if(working)return;working=true;button.disabled=true;
 try{await fn();}catch(e){
  if(e.code==='denied'&&!shell.hidden)reset('La sesión venció. Vuelve a verificarte.');
  else announce(e.message,true);
 }finally{button.disabled=false;working=false;}
}
async function startCleanup(button,room=null){
 if(dialog.open)return;
 await busy(button,async()=>{
  const info=await creatorCall('cleanup-plan',room?{scope:'one',room}:{scope:'all'});
  if(!info.count){await refresh('No hay servidores para eliminar.');return;}
  cleanup={...info,word:room?'ELIMINAR':'LIMPIAR'};cleanupTrigger=button;
  by('cleanupTitle').textContent=room?'Eliminar servidor '+room.slice(0,8).toUpperCase():'Limpiar todos los servidores';
  const count=info.count===1?'1 servidor':info.count+' servidores';
  by('cleanupScope').textContent='Se retirarán '+count+'. '+(info.active?
   (info.active===1?'Hay 1 partida activa y quedará cerrada.':'Hay '+info.active+' partidas activas y quedarán cerradas.'):
   'No hay partidas activas entre los servidores seleccionados.');
  if(info.activeRooms?.length)by('cleanupScope').textContent+=' Activas: '+info.activeRooms.map(id=>id.slice(0,8).toUpperCase()).join(', ')+(info.active>info.activeRooms.length?' y '+(info.active-info.activeRooms.length)+' más.':'.');
  by('cleanupLabel').textContent='Escribe '+cleanup.word+' para confirmar';
  confirmCleanup.textContent=room?'Eliminar servidor':'Limpiar todos';
  confirmCleanup.disabled=true;errorCleanup.textContent='';phrase.value='';dialog.showModal();phrase.focus();
 });
}
by('cleanupAll').onclick=e=>void startCleanup(e.currentTarget);
phrase.addEventListener('input',()=>{if(!committing)confirmCleanup.disabled=phrase.value.trim().toUpperCase()!==cleanup?.word;});
by('cleanupCancel').onclick=()=>{if(!committing)dialog.close();};
dialog.addEventListener('cancel',e=>{if(committing)e.preventDefault();});
dialog.addEventListener('close',()=>{
 cleanup=null;phrase.value='';confirmCleanup.disabled=true;
 if(cleanupTrigger?.isConnected)cleanupTrigger.focus();else by('refreshCreator').focus();
 cleanupTrigger=null;
});
by('cleanupForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const choice=cleanup;
 if(!choice||committing||phrase.value.trim().toUpperCase()!==choice.word)return;
 committing=true;confirmCleanup.disabled=true;by('cleanupCancel').disabled=true;phrase.disabled=true;errorCleanup.textContent='';
 try{
  const result=await creatorCall('cleanup-commit',{plan:choice.plan,phrase:choice.word});
  try{rememberRemoved(localStorage,result.rooms);}catch{}
  dialog.close();
  const resultText=result.count===1?'Se eliminó 1 servidor.':'Se eliminaron '+result.count+' servidores.';
  try{await refresh(resultText);}catch{announce(resultText+' No se pudo actualizar la lista; pulsa Actualizar.');}
 }catch(err){
  if(err.code==='denied'){reset('La sesión venció. Vuelve a verificarte.');}
  else if(err.code==='cleanup-stale'){
   dialog.close();try{await refresh();}catch{}announce(err.message,true);
  }else{errorCleanup.textContent=err.message;confirmCleanup.disabled=false;}
 }finally{committing=false;by('cleanupCancel').disabled=false;phrase.disabled=false;}
});
by('creatorLogin').addEventListener('submit',e=>{
 e.preventDefault();const field=by('creatorKey'),key=field.value.trim().toLowerCase();field.value='';
 void busy(e.submitter??by('creatorLogin').querySelector('button'),async()=>{
  await creatorCall('login',{key});
  shell.hidden=false;login.hidden=true;
  await refresh('Sesión del creador activa.');
 });
});
by('refreshCreator').onclick=e=>void busy(e.currentTarget,()=>refresh());
by('creatorLogout').onclick=e=>void busy(e.currentTarget,async()=>{await creatorCall('logout');reset('Cerraste la sesión del creador.');});
by('creatorLogoutAll').onclick=e=>{
 if(!confirm('¿Cerrar el panel del creador en todos tus navegadores? No se cerrarán tus partidas.'))return;
 void busy(e.currentTarget,async()=>{await creatorCall('logout-all');reset('Se cerraron todas las sesiones del creador.');});
};
by('exportCreator').onclick=()=>{
 if(!latest)return;
 const file=URL.createObjectURL(new Blob([JSON.stringify(latest,null,2)],{type:'application/json'}));
 const link=document.createElement('a');link.href=file;link.download='orbita-cero-diagnostico.json';link.click();
 setTimeout(()=>URL.revokeObjectURL(file),1000);
};
creatorCall('session').then(async result=>{
 if(!result.authorized){reset(result.configured?'Ingresa la clave del creador.':'El acceso del creador aún no está configurado.',result.configured);return;}
 login.hidden=true;shell.hidden=false;await refresh('Sesión del creador activa.');
}).catch(e=>announce(e.message,true));
