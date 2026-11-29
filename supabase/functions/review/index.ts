/**
 * The client review link: the public side. Anyone holding a link's token can read the posts the
 * user sent for review, approve them, and chat about them. No login; the token is the key.
 *
 *   POST view     {token}                                         the page: every post sent for review, and recent updates
 *   POST chat     {token, post_id}                                one post's chat
 *   POST approve  {token, post_id, name, message?}                approve the post as it is now
 *   POST message  {token, post_id, name, message, attachments?}   a chat message (photos/videos uploaded via the Worker)
 *   POST react    {token, post_id, message_id, emoji, name}       an emoji reaction on a message (again removes it)
 *   POST upload   {token, post_id, mime, bytes, name}             a storage key for one attachment (called by the Worker)
 *   POST notify   {post_id}   (signed-in user)                   email the client "<business> published an update", linking this post
 *
 * The user hears about approvals and messages by email, unless they turned it off in Settings.
 * Emails go through Cloudflare Email Service, set up on the Admin page (the token is kept in Vault).
 * Edge Function secrets work too: CLOUDFLARE_EMAIL_TOKEN + CLOUDFLARE_ACCOUNT_ID, or RESEND_API_KEY.
 */
import { adminClient, authenticatedContext } from '../_shared/auth.ts';
import { json, handleOptions } from '../_shared/http.ts';
import { alertEmail, checkAttachment, clientUpdateEmail, newSinceNotify, reviewerEmails, cleanApproval, cleanMessage, clientView, isVisible, messageView, toggleReaction, updatesFor } from '../_shared/reviewShape.ts';

class HttpError extends Error { constructor(message: string, public status = 400) { super(message); } }
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

async function linkFor(token: unknown) {
  const t = String(token || '');
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(t)) throw new HttpError('This review link isn\'t valid.', 404);
  const db = adminClient();
  const { data: link } = await db.from('review_links').select('*').eq('token', t).maybeSingle();
  if (!link) throw new HttpError('This review link isn\'t valid. Ask for a new one.', 404);
  if (!link.enabled) throw new HttpError('This review link has been turned off. Ask for a new one.', 410);
  const [{ data: client }, { data: account }, { data: profile }] = await Promise.all([
    db.from('clients').select('id, name, timezone, brand, archived_at').eq('id', link.client_id).single(),
    db.from('account_settings').select('business_name, logo_url, brand_color, notify_email, reply_to_email').eq('user_id', link.user_id).maybeSingle(),
    db.from('profiles').select('email, full_name').eq('id', link.user_id).maybeSingle(),
  ]);
  if (!client || client.archived_at) throw new HttpError('This review link isn\'t available anymore.', 410);
  return { link, client, account: (account || {}) as Row, profile: (profile || {}) as Row };
}

async function postFor(ctx: Row, postId: unknown) {
  const { data: post } = await adminClient().from('posts').select('*').eq('id', String(postId || '')).eq('client_id', ctx.client.id).maybeSingle();
  if (!post || !isVisible(post)) throw new HttpError('This post isn\'t on your calendar anymore.', 404);
  return post;
}

async function view(body: Row) {
  const ctx = await linkFor(body.token);
  const db = adminClient();
  const { data: rows } = await db.from('posts').select('*').eq('client_id', ctx.client.id).neq('client_status', 'not_shared')
    .eq('is_placeholder', false).order('scheduled_for', { ascending: true }).limit(400);
  const posts = (rows || []).filter(isVisible);
  const { data: messages } = posts.length
    ? await db.from('review_messages').select('id, post_id, author, kind, name, message, created_at').in('post_id', posts.map((p) => p.id))
      .order('created_at', { ascending: false }).limit(2000)
    : { data: [] };
  const stats = new Map<string, { count: number; last: string | null }>();
  for (const m of messages || []) {
    const s = stats.get(m.post_id) || { count: 0, last: null };
    if (m.kind === 'message') { s.count += 1; s.last = s.last || m.created_at; }
    stats.set(m.post_id, s);
  }
  const business = ctx.account.business_name || '';
  return json({
    business: { name: business, logo: ctx.account.logo_url || null, color: ctx.account.brand_color || null },
    client: { name: ctx.client.name, logo: ctx.client.brand?.logo?.key || null, timezone: ctx.client.timezone || 'America/New_York' },
    now: new Date().toISOString(),
    posts: posts.map((p) => clientView(p, stats.get(p.id))),
    updates: updatesFor(posts, messages || [], business),
  });
}

