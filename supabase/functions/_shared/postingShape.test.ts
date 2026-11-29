const assertEquals = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const assert = (v: unknown, msg = 'assertion failed') => { if (!v) throw new Error(msg); };
import { channelFrom, resultsFrom, scheduleProblem, signatureOk, targets, withUtm, zernioPost } from './postingShape.ts';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const channels = [channelFrom({ _id: 'ig1', platform: 'instagram', username: 'joes', isActive: true }), channelFrom({ _id: 'fb1', platform: 'facebook', displayName: "Joe's" })];
const client = { posting_enabled: true, require_approval: true, timezone: 'America/New_York', zernio_profile_id: 'prof1', rules: { utm: { enabled: true, medium: 'organic_social', campaign: 'dec' } } };
const post = {
  id: 'p1', client_status: 'approved', is_placeholder: false, scheduled_for: '2026-12-04T15:00:00Z', format: 'single_image',
  platforms: ['instagram', 'facebook', 'tiktok'], caption: 'Hello', same_caption: true, caption_overrides: {}, hashtags: ['#pizza'],
  link_url: 'https://joes.com/menu', media: [{ key: 'u/a/c/b/1.png', mime: 'image/png' }],
};

Deno.test('tracking tags per platform', () => {
  assertEquals(withUtm('https://joes.com/menu', 'facebook', client.rules.utm), 'https://joes.com/menu?utm_source=facebook&utm_medium=organic_social&utm_campaign=dec');
  assertEquals(withUtm('https://joes.com', 'facebook', { enabled: false }), 'https://joes.com');
  assertEquals(withUtm('not a url', 'facebook', client.rules.utm), 'not a url');
});

Deno.test('connected channels go out automatically; TikTok stays manual', () => {
  const t = targets(post, channels);
  assertEquals(t.auto.map((x) => x.platform), ['instagram', 'facebook']);
  assertEquals(t.manual, ['tiktok']);
});

Deno.test('schedule rules', () => {
  assertEquals(scheduleProblem(post, client, channels, NOW), '');
  assert(scheduleProblem(post, { ...client, posting_enabled: false }, channels, NOW).includes('posting'));
  assert(scheduleProblem({ ...post, client_status: 'awaiting_review' }, client, channels, NOW).includes('approve'));
  assertEquals(scheduleProblem({ ...post, client_status: 'awaiting_review' }, { ...client, require_approval: false }, channels, NOW), '');
  assert(scheduleProblem({ ...post, scheduled_for: '2026-12-01T12:01:00Z' }, client, channels, NOW).includes('future'));
  assert(scheduleProblem(post, client, [], NOW).includes('connected'));
  assert(scheduleProblem({ ...post, media: [] }, client, channels, NOW).includes('Instagram'));
  assert(scheduleProblem({ ...post, media: [{ key: 'a', mime: 'image/png' }, { key: 'b', mime: 'video/mp4' }] }, client, channels, NOW).includes('mix'));
});

Deno.test('what Zernio is sent', () => {
  const body = zernioPost(post, client, channels, 'https://mosscal.test/media/');
  assertEquals(body.platforms.map((p: any) => [p.platform, p.accountId]), [['instagram', 'ig1'], ['facebook', 'fb1']]);
  assertEquals(body.platforms[0].customContent, 'Hello\n\n#pizza');
  assert(body.platforms[1].customContent.includes('utm_source=facebook'));
  assertEquals(body.mediaItems, [{ type: 'image', url: 'https://mosscal.test/media/u/a/c/b/1.png', mimeType: 'image/png' }]);
  assertEquals(body.scheduledFor, '2026-12-04T15:00:00.000Z');
  assertEquals(body.metadata, { mosscal_post_id: 'p1' });
  assertEquals(zernioPost({ ...post, format: 'story' }, client, channels, 'x').platforms[0].platformSpecificData, { contentType: 'story' });
});

Deno.test('results come back into the post', () => {
  const ok = resultsFrom({ status: 'published', platforms: [{ platform: 'instagram', status: 'published', publishedUrl: 'https://instagram.com/p/1' }] });
  assertEquals([ok.publish_status, ok.live_url, ok.publish_error], ['posted', 'https://instagram.com/p/1', '']);
  const mix = resultsFrom({ status: 'partial', platforms: [{ platform: 'instagram', status: 'published', platformPostUrl: 'https://i/1' }, { platform: 'facebook', status: 'failed', errorMessage: 'Token expired' }] });
  assertEquals([mix.publish_status, mix.publish_error], ['partial', 'facebook: Token expired']);
  assertEquals(resultsFrom({ status: 'failed', platforms: [{ platform: 'facebook', status: 'failed', error: 'x' }] }).publish_status, 'failed');
  assertEquals(resultsFrom({ status: 'scheduled', platforms: [{ platform: 'facebook', status: 'pending' }] }).publish_status, 'scheduled');
});

Deno.test('webhook signature', async () => {
  const body = '{"event":"post.published"}';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('s3cret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert(await signatureOk(body, sig, 's3cret'));
  assert(!(await signatureOk(body + ' ', sig, 's3cret')));
  assert(!(await signatureOk(body, null, 's3cret')));
});
