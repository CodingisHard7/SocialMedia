import { describe, expect, it } from 'vitest';
import { distinctVersions, logoSrc, whenLabel } from './review';

describe('review page helpers', () => {
  it('shows platform tabs only when the texts differ', () => {
    expect(distinctVersions([{ platform: 'instagram', text: 'a' }, { platform: 'facebook', text: 'a' }])).toHaveLength(1);
    expect(distinctVersions([{ platform: 'instagram', text: 'a' }, { platform: 'linkedin', text: 'b' }])).toHaveLength(2);
  });
  it('reads logos from keys or https links only', () => {
    expect(logoSrc('u/x/c/y/z.png', (k) => `/media/${k}`)).toBe('/media/u/x/c/y/z.png');
    expect(logoSrc('https://a.com/l.png', () => '')).toBe('https://a.com/l.png');
    expect(logoSrc('javascript:alert(1)', () => '')).toBeNull();
  });
  it('formats dates in the client time zone', () => {
    expect(whenLabel('2026-12-04T15:00:00Z', 'America/New_York')).toBe('Fri, Dec 4 · 10:00 AM');
    expect(whenLabel(null, 'UTC')).toBe('Date to be set');
  });
});
