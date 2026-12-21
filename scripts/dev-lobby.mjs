import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import './build-worker.mjs';
import {localDatabase} from '../tests/lobby-db.mjs';
const {default:game}=await import('../dist/server/index.js');
const {adapter}=localDatabase();
// Synthetic credential for localhost preview only. Production uses a site secret.
const previewCreatorHash=createHash('sha256').update('1'.repeat(64)).digest('hex');
// Local UI fixture only: Sites supplies identity and D1 on production.
const portAt=process.argv.indexOf('--port');
const port=Number(portAt>=0?process.argv[portAt+1]:process.env.PORT)||4173;
createServer(async (incoming,outgoing)=>{
 try{
  // Local-only real-browser fixture; these routes and files do not belong to the deployed Worker.
  if(incoming.method==='GET'&&['/__qa/wire.html','/__qa/wire.js'].includes(incoming.url)){
   const file=incoming.url.endsWith('.js')?'wire.js':'wire.html';
   const body=await readFile(new URL('../tests/browser/'+file,import.meta.url));
   outgoing.writeHead(200,{'content-type':file.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','cache-control':'no-store'});
   outgoing.end(body);return;
  }
  const authority=incoming.headers.host??'127.0.0.1:'+port;
  const headers=new Headers();
  for(const [name,value] of Object.entries(incoming.headers))if(value)headers.set(name,String(value));
  headers.set('oai-authenticated-user-id','local-preview-account');
  const request=new Request('http://'+authority+incoming.url,{
   method:incoming.method,headers,
   ...(['GET','HEAD'].includes(incoming.method)?{}:{body:Readable.toWeb(incoming),duplex:'half'}),
  });
  const response=await game.fetch(request,{DB:adapter,OC_CREATOR_ACCESS_HASH:previewCreatorHash});
  outgoing.writeHead(response.status,Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
 }catch{outgoing.writeHead(500).end('Error de vista previa');}
}).listen(port,'127.0.0.1',()=>console.log('Vista local de Órbita Cero: http://127.0.0.1:'+port));
