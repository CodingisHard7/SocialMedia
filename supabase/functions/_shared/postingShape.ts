/**
 * Posting through Zernio: pure rules (tested). What can go out, what Zernio is sent, and how its
 * results come back into the post.
 */
// deno-lint-ignore-file no-explicit-any
import { publishedText } from './reviewShape.ts';

/** Channels Zernio posts to for now. TikTok uses the ready-to-post panel until its settings box exists. */
export const AUTO_PLATFORMS = ['instagram', 'facebook', 'linkedin'];

/** A connected account as Zernio lists it → what Mosscal keeps on the client. */
export function channelFrom(a: any) {
  return {
    id: String(a?._id || a?.id || ''),
    platform: String(a?.platform || ''),
    username: String(a?.username || ''),
    name: String(a?.displayName || a?.name || a?.username || ''),
    active: a?.isActive !== false,
  };
}

/** The client's link with tracking tags for one platform, when the client has them on. */
export function withUtm(link: string, platform: string, utm: any) {
  if (!link || !utm?.enabled) return link;
  try {
    const u = new URL(link);
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', platform);
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', utm.medium || 'organic_social');
    if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', utm.campaign || 'organic_post');
    return u.toString();
  } catch {
    return link;
  }
}

/** The exact text for one platform, with its tracking link. */
export function postText(post: any, platform: string, utm: any) {
  return publishedText({ ...post, link_url: withUtm(post.link_url || '', platform, utm) }, platform);
}

/** Which of the post's channels will go out automatically, and which have to be posted by hand. */
export function targets(post: any, channels: any[]) {
  const auto: { platform: string; accountId: string }[] = [];
  const manual: string[] = [];
  for (const platform of post.platforms || []) {
    const ch = AUTO_PLATFORMS.includes(platform) ? channels.find((c) => c.platform === platform && c.active !== false) : null;
    if (ch) auto.push({ platform, accountId: ch.id }); else manual.push(platform);
  }
  return { auto, manual };
}

/**
 * Why this post can't be scheduled yet, or '' when it can. `now` is a timestamp.
 * Rules: posting on, the client's approval (when required), a date at least 2 minutes away,
 * at least one connected channel, media that suits the format.
 */
export function scheduleProblem(post: any, client: any, channels: any[], now = Date.now()) {
  if (!client.posting_enabled) return 'Turn on posting for this client first (client settings → Channels).';
  if (post.is_placeholder) return 'Placeholders can\'t be posted.';
  if (client.require_approval !== false && post.client_status !== 'approved') return 'The client needs to approve this post first.';
  if (!post.scheduled_for) return 'Give the post a date and time first.';
  if (Date.parse(post.scheduled_for) < now + 2 * 60_000) return 'The post\'s date and time have passed. Pick a time in the future.';
  const { auto } = targets(post, channels);
  if (!auto.length) return 'None of this post\'s channels are connected. Connect them in client settings → Channels.';
  const media = (post.media || []).filter((m: any) => m?.key);
  const videos = media.filter((m: any) => String(m.mime || '').startsWith('video/'));
  if (auto.some((t) => t.platform === 'instagram') && !media.length) return 'Instagram needs an image or video.';
  if (media.length > 1 && videos.length && videos.length !== media.length) return 'A carousel can\'t mix photos and videos.';
  if (post.format === 'story' && !media.length) return 'A story needs an image or video.';
  return '';
}

/** What Zernio is sent. mediaBase is where Mosscal serves files publicly (…/media/). */
export function zernioPost(post: any, client: any, channels: any[], mediaBase: string) {
  const utm = client.rules?.utm;
  const { auto } = targets(post, channels);
  const mediaItems = (post.media || []).filter((m: any) => m?.key).map((m: any) => ({
    type: String(m.mime || '').startsWith('video/') ? 'video' : 'image',
    url: `${mediaBase.replace(/\/$/, '')}/${String(m.key).split('/').map(encodeURIComponent).join('/')}`,
    ...(m.mime ? { mimeType: m.mime } : {}),
  }));
  return {
    content: postText(post, auto[0]?.platform || 'facebook', utm),
    mediaItems,
    platforms: auto.map((t) => ({
      platform: t.platform,
      accountId: t.accountId,
      customContent: postText(post, t.platform, utm),
      ...(t.platform === 'instagram' && post.format === 'story' ? { platformSpecificData: { contentType: 'story' } } : {}),
    })),
    profileId: client.zernio_profile_id,
    scheduledFor: new Date(post.scheduled_for).toISOString(),
    timezone: client.timezone || 'America/New_York',
    metadata: { mosscal_post_id: post.id },
  };
}

/** Zernio's post (from a webhook or a read) → the post's publishing fields. */
export function resultsFrom(z: any) {
  const results = (Array.isArray(z?.platforms) ? z.platforms : []).map((p: any) => ({
    platform: String(p.platform || ''),
    status: String(p.status || 'pending'),
    url: String(p.publishedUrl || p.platformPostUrl || p.url || ''),
    error: String(p.error || p.errorMessage || '').slice(0, 500),
  }));
  const raw = String(z?.status || '');
  const done = results.filter((r: any) => r.status === 'published').length;
  const failed = results.filter((r: any) => r.status === 'failed').length;
  let status = 'scheduled';
  if (raw === 'published' || (results.length && done === results.length)) status = 'posted';
  else if (raw === 'partial' || (done && failed)) status = 'partial';
  else if (raw === 'failed' || (results.length && failed === results.length)) status = 'failed';
  else if (raw === 'cancelled') status = 'failed';
  const live = results.find((r: any) => /^https?:\/\//i.test(r.url))?.url || '';
  const error = results.filter((r: any) => r.error).map((r: any) => `${r.platform}: ${r.error}`).join(' · ').slice(0, 1000);
  return { publish_status: status, publish_results: results, live_url: live, publish_error: status === 'posted' ? '' : error, posted: status === 'posted' || status === 'partial' };
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Zernio signs each webhook: lowercase hex HMAC-SHA256 of the raw body, in X-Zernio-Signature. */
export async function signatureOk(raw: string, header: string | null, secret: string) {
  if (!header || !secret) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const got = header.trim().toLowerCase().replace(/^sha256=/, '');
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i += 1) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
