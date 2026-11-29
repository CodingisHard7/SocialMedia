import { describe, expect, it } from 'vitest';
import { postText, publishState, scheduleProblem, targets, withUtm } from './posting';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const client = { posting_enabled: true, require_approval: true, channels: [{ id: 'ig', platform: 'instagram' }, { id: 'tt', platform: 'tiktok' }], rules: {} };
const post = { client_status: 'approved', scheduled_for: '2026-12-04T15:00:00Z', platforms: ['instagram', 'tiktok'], media: [{ key: 'a', mime: 'image/png' }],
  caption: 'Hi', same_caption: true, hashtags: ['#a'], link_url: 'https://joes.com' };

describe('posting', () => {
  it('adds tracking tags', () => expect(withUtm('https://joes.com/', 'facebook', { enabled: true, medium: 'm', campaign: 'c' })).toBe('https://joes.com/?utm_source=facebook&utm_medium=m&utm_campaign=c'));
  it('builds the text per platform', () => {
    expect(postText(post, 'instagram', {})).toBe('Hi\n\n#a');
    expect(postText(post, 'facebook', {})).toBe('Hi\n\nhttps://joes.com\n\n#a');
  });
  it('TikTok is always by hand for now', () => {
    const t = targets(post, client.channels);
    expect(t.auto.map((x) => x.platform)).toEqual(['instagram']);
    expect(t.manual).toEqual(['tiktok']);
  });
  it('explains why it can\'t be scheduled', () => {
    expect(scheduleProblem({ post, client, now: NOW })).toBe('');
    expect(scheduleProblem({ post, client, dirty: true, now: NOW })).toMatch(/Save/);
    expect(scheduleProblem({ post: { ...post, client_status: 'awaiting_review' }, client, now: NOW })).toMatch(/approve/);
    expect(scheduleProblem({ post: { ...post, client_status: 'awaiting_review' }, client: { ...client, require_approval: false }, now: NOW })).toBe('');
    expect(scheduleProblem({ post, client: { ...client, posting_enabled: false }, now: NOW })).toMatch(/Turn on/);
    expect(scheduleProblem({ post, client: { ...client, channels: [] }, now: NOW })).toMatch(/connected/);
  });
  it('labels', () => expect(publishState({ publish_status: 'partial' }).label).toBe('Partly posted'));
});
