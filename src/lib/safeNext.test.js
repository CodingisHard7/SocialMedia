import { describe, expect, it } from 'vitest';
import { safeNext } from './safeNext';

describe('safeNext', () => {
  it('keeps same-site paths', () => expect(safeNext('/plans')).toBe('/plans'));
  it('rejects other sites', () => expect(safeNext('https://evil.example')).toBe('/clients'));
  it('rejects protocol-relative links', () => expect(safeNext('//evil.example')).toBe('/clients'));
  it('falls back when empty', () => expect(safeNext(null, '/settings')).toBe('/settings'));
});
