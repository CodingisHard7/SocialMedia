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

import { designVersions, editThread } from './design';
describe('design versions and chat', () => {
  const t = (m) => `2026-11-28T10:${String(m).padStart(2, '0')}:00Z`;
  const runs = [
    { id: 'd1', kind: 'design', status: 'ready', png_key: 'a', created_at: t(0) },
    { id: 'd0', kind: 'design', status: 'failed', created_at: t(1) },
    { id: 'e1', kind: 'edit', parent_id: 'd1', status: 'ready', png_key: 'b', created_at: t(2), instruction: 'smaller logo' },
    { id: 'm1', kind: 'manual', parent_id: 'e1', status: 'ready', png_key: 'c', created_at: t(3) },
    { id: 'e2', kind: 'edit', parent_id: 'm1', status: 'ready', png_key: null, created_at: t(4), instruction: 'purple', reply: 'Off-brand' },
    { id: 'd2', kind: 'design', status: 'ready', png_key: 'x', created_at: t(5) },
    { id: 'e3', kind: 'edit', parent_id: 'd2', status: 'ready', png_key: 'y', created_at: t(6), instruction: 'other design' },
    { id: 'e4', kind: 'edit', parent_id: 'm1', status: 'running', created_at: t(7), instruction: 'bigger' },
  ];
  it('numbers finished versions oldest first', () => {
    const v = designVersions(runs);
    expect(v.list.map((r) => r.id)).toEqual(['d1', 'e1', 'm1', 'd2', 'e3']);
    expect(v.number.get('m1')).toBe(3);
  });
  it('shows only the chat that belongs to the version', () => {
    expect(editThread(runs, 'm1').map((r) => r.id)).toEqual(['e1', 'm1', 'e2', 'e4']);
    expect(editThread(runs, 'e3').map((r) => r.id)).toEqual(['e3']);
    expect(editThread(runs, 'd1').map((r) => r.id)).toEqual([]);
  });
});

describe('carousel designs', () => {
  const run = { png_key: 's1', slides: [{ png_key: 's1', photo_key: 'p1' }, { png_key: 's2', photo_key: null }, { png_key: 's3', photo_key: 'p2' }] };
  it('puts every slide first and drops photos used on slides', async () => {
    const { withDesign } = await import('./design');
    const media = [{ key: 'old', design: true, mime: 'image/png' }, { key: 'p1', mime: 'image/jpeg' }, { key: 'p3', mime: 'image/jpeg' }];
    expect(withDesign(media, run).map((m) => m.key)).toEqual(['s1', 's2', 's3', 'p3']);
  });
  it('knows when a carousel is in use', async () => {
    const { designInUse, slidesOf } = await import('./design');
    expect(designInUse([{ key: 's1' }, { key: 's2' }, { key: 's3' }], run)).toBe(true);
    expect(designInUse([{ key: 's1' }], run)).toBe(false);
    expect(slidesOf({ png_key: 'x', photo_key: 'p' })).toHaveLength(1);
  });
});

describe('unsaved format', () => {
  it('asks to save when the format changed (single image → carousel)', () => {
    expect(unsavedForDesign({ format: 'single_image', media: [] }, { format: 'carousel', media: [] })).toBe(true);
  });
});

describe('changedSince', () => {
  it('lists what changed since the design was made', async () => {
    const { changedSince } = await import('./design');
    const source = { topic: 'Fold it', headline: 'FOLD', caption: 'a', visual_notes: '', post_type: 'Edu', format: 'single_image' };
    expect(changedSince(source, { ...source, caption: 'b', format: 'carousel' })).toEqual(['Caption', 'Format']);
    expect(changedSince(source, { ...source, caption: 'a ' })).toEqual([]);
    expect(changedSince(null, source)).toEqual([]);
  });
});
