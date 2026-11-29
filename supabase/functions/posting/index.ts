/**
 * Posting through Zernio. One Zernio profile per client; its connected accounts are the client's
 * channels. Approved posts are scheduled on Zernio, which posts them and reports back by webhook.
 *
 *   POST channels    {client_id}                  refresh the client's connected channels
 *   POST connect     {client_id, platform}        a sign-in link to connect a channel (comes back to client settings)
 *   POST disconnect  {client_id, account_id}      remove a channel
 *   POST schedule    {post_id}                    schedule (or update) the post on Zernio
 *   POST unschedule  {post_id}                    take it off Zernio before it goes out
 *   POST refresh     {post_id}                    read the post's results from Zernio (if a webhook was missed)
 *   POST setup       {}            (admin)        register the webhook with Zernio
 *   POST webhook     (Zernio)                     results; signed with the webhook secret
 */
import { adminClient, authenticatedContext } from '../_shared/auth.ts';
import { json, handleOptions } from '../_shared/http.ts';
import { AUTO_PLATFORMS, channelFrom, resultsFrom, scheduleProblem, signatureOk, zernioPost } from '../_shared/postingShape.ts';

class HttpError extends Error { constructor(message: string, public status = 400) { super(message); } }
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const API = 'https://zernio.com/api/v1';
const appUrl = () => (Deno.env.get('APP_URL') || 'https://mosscal.ilanborowski.com').replace(/\/$/, '');

async function access() {
  const { data } = await adminClient().rpc('posting_access');
  if (!data?.key) throw new HttpError('Posting isn\'t set up yet. Add the Zernio API key on the Admin page.', 503);
  return data as Row;
}

/** One Zernio API call. Errors come back as a plain sentence. */
async function zernio(key: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let data: Row = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text.slice(0, 200) }; }
  if (!res.ok) {
    const err = new HttpError(`Zernio: ${data.error || data.message || `error ${res.status}`}`, res.status === 404 ? 404 : 502);
    (err as Row).zernioStatus = res.status;
    throw err;
  }
  return data;
}

async function signedIn(req: Request) {
  try { return await authenticatedContext(req); } catch { throw new HttpError('Please sign in again.', 401); }
}

async function ownClient(userId: string, clientId: unknown) {
  const { data } = await adminClient().from('clients').select('*').eq('id', String(clientId || '')).eq('user_id', userId).maybeSingle();
  if (!data || data.archived_at) throw new HttpError('Client not found.', 404);
  return data as Row;
}

async function ownPost(userId: string, postId: unknown) {
  const db = adminClient();
  const { data: post } = await db.from('posts').select('*').eq('id', String(postId || '')).eq('user_id', userId).maybeSingle();
  if (!post) throw new HttpError('Post not found.', 404);
  const { data: client } = await db.from('clients').select('*').eq('id', post.client_id).single();
  return { post: post as Row, client: client as Row };
}

/** The client's Zernio profile, made the first time it's needed. */
async function profileFor(key: string, client: Row) {
  if (client.zernio_profile_id) return client.zernio_profile_id as string;
  let id = '';
  try {
    const made = await zernio(key, 'POST', '/profiles', { name: client.name.slice(0, 100), description: 'Mosscal client', externalId: client.id });
    id = made.profile?._id || made._id || made.profile?.id || '';
  } catch (err) {
    // Already made (e.g. a retry): find it by our client id.
    const list = await zernio(key, 'GET', '/profiles');
    id = (list.profiles || []).find((p: Row) => p.externalId === client.id)?._id || '';
    if (!id) throw err;
  }
  if (!id) throw new HttpError('Zernio didn\'t return a profile.', 502);
  await adminClient().from('clients').update({ zernio_profile_id: id }).eq('id', client.id);
  client.zernio_profile_id = id;
  return id;
}

async function syncChannels(key: string, client: Row) {
  const profileId = await profileFor(key, client);
  const data = await zernio(key, 'GET', `/accounts?profileId=${encodeURIComponent(profileId)}`);
  const channels = (data.accounts || []).map(channelFrom).filter((c: Row) => c.id && c.platform);
  await adminClient().from('clients').update({ channels }).eq('id', client.id);
  return channels;
}

