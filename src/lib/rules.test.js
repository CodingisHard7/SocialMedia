import { describe, expect, it } from 'vitest';
import { DEFAULTS, normalizeRules, platformsFor, rulesWarnings } from './rules';
import { normalizeBrand } from './brand';

describe('normalizeRules', () => {
  it('fills defaults', () => expect(normalizeRules({})).toEqual(normalizeRules(DEFAULTS)));
  it('drops unknown platforms and formats', () => {
    const r = normalizeRules({ platforms: ['instagram', 'myspace'], formats: ['reel', 'hologram'] });
    expect(r.platforms).toEqual(['instagram']);
    expect(r.formats).toEqual(['reel']);
  });
  it('sorts days and clamps numbers', () => {
    const r = normalizeRules({ days: ['fri', 'mon'], posts_per_week: 99 });
    expect(r.days).toEqual(['mon', 'fri']);
    expect(r.posts_per_week).toBe(21);
  });
  it('cleans hashtags', () => expect(normalizeRules({ hashtags: { always: 'pizza, #Orlando food' } }).hashtags.always).toEqual(['#pizza', '#Orlandofood']));
  it('rejects a bad time zone', () => expect(normalizeRules({ timezone: 'Mars/Base' }).timezone).toBe('America/New_York'));
  it('warns about a mix that does not add up', () => {
    expect(rulesWarnings(normalizeRules({ content_mix: [{ label: 'A', percent: 40 }] }))).toContain('Content mix adds up to 40%, not 100%.');
  });
  it('uses a post type override', () => {
    const r = normalizeRules({ platforms: ['instagram'], platform_overrides: [{ post_type: 'Promo', platforms: ['facebook'] }] });
    expect(platformsFor('promo', r)).toEqual(['facebook']);
    expect(platformsFor('Other', r)).toEqual(['instagram']);
  });
});

describe('normalizeBrand', () => {
  it('keeps valid colours only', () => {
    expect(normalizeBrand({ colors: [{ name: 'Red', hex: '#ff0000' }, { hex: 'blue' }] }).colors).toEqual([{ name: 'Red', hex: '#FF0000' }]);
  });
  it('splits pillars', () => expect(normalizeBrand({ pillars: 'Tips, Team\nOffers' }).pillars).toEqual(['Tips', 'Team', 'Offers']));
});
