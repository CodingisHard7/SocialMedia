// Run with: deno test supabase/functions/_shared
function assertEquals(actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual); const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`Expected ${e}, got ${a}`);
}
import { cleanPlannedPost, platformsFor, stripHashtags } from './planShape.ts';

const rules = {
  platforms: ['instagram', 'facebook'], platform_overrides: [{ post_type: 'Promotional', platforms: ['facebook', 'linkedin'] }],
  formats: ['single_image', 'carousel', 'reel'], hashtags: { always: ['#pizza'], banned: ['#cheap'], max_per_post: 3 }, content_mix: [{ label: 'Educational', percent: 100 }],
};

Deno.test('strips hashtags from captions', () => assertEquals(stripHashtags('Hot pizza #yum today, order #2026'), 'Hot pizza today, order #2026'));
Deno.test('post type override picks platforms', () => assertEquals(platformsFor('promotional', rules), ['facebook', 'linkedin']));
Deno.test('rules win over the model', () => {
  const reels = { n: 0 };
  const row = cleanPlannedPost({ post_type: 'Promotional', format: 'reel', topic: 'T', caption: 'C #x', caption_linkedin: 'L', caption_tiktok: 'TT', hashtags: ['cheap', 'oven', 'dough', 'more'], link_url: 'https://evil.example' },
    { at: '2026-12-02T15:00:00.000Z' }, rules, ['https://joespizza.com'], reels);
  assertEquals(row.format, 'single_image');           // no reels left
  assertEquals(row.platforms, ['facebook', 'linkedin']);
  assertEquals(row.hashtags, ['#pizza', '#oven', '#dough']); // always first, banned dropped, max 3
  assertEquals(row.caption, 'C');
  assertEquals(row.caption_overrides, { linkedin: 'L' }); // no TikTok on this post
  assertEquals(row.same_caption, false);
  assertEquals(row.link_url, '');                      // not one of their pages
});
Deno.test('format names are not post types', () => {
  const row = cleanPlannedPost({ post_type: 'Carousel', format: 'carousel', topic: 'x', caption: 'y', hashtags: [] }, { at: 'x' }, rules, [], { n: 1 });
  assertEquals(row.post_type, 'Educational');
});
Deno.test('empty drafts become placeholders', () => {
  assertEquals(cleanPlannedPost(undefined, { at: 'x' }, rules, [], { n: 0 }).is_placeholder, true);
});