async function channels(req: Request, body: Row) {
  const { user } = await signedIn(req);
  const client = await ownClient(user.id, body.client_id);
  const { key } = await access();
  return json({ channels: await syncChannels(key, client) });
}

async function connect(req: Request, body: Row) {
  const { user } = await signedIn(req);
  const client = await ownClient(user.id, body.client_id);
  const platform = String(body.platform || '');
  if (!AUTO_PLATFORMS.includes(platform)) throw new HttpError('That channel can\'t be connected yet.');
  const { key } = await access();
  const profileId = await profileFor(key, client);
  const back = `${appUrl()}/clients/${client.id}/settings?tab=channels&channel=${platform}`;
  const data = await zernio(key, 'GET', `/connect/${platform}?profileId=${encodeURIComponent(profileId)}&redirect_url=${encodeURIComponent(back)}&scopes=posting`);
  if (!data.authUrl) throw new HttpError('Zernio didn\'t return a sign-in link.', 502);
  return json({ url: data.authUrl });
}

async function disconnect(req: Request, body: Row) {
  const { user } = await signedIn(req);
  const client = await ownClient(user.id, body.client_id);
  const accountId = String(body.account_id || '');
  if (!(client.channels || []).some((c: Row) => c.id === accountId)) throw new HttpError('That channel isn\'t connected to this client.', 404);
  const { key } = await access();
  try { await zernio(key, 'DELETE', `/accounts/${encodeURIComponent(accountId)}`); } catch (err) { if ((err as Row).zernioStatus !== 404) throw err; }
  return json({ channels: await syncChannels(key, client) });
}

/** Zernio must be able to fetch the post's files from Mosscal without a login. */
async function checkMediaPublic(url: string) {
  try {
    const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get('content-type') || '';
    await res.body?.cancel();
    if ((res.status === 200 || res.status === 206) && !type.includes('text/html')) return;
  } catch { /* fall through */ }
  throw new HttpError('Zernio can\'t reach this post\'s images. In Cloudflare Access, add /media to the bypass rule so files are public (their links can\'t be guessed).', 409);
}

async function savePublish(postId: string, patch: Row) {
  const { data } = await adminClient().from('posts').update(patch).eq('id', postId).select('*').single();
  return data;
}

async function schedule(req: Request, body: Row) {
  const { user } = await signedIn(req);
  const { post, client } = await ownPost(user.id, body.post_id);
  if (post.publish_status === 'posted' || post.publish_status === 'partial') throw new HttpError('This post already went out.', 409);
  const { key } = await access();
  const chans = await syncChannels(key, client);
  const problem = scheduleProblem(post, client, chans);
  if (problem) throw new HttpError(problem, 409);
  const payload = zernioPost(post, client, chans, `${appUrl()}/media`);
  if (payload.mediaItems.length) await checkMediaPublic(payload.mediaItems[0].url);

  let zid = post.zernio_post_id as string | null;
  let made: Row | null = null;
  if (zid) {
    try { made = await zernio(key, 'PUT', `/posts/${encodeURIComponent(zid)}`, payload); } catch (err) {
      if ((err as Row).zernioStatus !== 404) throw err;
      zid = null;
    }
  }
  if (!zid) {
    made = await zernio(key, 'POST', '/posts', payload);
    zid = made?.post?._id || made?.post?.id || made?._id || null;
    if (!zid) throw new HttpError('Zernio didn\'t confirm the post.', 502);
  }
  const results = payload.platforms.map((p) => ({ platform: p.platform, status: 'pending', url: '', error: '' }));
  const saved = await savePublish(post.id, { zernio_post_id: zid, publish_status: 'scheduled', publish_results: results, publish_error: '', live_url: '', published_at: null });
  return json({ post: saved });
}

async function unschedule(req: Request, body: Row) {
  const { user } = await signedIn(req);
  const { post } = await ownPost(user.id, body.post_id);
  if (post.zernio_post_id) {
    const { key } = await access();
    try {
      const current = await zernio(key, 'GET', `/posts/${encodeURIComponent(post.zernio_post_id)}`);
      const z = current.post || current;
      if (['published', 'partial', 'publishing'].includes(z.status)) throw new HttpError('Too late: this post is already going out.', 409);
      await zernio(key, 'DELETE', `/posts/${encodeURIComponent(post.zernio_post_id)}`);
    } catch (err) {
      if ((err as Row).zernioStatus !== 404) throw err;
    }
  }
  const saved = await savePublish(post.id, { zernio_post_id: null, publish_status: 'draft', publish_results: [], publish_error: '', live_url: '', published_at: null });
  return json({ post: saved });
}

