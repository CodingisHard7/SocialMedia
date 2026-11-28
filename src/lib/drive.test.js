import { describe, expect, it } from 'vitest';
import { sortPicked } from './drive';

describe('sortPicked', () => {
  it('keeps photos and explains the rest', () => {
    const { ok, skipped } = sortPicked([
      { id: '1', name: 'slice.jpg', mimeType: 'image/jpeg', sizeBytes: 2e6 },
      { id: '2', name: 'menu.pdf', mimeType: 'application/pdf', sizeBytes: 1e5 },
      { id: '3', name: 'huge.png', mimeType: 'image/png', sizeBytes: 40e6 },
      { id: '4', name: 'clip.mp4', mimeType: 'video/mp4', sizeBytes: 20e6 },
    ]);
    expect(ok.map((f) => f.id)).toEqual(['1']);
    expect(skipped).toHaveLength(3);
  });
  it('allows videos when asked', () => {
    expect(sortPicked([{ id: '4', name: 'clip.mp4', mimeType: 'video/mp4', sizeBytes: 20e6 }], { videos: true }).ok).toHaveLength(1);
  });
});
