/**
 * Posting: the same rules the server uses (supabase/functions/_shared/postingShape.ts), for the app's
 * buttons and the ready-to-post panel. The server checks again before anything goes out.
 */
export const AUTO_PLATFORMS = ['instagram', 'facebook', 'linkedin'];

export function withUtm(link, platform, utm) {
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

/** The exact text to post on one platform: its caption, the tracking link (not on Instagram), hashtags. */
export function postText(post, platform, utm) {
  const own = !post.same_caption && String(post.caption_overrides?.[platform] || '').trim();
  const caption = (own || post.caption || '').trim();
  const link = post.link_url && platform !== 'instagram' ? withUtm(post.link_url, platform, utm) : '';
  return [caption, link, (post.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
}

export function targets(post, channels = []) {
  const auto = []; const manual = [];
  for (const platform of post.platforms || []) {
    const ch = AUTO_PLATFORMS.includes(platform) ? channels.find((c) => c.platform === platform && c.active !== false) : null;
    if (ch) auto.push({ platform, channel: ch }); else manual.push(platform);
  }
  return { auto, manual };
}

/** Why "Schedule" is off, or '' when it can be pressed. */
export function scheduleProblem({ post, client, dirty = false, now = Date.now() }) {
  if (dirty) return 'Save your changes first.';
  if (!client?.posting_enabled) return 'Turn on posting for this client in client settings → Channels.';
  if (post.is_placeholder) return 'Placeholders can\'t be posted.';
  if (client.require_approval !== false && post.client_status !== 'approved') return 'Waiting for the client to approve it.';
  if (!post.scheduled_for) return 'Give the post a date and time first.';
  if (Date.parse(post.scheduled_for) < now + 2 * 60_000) return 'Its date and time have passed. Pick a time in the future.';
  const { auto } = targets(post, client.channels);
  if (!auto.length) return 'None of this post\'s channels are connected yet (client settings → Channels).';
  const media = (post.media || []).filter((m) => m?.key);
  const videos = media.filter((m) => String(m.mime || '').startsWith('video/'));
  if (auto.some((t) => t.platform === 'instagram') && !media.length) return 'Instagram needs an image or video.';
  if (media.length > 1 && videos.length && videos.length !== media.length) return 'A carousel can\'t mix photos and videos.';
  return '';
}

/** Where a post stands on the publishing side, for badges and the Posting section. */
export function publishState(post) {
  switch (post?.publish_status) {
    case 'scheduled': return { key: 'scheduled', label: 'Scheduled' };
    case 'posted': return { key: 'posted', label: 'Posted' };
    case 'partial': return { key: 'partial', label: 'Partly posted' };
    case 'failed': return { key: 'failed', label: 'Didn\'t post' };
    default: return { key: 'draft', label: 'Not posted' };
  }
}
