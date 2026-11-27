/**
 * A client's posting rules: shape + cleaning (pure, tested).
 * Ported from Mike's settingsShape.js. Anything unknown is dropped and anything
 * missing falls back to DEFAULTS, so the calendar always reads a complete object.
 */
import { DAYS, FORMATS, PLATFORMS } from './constants';

export const CAPTION_LENGTHS = ['short', 'medium', 'long'];

export const DEFAULTS = Object.freeze({
  posts_per_week: 2,
  days: ['mon', 'wed'],
  default_time: '10:00',
  timezone: 'America/New_York',
  platforms: ['instagram', 'facebook'],
  platform_overrides: [],          // [{ post_type, platforms[] }]
  content_mix: [],                 // [{ label, percent }]
  formats: ['single_image', 'carousel', 'reel'],
  max_reels_per_month: 3,
  feed_balance: true,              // no two graphics or two reels side by side
  caption: { length: 'medium', tone: '', cta_style: '', emoji: true },
  hashtags: { always: [], banned: [], max_per_post: 5 },
  recurring: [],                   // [{ label, when }]
  avoid: '',
  client_contacts: [],             // [{ name, email }]
  utm: { enabled: false, medium: 'organic_social', campaign: 'organic_post' },
  notes: '',
});

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, min, max, dflt) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const pickList = (v, allowed) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x).toLowerCase()))].filter((x) => allowed.includes(x));
const strList = (v, max = 50) => [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n,]/) : [])
  .map((x) => str(String(x), 120)).filter(Boolean))].slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const hashtag = (t) => { const s = str(String(t ?? ''), 80).replace(/^#+/, '').replace(/\s+/g, ''); return s ? `#${s}` : ''; };

export function validTimezone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return Boolean(tz); } catch { return false; }
}

export function normalizeRules(input = {}) {
  const i = input && typeof input === 'object' ? input : {};
  const d = DEFAULTS;
  const cap = i.caption || {};
  const tags = i.hashtags || {};
  const time = str(i.default_time, 5);
  const tz = str(i.timezone, 64);
  return {
    posts_per_week: int(i.posts_per_week, 0, 21, d.posts_per_week),
    days: 'days' in i ? pickList(i.days, DAYS).sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b)) : [...d.days],
    default_time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : d.default_time,
    timezone: tz && validTimezone(tz) ? tz : d.timezone,
    platforms: 'platforms' in i ? pickList(i.platforms, PLATFORMS) : [...d.platforms],
    platform_overrides: (Array.isArray(i.platform_overrides) ? i.platform_overrides : [])
      .map((o) => ({ post_type: str(o?.post_type, 60), platforms: pickList(o?.platforms, PLATFORMS) }))
      .filter((o) => o.post_type && o.platforms.length).slice(0, 20),
    content_mix: (Array.isArray(i.content_mix) ? i.content_mix : [])
      .map((m) => ({ label: str(m?.label, 60), percent: int(m?.percent, 0, 100, 0) }))
      .filter((m) => m.label).slice(0, 12),
    formats: 'formats' in i ? pickList(i.formats, FORMATS) : [...d.formats],
    max_reels_per_month: int(i.max_reels_per_month, 0, 31, d.max_reels_per_month),
    feed_balance: i.feed_balance === undefined ? d.feed_balance : Boolean(i.feed_balance),
    caption: {
      length: CAPTION_LENGTHS.includes(cap.length) ? cap.length : d.caption.length,
      tone: str(cap.tone, 300),
      cta_style: str(cap.cta_style, 300),
      emoji: cap.emoji === undefined ? d.caption.emoji : Boolean(cap.emoji),
    },
    hashtags: {
      always: [...new Set(strList(tags.always).map(hashtag).filter(Boolean))],
      banned: [...new Set(strList(tags.banned).map(hashtag).filter(Boolean))],
      max_per_post: int(tags.max_per_post, 0, 30, d.hashtags.max_per_post),
    },
    recurring: (Array.isArray(i.recurring) ? i.recurring : [])
      .map((r) => ({ label: str(r?.label, 120), when: str(r?.when, 120) }))
      .filter((r) => r.label).slice(0, 30),
    avoid: str(i.avoid, 2000),
    client_contacts: (Array.isArray(i.client_contacts) ? i.client_contacts : [])
      .map((c) => ({ name: str(c?.name, 120), email: str(c?.email, 200).toLowerCase() }))
      .filter((c) => c.name || EMAIL.test(c.email))
      .map((c) => ({ ...c, email: EMAIL.test(c.email) ? c.email : '' })).slice(0, 20),
    utm: {
      enabled: Boolean(i.utm?.enabled),
      medium: str(i.utm?.medium, 60) || d.utm.medium,
      campaign: str(i.utm?.campaign, 60) || d.utm.campaign,
    },
    notes: str(i.notes, 4000),
  };
}

/** Problems shown as warnings (settings still save). */
export function rulesWarnings(r) {
  const out = [];
  if (r.posts_per_week > 0 && r.days.length === 0) out.push('Pick at least one posting day.');
  if (r.days.length && r.posts_per_week > r.days.length * 3) out.push('That is more than three posts a day on the chosen days.');
  if (!r.platforms.length) out.push('No platforms selected.');
  if (!r.formats.length) out.push('No formats selected.');
  const mix = r.content_mix.reduce((n, m) => n + m.percent, 0);
  if (r.content_mix.length && mix !== 100) out.push(`Content mix adds up to ${mix}%, not 100%.`);
  return out;
}

/** Platforms for a post type: the matching override, else the defaults. */
export function platformsFor(postType, rules) {
  const t = String(postType || '').trim().toLowerCase();
  const o = (rules.platform_overrides || []).find((x) => x.post_type.trim().toLowerCase() === t);
  return [...(o?.platforms?.length ? o.platforms : rules.platforms || [])];
}
