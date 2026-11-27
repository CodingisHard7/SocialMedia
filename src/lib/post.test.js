import { describe, expect, it } from 'vitest';
import { captionFor, cleanPost, feedBalanceIssues, formatForMedia, parseHashtags, postWarnings } from './post';

const img = { key: 'a', mime: 'image/png' };
const vid = { key: 'v', mime: 'video/mp4' };

describe('cleanPost', () => {
  it('adds https to a bare link', () => expect(cleanPost({ link_url: 'example.com/menu' }).link_url).toBe('https://example.com/menu'));
  it('keeps only known platforms', () => expect(cleanPost({ platforms: ['tiktok', 'orkut'] }).platforms).toEqual(['tiktok']));
  it('drops empty caption overrides', () => expect(cleanPost({ caption_overrides: { linkedin: ' Hi ', tiktok: '' } }).caption_overrides).toEqual({ linkedin: 'Hi' }));
  it('normalises hashtags', () => expect(parseHashtags('#a b, ##c a')).toEqual(['#a', '#b', '#c']));
});

describe('captionFor', () => {
  const post = { caption: 'Main', same_caption: false, caption_overrides: { linkedin: 'Pro version' } };
  it('uses the override', () => expect(captionFor(post, 'linkedin')).toBe('Pro version'));
  it('falls back to the main caption', () => expect(captionFor(post, 'instagram')).toBe('Main'));
  it('ignores overrides when captions are shared', () => expect(captionFor({ ...post, same_caption: true }, 'linkedin')).toBe('Main'));
});

describe('postWarnings', () => {
  it('flags a reel without a video', () => expect(postWarnings({ format: 'reel', platforms: ['instagram'], media: [img] })).toContain('This format needs a video.'));
  it('flags TikTok with a single image', () => expect(postWarnings({ format: 'single_image', platforms: ['tiktok'], media: [img] })).toContain('TikTok needs a video or a photo carousel.'));
  it('flags a long Instagram caption', () => {
    expect(postWarnings({ format: 'single_image', platforms: ['instagram'], media: [img], caption: 'x'.repeat(2210), same_caption: true })[0]).toMatch(/10 characters too long/);
  });
  it('is quiet for a good post', () => expect(postWarnings({ format: 'reel', platforms: ['instagram', 'tiktok'], media: [vid], caption: 'Hi', same_caption: true })).toEqual([]));
});

describe('formatForMedia', () => {
  it('two images make a carousel', () => expect(formatForMedia([img, img], 'single_image')).toBe('carousel'));
  it('a video makes a reel', () => expect(formatForMedia([vid], 'single_image')).toBe('reel'));
  it('keeps a video format', () => expect(formatForMedia([vid], 'story')).toBe('story'));
});

describe('feedBalanceIssues', () => {
  it('flags two reels in a row', () => {
    const posts = [
      { id: 1, format: 'reel', scheduled_for: '2026-12-01T10:00:00Z' },
      { id: 2, format: 'reel', scheduled_for: '2026-12-03T10:00:00Z' },
      { id: 3, format: 'single_image', scheduled_for: '2026-12-05T10:00:00Z' },
    ];
    expect(feedBalanceIssues(posts)).toEqual([2]);
  });
});
