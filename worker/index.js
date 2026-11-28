// Cloudflare Worker: serves the app, and stores post media in R2.
//   GET    /media/<key>          a stored file (public, unguessable key)
//   POST   /api/media?client=<id> upload one file (raw body), signed-in users only (?scope=account: the user's logo)
//   POST   /api/review/upload?token=&post=  a file a client attaches on their review link (no login)
//   DELETE /api/media?key=<key>   delete one of your own files
//   POST   /api/design            start an AI design or style guide run (see design/flow.js)
import { checkUpload, cleanFileName, isMediaKey, isUuid, mediaKey } from './media.js';
import { edge } from './design/flow.js';

export { DesignFlow } from './design/flow.js';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function supabase(env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase is not configured for the Worker.');
  return { url, key };
}

/** The signed-in user, or null. Supabase checks the token. */
async function currentUser(request, env) {
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return null;
  const { url, key } = supabase(env);
  const res = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: authorization, apikey: key } });
  if (!res.ok) return null;
  const user = await res.json();
  return { id: user.id, authorization };
}

/** A Supabase REST call made as the user, so row level security applies. */
async function rest(env, user, path, init = {}) {
  const { url, key } = supabase(env);
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: user.authorization, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(body?.message || `Database request failed (${res.status})`);
  return body;
}

async function upload(request, env, user) {
  // scope=account: the user's own files (their business logo), kept under their own id.
  const account = new URL(request.url).searchParams.get('scope') === 'account';
  const clientId = account ? user.id : new URL(request.url).searchParams.get('client');
  if (!isUuid(clientId)) return json({ error: 'Missing client.' }, 400);
  const bytes = Number(request.headers.get('Content-Length'));
  let checked;
  try { checked = checkUpload(request.headers.get('Content-Type'), bytes); }
  catch (error) { return json({ error: error.message }, 400); }

  if (account && !checked.type.startsWith('image/')) return json({ error: 'Use a PNG, JPG or WebP image.' }, 400);
  if (!account) {
    const clients = await rest(env, user, `clients?select=id&id=eq.${clientId}`);
    if (!clients?.length) return json({ error: 'Client not found.' }, 404);
  }

  const storage = await rest(env, user, 'rpc/storage_status', { method: 'POST', body: '{}' });
  if (storage && storage.used_bytes + bytes > storage.limit_bytes) {
    return json({ error: 'Your media storage is full. Remove old files or upgrade your plan.' }, 413);
  }

  const name = cleanFileName(decodeURIComponent(request.headers.get('X-File-Name') || ''));
  const key = mediaKey(user.id, clientId, checked.ext);
  await env.MEDIA.put(key, request.body, { httpMetadata: { contentType: checked.type, cacheControl: 'public, max-age=31536000, immutable' } });
  try {
    await rest(env, user, 'media_objects', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ key, user_id: user.id, client_id: account ? null : clientId, mime: checked.type, bytes, name }),
    });
  } catch (error) {
    await env.MEDIA.delete(key);
    return json({ error: error.message }, 403);
  }
  return json({ key, mime: checked.type, name, size: bytes });
}

/**
 * A photo or video a client attaches on their review link. No login: the link's token is checked by
 * the "review" function, which hands back a storage key for this client.
 */
async function reviewUpload(request, env) {
  const url = new URL(request.url);
  const bytes = Number(request.headers.get('Content-Length'));
  const mime = String(request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const name = cleanFileName(decodeURIComponent(request.headers.get('X-File-Name') || ''));
  const res = await fetch(`${env.SUPABASE_URL}/functions/v1/review/upload`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: env.SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify({ token: url.searchParams.get('token'), post_id: url.searchParams.get('post'), mime, bytes, name }),
  });
  const target = await res.json().catch(() => ({}));
  if (!res.ok) return json({ error: target.error || 'Could not upload the file.' }, res.status);
  if (!isMediaKey(target.key)) return json({ error: 'Could not upload the file.' }, 500);
  await env.MEDIA.put(target.key, request.body, { httpMetadata: { contentType: mime, cacheControl: 'public, max-age=31536000, immutable' } });
  return json({ key: target.key, mime, name });
}

async function remove(request, env, user) {
  const key = new URL(request.url).searchParams.get('key');
  if (!isMediaKey(key) || !key.startsWith(`u/${user.id}/`)) return json({ error: 'Not your file.' }, 403);
  await rest(env, user, `media_objects?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' });
  await env.MEDIA.delete(key);
  return json({ deleted: true });
}

/** Start a design run: the database checks plan, credits and ownership, then the workflow takes over. */
async function startDesign(request, env, user) {
  const body = await request.json().catch(() => ({}));
  const res = await fetch(`${env.SUPABASE_URL}/functions/v1/design/start`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: user.authorization },
    body: JSON.stringify({ kind: body.kind, client_id: body.client_id, post_id: body.post_id, new_photo: Boolean(body.new_photo), parent_id: body.parent_id, instruction: body.instruction, html: body.html, photo_key: body.photo_key, photo_mode: body.photo_mode }),
  });
  const started = await res.json().catch(() => ({}));
  if (!res.ok) return json({ error: started.error || 'Could not start the design.' }, res.status);
  try {
    await env.DESIGN_FLOW.create({ id: started.run.id, params: { run_id: started.run.id, token: started.token } });
  } catch (error) {
    await edge(env, 'finish', started.token, { run_id: started.run.id, ok: false, error: 'The design service could not start. Try again in a minute.' }).catch(() => {});
    console.error('Workflow start failed', error);
    return json({ error: 'The design service could not start. Try again in a minute.' }, 503);
  }
  return json({ run: started.run });
}

async function serve(request, env, key) {
  if (!isMediaKey(key)) return new Response('Not found', { status: 404 });
  const object = await env.MEDIA.get(key, { range: request.headers, onlyIf: request.headers });
  if (!object) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (!('body' in object) || !object.body) return new Response(null, { status: 304, headers });
  if (object.range) {
    const { offset = 0, length = object.size - offset } = object.range;
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
    return new Response(object.body, { status: 206, headers });
  }
  return new Response(object.body, { headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/health') return json({ ok: true });
      if (url.pathname.startsWith('/media/')) return await serve(request, env, decodeURIComponent(url.pathname.slice('/media/'.length)));
      if (url.pathname === '/api/media') {
        if (!env.MEDIA) return json({ error: 'Media storage is not set up yet.' }, 503);
        const user = await currentUser(request, env);
        if (!user) return json({ error: 'Please sign in again.' }, 401);
        if (request.method === 'POST') return await upload(request, env, user);
        if (request.method === 'DELETE') return await remove(request, env, user);
        return json({ error: 'Method not allowed' }, 405);
      }
      if (url.pathname === '/api/review/upload') {
        if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
        if (!env.MEDIA) return json({ error: 'Media storage is not set up yet.' }, 503);
        return await reviewUpload(request, env);
      }
      if (url.pathname === '/api/design') {
        if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
        if (!env.DESIGN_FLOW || !env.BROWSER) return json({ error: 'Design is not set up yet.' }, 503);
        const user = await currentUser(request, env);
        if (!user) return json({ error: 'Please sign in again.' }, 401);
        return await startDesign(request, env, user);
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error('Worker error', error);
      return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
    }
  },
};
