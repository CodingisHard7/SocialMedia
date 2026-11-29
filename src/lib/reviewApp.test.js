import { describe, expect, it } from 'vitest';
import { byDay, dayKey, monthGrid, shiftMonth, splitPosts, startMonth, unreadCount } from './reviewApp';

const NOW = Date.parse('2026-12-10T12:00:00Z');

describe('review app', () => {
  it('splits upcoming and past, past newest first; undated posts are upcoming', () => {
    const { upcoming, past } = splitPosts([
      { id: 'a', scheduled_for: '2026-12-01T10:00:00Z' }, { id: 'b', scheduled_for: '2026-12-20T10:00:00Z' },
      { id: 'c', scheduled_for: null }, { id: 'd', scheduled_for: '2026-12-05T10:00:00Z' },
    ], NOW);
    expect(upcoming.map((p) => p.id)).toEqual(['b', 'c']);
    expect(past.map((p) => p.id)).toEqual(['d', 'a']);
  });
  it('uses the client time zone for days', () => {
    expect(dayKey('2026-12-05T03:00:00Z', 'America/New_York')).toBe('2026-12-04');
    expect(byDay([{ id: 'x', scheduled_for: '2026-12-05T03:00:00Z' }], 'America/New_York').get('2026-12-04')).toHaveLength(1);
  });
  it('builds a Sunday-first month grid', () => {
    const weeks = monthGrid('2026-12');
    expect(weeks[0].slice(0, 2)).toEqual([null, null]);
    expect(weeks[0][2]).toBe('2026-12-01');
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });
  it('moves between months across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
  it('opens on this month, or the next one with posts', () => {
    const now = new Date(NOW);
    expect(startMonth([{ scheduled_for: '2026-12-20T10:00:00Z' }], 'UTC', now)).toBe('2026-12');
    expect(startMonth([{ scheduled_for: '2027-02-02T10:00:00Z' }], 'UTC', now)).toBe('2027-02');
    expect(startMonth([], 'UTC', now)).toBe('2026-12');
  });
  it('counts unread updates', () => {
    expect(unreadCount([{ at: '2026-12-09T00:00:00Z' }, { at: '2026-12-11T00:00:00Z' }], NOW)).toBe(1);
  });
});
