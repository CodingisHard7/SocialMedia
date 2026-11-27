/**
 * What the app may write to a post (pure, tested). Ported from Mike's postShape.js,
 * with one main caption plus optional per-platform captions.
 */
import { CAPTION_LIMIT, FORMATS, PLATFORMS, VIDEO_FORMATS } from './constants';
import { hashtag } from './rules';

const s = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export const parseHashtags = (value) => {
  const list = Array.isArray(value) ? value : String(value || '').split(/[\s,]+/);
  return [...new Set(list.map(hashtag).filter(Boolean))].slice(0, 30);
};

export function cleanPost(input = {}) {
  const i = input && typeof input === 'object' ? input : {};
  const out = {};
  if ('scheduled_for' in i) {
    const d = i.scheduled_for ? new Date(i.scheduled_for) : null;
    if (d && Number.isNaN(d.getTime())) throw new Error('That date and time is not valid.');
    out.scheduled_for = d ? d.toISOString() : null;
  }
  if ('post_type' in i) out.post_type = s(i.post_type, 60);
  if ('format' in i) {
    if (!FORMATS.includes(i.format)) throw new Error('Unknown format.');
    out.format = i.format;
  }
  if ('platforms' in i) out.platforms = [...new Set((i.platforms || []).map((p) => String(p).toLowerCase()))].filter((p) => PLATFORMS.includes(p));
  for (const [k, max] of [['topic', 200], ['headline', 200], ['caption', 5000], ['visual_notes', 1000], ['notes', 4000]]) {
    if (k in i) out[k] = s(i[k], max);
  }
  if ('same_caption' in i) out.same_caption = Boolean(i.same_caption);
  if ('caption_overrides' in i) {
    const o = i.caption_overrides && typeof i.caption_overrides === 'object' ? i.caption_overrides : {};
    out.caption_overrides = Object.fromEntries(PLATFORMS.map((p) => [p, s(o[p], 5000)]).filter(([, v]) => v));
  }
  if ('is_placeholder' in i) out.is_placeholder = Boolean(i.is_placeholder);
  if ('hashtags' in i) out.hashtags = parseHashtags(i.hashtags);
  if ('link_url' in i) {
    const l = s(i.link_url, 500);
    if (l && !/^https?:\/\/[^\s]+$/i.test(l)) throw new Error('The link must start with http:// or https://');
    out.link_url = l;
  }
  return out;
}

/** The caption a platform will get. */
export function captionFor(post, platform) {
  if (!post.same_caption && post.caption_overrides?.[platform]) return post.caption_overrides[platform];
  return post.caption || '';
}

/** Readable problems with a post as it stands (shown in the editor, never blocking a save). */
export function postWarnings(post) {
  const out = [];
  const media = post.media || [];
  const videos = media.filter((m) => String(m.mime).startsWith('video/'));
  if (!post.platforms?.length) out.push('Pick at least one platform.');
  if (VIDEO_FORMATS.includes(post.format) && !videos.length && !post.is_placeholder) out.push('This format needs a video.');
  if (post.format === 'carousel' && media.length < 2 && !post.is_placeholder) out.push('A carousel needs at least 2 images.');
  if (videos.length && media.length > 1) out.push('A post can have one video or several images, not both.');
  if (post.platforms?.includes('tiktok') && !videos.length && post.format !== 'carousel' && !post.is_placeholder) out.push('TikTok needs a video or a photo carousel.');
  for (const p of post.platforms || []) {
    const text = captionFor(post, p);
    if (text.length > CAPTION_LIMIT[p]) out.push(`The ${p} caption is ${text.length - CAPTION_LIMIT[p]} characters too long.`);
  }
  return out;
}

/** Format to suggest from what's attached. */
export function formatForMedia(media, current) {
  const videos = media.filter((m) => String(m.mime).startsWith('video/'));
  if (videos.length) return VIDEO_FORMATS.includes(current) ? current : 'reel';
  if (media.length > 1) return 'carousel';
  if (media.length === 1 && current === 'carousel') return 'single_image';
  return current;
}

/**
 * Feed-balance check: two reels or videos in a row on the feed. Returns the ids of
 * the second post of each pair, in date order.
 */
export function feedBalanceIssues(posts) {
  const sorted = [...posts].filter((p) => p.scheduled_for && !p.is_placeholder).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));
  const out = [];
  for (let i = 1; i < sorted.length; i++) {
    if (VIDEO_FORMATS.includes(sorted[i - 1].format) && VIDEO_FORMATS.includes(sorted[i].format)) out.push(sorted[i].id);
  }
  return out;
}
