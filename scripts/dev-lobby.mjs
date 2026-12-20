import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import './build-worker.mjs';
import {localDatabase} from '../tests/lobby-db.mjs';
const {default:game}=await import('../dist/server/index.js');
const {adapter}=localDatabase();
// Local UI fixture only: Sites supplies identity and D1 on production.
const portAt=process.argv.indexOf('--port');
const port=Number(portAt>=0?process.argv[portAt+1]:process.env.PORT)||4173;
createServer(async (incoming,outgoing)=>{
 try{
  const authority=incoming.headers.host??'127.0.0.1:'+port;
  const headers=new Headers();
  for(const [name,value] of Object.entries(incoming.headers))if(value)headers.set(name,String(value));
  headers.set('oai-authenticated-user-id','local-preview-account');
  const request=new Request('http://'+authority+incoming.url,{
   method:incoming.method,headers,
   ...(['GET','HEAD'].includes(incoming.method)?{}:{body:Readable.toWeb(incoming),duplex:'half'}),
  });
  const response=await game.fetch(request,{DB:adapter});
  outgoing.writeHead(response.status,Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
 }catch{outgoing.writeHead(500).end('Error de vista previa');}
}).listen(port,'127.0.0.1',()=>console.log('Vista local de Órbita Cero: http://127.0.0.1:'+port));