async function chatFor(ctx: Row, post: Row) {
  const { data } = await adminClient().from('review_messages').select('*').eq('post_id', post.id).order('created_at', { ascending: true }).limit(500);
  return { messages: (data || []).map((m) => messageView(m, ctx.account.business_name || '')), locked: post.client_status === 'approved' };
}

async function chat(body: Row) {
  const ctx = await linkFor(body.token);
  return json(await chatFor(ctx, await postFor(ctx, body.post_id)));
}

async function react(body: Row) {
  const ctx = await linkFor(body.token);
  const post = await postFor(ctx, body.post_id);
  const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (name.length < 2) throw new HttpError('Add your name first.');
  const db = adminClient();
  const { data: m } = await db.from('review_messages').select('id, reactions').eq('id', String(body.message_id || '')).eq('post_id', post.id).maybeSingle();
  if (!m) throw new HttpError('Message not found.', 404);
  await db.from('review_messages').update({ reactions: toggleReaction(m.reactions || [], { emoji: String(body.emoji || ''), by: 'client', name }) }).eq('id', m.id);
  return json(await chatFor(ctx, post));
}

async function approve(body: Row) {
  const ctx = await linkFor(body.token);
  const post = await postFor(ctx, body.post_id);
  const input = cleanApproval(body);
  if (post.client_status === 'approved') return view(body);
  const db = adminClient();
  const { error } = await db.from('review_messages').insert({
    post_id: post.id, client_id: ctx.client.id, user_id: ctx.link.user_id, author: 'client', kind: 'approve',
    name: input.name, message: input.message, post_version: post.version,
  });
  if (error) throw error;
  await db.from('posts').update({
    client_status: 'approved', review_approved_version: post.version, review_approved_name: input.name, review_approved_at: new Date().toISOString(),
    ...(input.message ? { review_unseen: (post.review_unseen || 0) + 1 } : {}),
  }).eq('id', post.id);
  await alert(ctx, post, { kind: 'approve', who: input.name, message: input.message });
  return view(body);
}

async function message(body: Row) {
  const ctx = await linkFor(body.token);
  const post = await postFor(ctx, body.post_id);
  if (post.client_status === 'approved') {
    throw new HttpError(`This post is approved, so the chat is closed. To change it, ask ${ctx.account.business_name || 'your social media manager'} to reopen it.`, 409);
  }
  const input = cleanMessage(body);
  // Attachments must be files this link uploaded for this client.
  const prefix = `u/${ctx.link.user_id}/c/${ctx.client.id}/`;
  if (input.attachments.some((a: Row) => !a.key.startsWith(prefix))) throw new HttpError('That file can\'t be attached.');
  const db = adminClient();
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count: recent } = await db.from('review_messages').select('id', { count: 'exact', head: true })
    .eq('post_id', post.id).eq('author', 'client').gt('created_at', since);
  const { error } = await db.from('review_messages').insert({
    post_id: post.id, client_id: ctx.client.id, user_id: ctx.link.user_id, author: 'client', kind: 'message',
    name: input.name, message: input.message, attachments: input.attachments, post_version: post.version,
  });
  if (error) throw error;
  await db.from('posts').update({ review_unseen: (post.review_unseen || 0) + 1 }).eq('id', post.id);
  // One email per burst of messages on a post, not one per message.
  if (!recent) await alert(ctx, post, { kind: 'message', who: input.name, message: input.message || (input.attachments.length ? '(sent a photo)' : '') });
  return json(await chatFor(ctx, post));
}

