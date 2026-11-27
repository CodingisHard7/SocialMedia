import { describe, expect, it } from 'vitest';
import { planFeatures, trialDaysLeft } from './plans';

describe('trialDaysLeft', () => {
  const now = Date.parse('2026-11-27T12:00:00Z');
  it('rounds partial days up', () => expect(trialDaysLeft('2026-11-28T00:00:00Z', now)).toBe(1));
  it('never goes below zero', () => expect(trialDaysLeft('2026-11-01T00:00:00Z', now)).toBe(0));
  it('treats a missing date as ended', () => expect(trialDaysLeft(null, now)).toBe(0));
});

describe('planFeatures', () => {
  it('describes client count, credits and storage', () => {
    const lines = planFeatures({ max_clients: 3, monthly_ai_credits: 300, storage_gb: 25 });
    expect(lines.slice(0, 3)).toEqual(['Up to 3 clients', '300 AI credits a month', '25 GB media storage']);
  });
  it('uses the singular for one client', () => {
    expect(planFeatures({ max_clients: 1, monthly_ai_credits: 50, storage_gb: 2 })[0]).toBe('Up to 1 client');
  });
});
