const types={css:'text/css; charset=utf-8',html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',wav:'audio/wav',txt:'text/plain; charset=utf-8'};
export const router=assets=>({
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==='/api/lobby')return handleLobby(request,env?.DB);
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Método no permitido',{status:405});
  const path=url.pathname==='/'?'/index.html':url.pathname;
  const asset=Object.hasOwn(assets,path)?assets[path]:null;
  if(!asset)return new Response('No encontrado',{status:404});
  const type=types[path.split('.').at(-1)]??'text/plain; charset=utf-8';
  const body=request.method==='HEAD'?null:asset.binary?Uint8Array.from(atob(asset.content),x=>x.charCodeAt(0)):asset.content;
  return new Response(body,{headers:{'content-type':type,'x-content-type-options':'nosniff','cache-control':path==='/index.html'?'private, no-cache':'private, max-age=300'}});
 },
});
