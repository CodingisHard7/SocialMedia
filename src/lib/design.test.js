import { describe, expect, it } from 'vitest';
import { unsavedForDesign, withDesign } from './design';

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
