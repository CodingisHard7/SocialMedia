import { describe, expect, it } from 'vitest';
import { displayUrl, normalizeUrl } from './url';

describe('normalizeUrl', () => {
  it('adds https:// when missing', () => expect(normalizeUrl('joespizza.com')).toBe('https://joespizza.com'));
  it('keeps www and paths', () => expect(normalizeUrl('www.joespizza.com/menu')).toBe('https://www.joespizza.com/menu'));
  it('keeps an existing http link', () => expect(normalizeUrl('http://joespizza.com')).toBe('http://joespizza.com'));
  it('accepts any ending', () => expect(normalizeUrl('shop.co.uk')).toBe('https://shop.co.uk'));
  it('allows empty', () => expect(normalizeUrl('  ')).toBe(''));
  it('rejects a name without an ending', () => expect(() => normalizeUrl('joespizza')).toThrow(/web address/));
  it('rejects spaces in the name', () => expect(() => normalizeUrl('joes pizza.com')).toThrow(/web address/));
});

describe('displayUrl', () => {
  it('shows the short form', () => expect(displayUrl('https://www.joespizza.com/menu')).toBe('joespizza.com/menu'));
});
