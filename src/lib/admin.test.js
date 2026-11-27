import { describe, expect, it } from 'vitest';
import { accessLabel, ago, compact, money, totals } from './admin';

describe('admin formatting', () => {
  it('formats money', () => {
    expect(money(0)).toBe('$0');
    expect(money(0.0042)).toBe('$0.0042');
    expect(money(1.5)).toBe('$1.50');
  });
  it('compacts token counts', () => {
    expect(compact(950)).toBe('950');
    expect(compact(12_400)).toBe('12.4k');
    expect(compact(2_000_000)).toBe('2M');
  });
  it('says how long ago', () => {
    const now = Date.parse('2026-11-27T12:00:00Z');
    expect(ago(null, now)).toBe('Never');
    expect(ago('2026-11-27T11:30:00Z', now)).toBe('30m ago');
    expect(ago('2026-11-25T12:00:00Z', now)).toBe('2d ago');
  });
  it('labels access', () => {
    expect(accessLabel({ role: 'admin' })).toBe('Admin');
    expect(accessLabel({ admin_unlimited: true })).toBe('Unlimited (tester)');
    expect(accessLabel({ plan_id: 'trial', is_active: false })).toBe('Trial ended');
  });
  it('totals usage', () => {
    expect(totals([{ ai_calls: 2, credits_used: 4, managed_cost_usd: '0.01' }, { ai_calls: 1, credits_used: 1, managed_cost_usd: 0.02 }]))
      .toEqual({ users: 2, calls: 3, credits: 5, cost: 0.03 });
  });
});
