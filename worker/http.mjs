// Request helpers shared by every Worker endpoint.

// The hosting gateway authenticates the visitor and sets this header. It must
// remove any copy sent by the client: the Worker cannot tell them apart.
export const accountOf = req => req.headers.get('oai-authenticated-user-id');
export const uuid = p => typeof p === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(p);
export const secret = p => typeof p === 'string' && /^[a-f0-9]{64}$/.test(p);
export const rtcCode = p => typeof p === 'string' && p.length <= 32000 && /^OC2\.[A-Za-z0-9_-]+$/.test(p);
export const json = (data, status = 200) =>
 new Response(JSON.stringify(data), {
  status,
  headers: {
   'content-type': 'application/json; charset=utf-8',
   'cache-control': 'private, no-store',
   'x-content-type-options': 'nosniff',
  },
 });
export const fail = (error, status) => json({error}, status);
export const fingerprint = async key =>
 Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))), n =>
  n.toString(16).padStart(2, '0'),
 ).join('');

export async function readBounded(request, max = 35000) {
 const stream = request.body?.getReader();
 if (!stream) return null;
 const decoder = new TextDecoder();
 let bytes = 0,
  body = '';
 while (true) {
  const {done, value} = await stream.read();
  if (done) break;
  bytes += value.length;
  if (bytes > max) {
   await stream.cancel();
   return null;
  }
  body += decoder.decode(value, {stream: true});
 }
 try {
  return JSON.parse(body + decoder.decode());
 } catch {
  return null;
 }
}
