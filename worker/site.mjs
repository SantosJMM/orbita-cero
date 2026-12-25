import {handleCareer} from './career.mjs';
import {handleCellsMulti} from './cells-multi.mjs';
import {creatorLabAccess, handleCreator} from './creator.mjs';
import {handleHangar} from './hangar.mjs';
import {fail} from './http.mjs';
import {handleLobby} from './lobby.mjs';
import {handleRanking} from './ranking.mjs';

const types = {
 png: 'image/png',
 svg: 'image/svg+xml',
 css: 'text/css; charset=utf-8',
 html: 'text/html; charset=utf-8',
 js: 'text/javascript; charset=utf-8',
 mjs: 'text/javascript; charset=utf-8',
 wav: 'audio/wav',
 txt: 'text/plain; charset=utf-8',
};
export const router = assets => ({
 async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/api/hangar') return handleHangar(request, env?.DB);
  if (url.pathname === '/api/creator') return handleCreator(request, env);
  if (url.pathname === '/api/cells-v2') return handleCellsMulti(request, env?.DB);
  if (url.pathname === '/api/career') return handleCareer(request, env?.DB);
  if (url.pathname === '/api/ranking') return handleRanking(request, env?.DB);
  // Two-seat flights are gone. Tabs that still run the old code treat 410 as
  // an expired flight, so they stop and offer a new one.
  if (url.pathname === '/api/cells') return fail('expired', 410);
  if (url.pathname === '/api/lobby') return handleLobby(request, env?.DB);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método no permitido', {status: 405});
  const path = url.pathname === '/' ? '/index.html' : url.pathname === '/favicon.ico' ? '/favicon.svg' : url.pathname;
  const isCreatorLab = path.startsWith('/creator-lab/') || path === '/creator-lab';
  if (isCreatorLab) {
   const access = await creatorLabAccess(request, env);
   if (access !== 200) {
    const page = path === '/creator-lab' || path === '/creator-lab/' || path === '/creator-lab/index.html';
    if (access === 403 && page && request.method === 'GET')
     return new Response(null, {status: 303, headers: {location: '/creator.html', 'cache-control': 'no-store'}});
    return new Response(request.method === 'HEAD' ? null : 'Acceso al laboratorio no disponible.', {
     status: access,
     headers: {'cache-control': 'no-store'},
    });
   }
   if (path === '/creator-lab' || path === '/creator-lab/')
    return new Response(null, {
     status: 302,
     headers: {location: '/creator-lab/index.html', 'cache-control': 'no-store'},
    });
  }
  const asset = Object.hasOwn(assets, path) ? assets[path] : null;
  if (!asset) return new Response('No encontrado', {status: 404});
  const type = types[path.split('.').at(-1)] ?? 'text/plain; charset=utf-8';
  const body =
   request.method === 'HEAD'
    ? null
    : asset.binary
      ? Uint8Array.from(atob(asset.content), x => x.charCodeAt(0))
      : asset.content;
  return new Response(body, {
   headers: {
    'content-type': type,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': isCreatorLab
     ? 'private, no-store'
     : path.endsWith('.html')
       ? 'private, no-cache'
       : 'private, max-age=300',
    ...(isCreatorLab
     ? {
        'content-security-policy':
         "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
       }
     : {}),
   },
  });
 },
});
