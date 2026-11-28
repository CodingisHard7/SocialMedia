import { describe, expect, it } from 'vitest';
import { designStates, unsavedForDesign, withDesign } from './design';

describe('design helpers', () => {
  it('spots unsaved changes the design would miss', () => {
    const post = { topic: 'A', caption: 'x', media: [{ key: 'p1', mime: 'image/jpeg' }] };
    expect(unsavedForDesign(post, { ...post })).toBe(false);
    expect(unsavedForDesign(post, { ...post, topic: 'B' })).toBe(true);
    expect(unsavedForDesign(post, { ...post, media: [] })).toBe(true);
    expect(unsavedForDesign(post, { ...post, media: [{ key: 'd', mime: 'image/png', design: true }, ...post.media] })).toBe(false);
  });
  it('puts the design first and replaces an older one', () => {
    const media = [{ key: 'old', mime: 'image/png', design: true }, { key: 'p1', mime: 'image/jpeg' }];
    expect(withDesign(media, { png_key: 'new' }).map((m) => m.key)).toEqual(['new', 'p1']);
  });
});

describe('calendar design badges', () => {
  it('shows designing, then ready until the design is used', () => {
    const posts = [{ id: 'a', media: [] }, { id: 'b', media: [{ key: 'd2' }] }, { id: 'c', media: [] }];
    const runs = [{ post_id: 'a', status: 'running' }, { post_id: 'b', status: 'ready', png_key: 'd2' }, { post_id: 'c', status: 'ready', png_key: 'd3' }, { post_id: 'a', status: 'ready', png_key: 'old' }];
    expect(designStates(runs, posts)).toEqual({ a: 'running', c: 'ready' });
  });
});
