// Management channel: a saved creator can review requests without touching
// the flight connection, heartbeat, simulation lease or game checkpoints.
export async function flightAdmission(entry,op='admissions',data={},request=fetch){
 const res=await request('/api/cells-v2',{method:'POST',mode:'same-origin',cache:'no-store',
  headers:{'content-type':'application/json'},
  body:JSON.stringify({op,id:entry.id,pilot:entry.pilot,key:entry.key,connection:crypto.randomUUID(),...data})});
 if(!res.ok)throw Object.assign(new Error(res.status===409?'La solicitud ya fue resuelta o venció.':res.status===410?'El vuelo venció.':'No se pudo consultar la solicitud.'),{status:res.status});
 return res.json();
}
