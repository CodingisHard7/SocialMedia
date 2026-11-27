export const ACTIVE_STATUSES = new Set(['active', 'trialing', 'past_due']);

export function trialDaysLeft(trialEndsAt, now = Date.now()) {
  if (!trialEndsAt) return 0;
  return Math.max(0, Math.ceil((new Date(trialEndsAt).getTime() - now) / 86_400_000));
}

/** Short feature lines for a plan card, from the plan row. */
export function planFeatures(plan) {
  return [
    `Up to ${plan.max_clients} client${plan.max_clients === 1 ? '' : 's'}`,
    `${plan.monthly_ai_credits.toLocaleString()} AI credits a month`,
    `${plan.storage_gb} GB media storage`,
    'Branded client review page',
    'Ready-to-post panel with live post links',
  ];
}
