import { describe, expect, it } from 'vitest';
import { checkUpload, cleanFileName, isMediaKey, mediaKey } from './media.js';

const U = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const R = '33333333-3333-4333-8333-333333333333';

describe('checkUpload', () => {
  it('accepts a JPG under the limit', () => expect(checkUpload('image/jpeg', 1000).ext).toBe('jpg'));
  it('accepts an MP4 video', () => expect(checkUpload('video/mp4', 50 * 1048576).isVideo).toBe(true));
  it('rejects other types', () => expect(() => checkUpload('application/pdf', 100)).toThrow(/Only PNG/));
  it('accepts fonts up to 5 MB', () => {
    expect(checkUpload('font/woff2', 1000)).toMatchObject({ ext: 'woff2', isFont: true });
    expect(() => checkUpload('font/ttf', 6 * 1048576)).toThrow(/5 MB/);
  });
  it('rejects large images', () => expect(() => checkUpload('image/png', 16 * 1048576)).toThrow(/15 MB/));
  it('rejects videos over 100 MB', () => expect(() => checkUpload('video/mp4', 101 * 1048576)).toThrow(/100 MB/));
  it('rejects empty files', () => expect(() => checkUpload('image/png', 0)).toThrow(/empty/));
});

describe('keys', () => {
  it('builds a key scoped to user and client', () => expect(mediaKey(U, C, 'png', R)).toBe(`u/${U}/c/${C}/${R}.png`));
  it('recognises its own keys', () => expect(isMediaKey(`u/${U}/c/${C}/${R}.mp4`)).toBe(true));
  it('recognises font keys', () => expect(isMediaKey(`u/${U}/c/${C}/${R}.woff2`)).toBe(true));
  it('rejects path tricks', () => expect(isMediaKey(`u/${U}/../${R}.png`)).toBe(false));
  it('refuses bad owners', () => expect(() => mediaKey('x', C, 'png')).toThrow());
});

describe('cleanFileName', () => {
  it('drops unsafe characters', () => expect(cleanFileName('a/b<c>.png')).toBe('abc.png'));
  it('has a fallback', () => expect(cleanFileName('')).toBe('file'));
});