async function applyResults(post: Row, z: Row) {
  const r = resultsFrom(z);
  return await savePublish(post.id, {
    publish_status: r.publish_status, publish_results: r.publish_results, publish_error: r.publish_error,
    live_url: r.live_url || (r.posted ? post.live_url : ''),
    published_at: r.posted ? (post.published_at || z.publishedAt || new Date().toISOString()) : null,
  });
}

async function refresh(req: Request, body: Row) {
  const { user } = await signedIn(req);
  const { post } = await ownPost(user.id, body.post_id);
  if (!post.zernio_post_id) return json({ post });
  const { key } = await access();
  const data = await zernio(key, 'GET', `/posts/${encodeURIComponent(post.zernio_post_id)}`);
  return json({ post: await applyResults(post, data.post || data) });
}

async function setup(req: Request) {
  const { userClient } = await signedIn(req);
  const { data: isAdmin } = await userClient.rpc('is_admin');
  if (!isAdmin) throw new HttpError('Admins only.', 403);
  const cfg = await access();
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/posting/webhook`;
  const list = await zernio(cfg.key, 'GET', '/webhooks/settings').catch(() => ({ webhooks: [] }));
  for (const w of list.webhooks || []) {
    if (w.url === url && w._id) await zernio(cfg.key, 'DELETE', `/webhooks/settings?webhookId=${encodeURIComponent(w._id)}`).catch(() => null);
  }
  const made = await zernio(cfg.key, 'POST', '/webhooks/settings', {
    name: 'Mosscal', url, secret: cfg.webhook_secret,
    events: ['post.published', 'post.partial', 'post.failed', 'post.platform.published', 'post.platform.failed'],
  });
  const id = made.webhook?._id || made._id;
  if (!id) throw new HttpError('Zernio didn\'t confirm the webhook.', 502);
  await adminClient().from('app_config').update({ zernio_webhook_id: id }).eq('id', true);
  return json({ ok: true });
}

async function webhook(req: Request) {
  const raw = await req.text();
  const cfg = await access().catch(() => null);
  if (!cfg?.webhook_secret) return json({ ok: false }, 503);
  const sig = req.headers.get('X-Zernio-Signature') || req.headers.get('X-Late-Signature');
  if (!(await signatureOk(raw, sig, cfg.webhook_secret))) return json({ error: 'Bad signature' }, 401);
  let event: Row = {};
  try { event = JSON.parse(raw); } catch { return json({ ok: true }); }
  const zp = event.post || event.data?.post || {};
  const zid = String(zp.id || zp._id || '');
  const mosscalId = String(zp.metadata?.mosscal_post_id || '');
  if (!zid && !mosscalId) return json({ ok: true });
  const db = adminClient();
  let query = db.from('posts').select('*');
  query = zid ? query.eq('zernio_post_id', zid) : query.eq('id', mosscalId);
  const { data: post } = await query.maybeSingle();
  if (!post) return json({ ok: true }); // unscheduled or deleted since
  // Per-channel events carry part of the picture; read the whole post to be sure.
  let z: Row = zp;
  try { const full = await zernio(cfg.key, 'GET', `/posts/${encodeURIComponent(post.zernio_post_id || zid)}`); z = full.post || full; } catch { /* use the event */ }
  await applyResults(post, z);
  return json({ ok: true });
}

Deno.serve(async (req) => {
  const options = handleOptions(req); if (options) return options;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const action = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  try {
    if (action === 'webhook') return await webhook(req);
    const body = await req.json().catch(() => ({}));
    if (action === 'channels') return await channels(req, body);
    if (action === 'connect') return await connect(req, body);
    if (action === 'disconnect') return await disconnect(req, body);
    if (action === 'schedule') return await schedule(req, body);
    if (action === 'unschedule') return await unschedule(req, body);
    if (action === 'refresh') return await refresh(req, body);
    if (action === 'setup') return await setup(req);
    return json({ error: 'Not found' }, 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return json({ error: message }, error instanceof HttpError ? error.status : 400);
  }
});
