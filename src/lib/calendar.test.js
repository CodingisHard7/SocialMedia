import { describe, expect, it } from 'vitest';
import { fromZonedInput, monthLabel, monthSlots, monthWeeks, shiftMonth, toZonedInput, zonedDate } from './calendar';

describe('months', () => {
  it('shifts across years', () => { expect(shiftMonth('2026-12', 1)).toBe('2027-01'); expect(shiftMonth('2026-01', -1)).toBe('2025-12'); });
  it('labels a month', () => expect(monthLabel('2026-12')).toBe('December 2026'));
  it('builds full Mon–Sun weeks', () => {
    const weeks = monthWeeks('2026-12');
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0][0].date).toBe('2026-11-30');
    expect(weeks.flat().filter((d) => d.inMonth)).toHaveLength(31);
  });
});

describe('time zones', () => {
  it('round-trips a New York time in winter', () => {
    const iso = fromZonedInput('2026-12-07T10:00', 'America/New_York');
    expect(iso).toBe('2026-12-07T15:00:00.000Z');
    expect(toZonedInput(iso, 'America/New_York')).toBe('2026-12-07T10:00');
  });
  it('handles summer time', () => expect(fromZonedInput('2026-07-06T10:00', 'America/New_York')).toBe('2026-07-06T14:00:00.000Z'));
  it('dates an instant in the zone', () => expect(zonedDate('2026-12-08T02:00:00Z', 'America/New_York')).toBe('2026-12-07'));
});

describe('monthSlots', () => {
  const rules = { posts_per_week: 2, days: ['mon', 'wed'], default_time: '10:00', timezone: 'America/New_York' };
  it('puts posts on Mondays and Wednesdays', () => {
    const slots = monthSlots('2026-12', rules);
    expect(slots.map((s) => s.date)).toEqual(['2026-12-02', '2026-12-07', '2026-12-09', '2026-12-14', '2026-12-16', '2026-12-21', '2026-12-23', '2026-12-28', '2026-12-30']);
    expect(slots[0].at).toBe('2026-12-02T15:00:00.000Z');
  });
  it('doubles up 3 hours later when there are more posts than days', () => {
    const slots = monthSlots('2026-12', { ...rules, posts_per_week: 3, days: ['mon'] });
    expect(slots.filter((s) => s.date === '2026-12-07').map((s) => s.at)).toEqual([
      '2026-12-07T15:00:00.000Z', '2026-12-07T18:00:00.000Z', '2026-12-07T21:00:00.000Z',
    ]);
  });
  it('returns nothing without days', () => expect(monthSlots('2026-12', { ...rules, days: [] })).toEqual([]));
});