async function upload(body: Row) {
  const ctx = await linkFor(body.token);
  const post = await postFor(ctx, body.post_id);
  if (post.client_status === 'approved') throw new HttpError('This post is approved, so the chat is closed.', 409);
  const mime = String(body.mime || '').split(';')[0].trim().toLowerCase();
  const bytes = Math.round(Number(body.bytes));
  const ext = checkAttachment(mime, bytes);
  const key = `u/${ctx.link.user_id}/c/${ctx.client.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await adminClient().from('media_objects').insert({
    key, user_id: ctx.link.user_id, client_id: ctx.client.id, mime, bytes, name: `Client: ${String(body.name || 'file').slice(0, 100)}`,
  });
  if (error) throw error;
  return json({ key, mime });
}

/** "Notify client": the user emails the client about one post. Only when something changed or they wrote since the last one. */
async function notify(req: Request, body: Row) {
  let user;
  try { ({ user } = await authenticatedContext(req)); } catch { throw new HttpError('Please sign in again.', 401); }
  const db = adminClient();
  const { data: post } = await db.from('posts').select('*').eq('id', String(body.post_id || '')).eq('user_id', user.id).maybeSingle();
  if (!post) throw new HttpError('Post not found.', 404);
  if (!isVisible(post)) throw new HttpError('Send the post for review first.', 409);
  const { data: team } = post.review_notified_at
    ? await db.from('review_messages').select('created_at').eq('post_id', post.id).or('author.eq.team,kind.eq.reopen').gt('created_at', post.review_notified_at).limit(1)
    : { data: [] };
  if (!newSinceNotify(post, team || [])) throw new HttpError('The client already has the latest. Make a change or send a message to notify them again.', 409);
  const [{ data: client }, { data: link }, { data: account }] = await Promise.all([
    db.from('clients').select('id, name, timezone, rules').eq('id', post.client_id).single(),
    db.from('review_links').select('token, enabled').eq('client_id', post.client_id).maybeSingle(),
    db.from('account_settings').select('business_name, brand_color, reply_to_email').eq('user_id', user.id).maybeSingle(),
  ]);
  if (!client) throw new HttpError('Client not found.', 404);
  const reviewers = reviewerEmails(client.rules);
  if (!reviewers.length) throw new HttpError('Add a reviewer with an email in the client\'s Posting rules first.', 409);
  if (!link?.enabled) throw new HttpError('The review link is turned off. Turn it on in Client review first.', 409);
  const appUrl = (Deno.env.get('APP_URL') || 'https://mosscal.ilanborowski.com').replace(/\/$/, '');
  const when = post.scheduled_for
    ? new Date(post.scheduled_for).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: client.timezone || 'America/New_York' })
    : '';
  const url = `${appUrl}/review/${link.token}?post=${post.id}`;
  const to: string[] = [];
  for (const r of reviewers) {
    const mail = clientUpdateEmail({ business: account?.business_name || '', clientName: client.name, when, color: account?.brand_color, url, name: r.name });
    if (await sendEmail({ to: r.email, ...mail })) to.push(r.email);
  }
  const sent = to.length;
  if (!sent) throw new HttpError('The email didn\'t go out. Check the Email card on the Admin page.', 503);
  const at = new Date().toISOString();
  await db.from('posts').update({ review_notified_at: at, review_notified_version: post.version }).eq('id', post.id);
  return json({ sent, to, at });
}

/** Send one email through Cloudflare Email Service, or Resend. Returns false when neither is set up. */
async function sendEmail(mail: { to: string; subject: string; html: string; text: string }) {
  const { data: saved } = await adminClient().rpc('email_access');
  const from = saved?.mail_from || Deno.env.get('MAIL_FROM') || 'notifications@ilanborowski.com';
  const cfToken = saved?.token || Deno.env.get('CLOUDFLARE_EMAIL_TOKEN');
  const cfAccount = saved?.account_id || Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
  const resend = Deno.env.get('RESEND_API_KEY');
  let res: Response;
  if (cfToken && cfAccount) {
    res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount}/email/sending/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: { address: from, name: 'Mosscal' }, to: mail.to, subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(10_000),
    });
  } else if (resend) {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `Mosscal <${from}>`, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(10_000),
    });
  } else {
    return false;
  }
  if (!res.ok) console.warn('review alert email failed', res.status, await res.text().catch(() => ''));
  return res.ok;
}

/** Email the user about a client's approval or message (best effort; never fails the request). */
async function alert(ctx: Row, post: Row, e: { kind: 'approve' | 'message'; who: string; message: string }) {
  try {
    const to = ctx.profile.email;
    if (!to || ctx.account.notify_email === false) return;
    const appUrl = (Deno.env.get('APP_URL') || 'https://mosscal.ilanborowski.com').replace(/\/$/, '');
    const when = post.scheduled_for
      ? new Date(post.scheduled_for).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: ctx.client.timezone || 'America/New_York' })
      : '';
    const mail = alertEmail({
      clientName: ctx.client.name, who: e.who, kind: e.kind, when, message: e.message,
      postTitle: post.topic || post.headline || 'a post', url: `${appUrl}/clients/${ctx.client.id}?post=${post.id}`,
    });
    await sendEmail({ to, ...mail });
  } catch (err) {
    console.warn('review alert email failed', err instanceof Error ? err.message : err);
  }
}

Deno.serve(async (req) => {
  const options = handleOptions(req); if (options) return options;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const action = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  try {
    const body = await req.json().catch(() => ({}));
    if (action === 'view') return await view(body);
    if (action === 'chat') return await chat(body);
    if (action === 'react') return await react(body);
    if (action === 'approve') return await approve(body);
    if (action === 'message') return await message(body);
    if (action === 'upload') return await upload(body);
    if (action === 'notify') return await notify(req, body);
    return json({ error: 'Not found' }, 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return json({ error: message }, error instanceof HttpError ? error.status : 400);
  }
});
