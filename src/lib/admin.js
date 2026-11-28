/** Number formatting for the Admin page. */
export const DEFAULT_PRICES = {
  openai: { model: 'gpt-5-mini', input: 0.25, output: 2 },
  anthropic: { model: 'claude-sonnet-4-5', input: 3, output: 15 },
  google: { model: 'gemini-2.5-flash', input: 0.3, output: 2.5 },
};

export const FEATURE_LABEL = { plan_month: 'Plan month', write_post: 'Write post', design: 'Design a post', design_edit: 'Chat edit', design_manual: 'Hand edit', design_carousel: 'Design a carousel', style_guide: 'Style guide', style_fonts: 'Style guide fonts', admin_test: 'Admin test' };

export const DESIGN_DEFAULTS = { openai: { model: 'gpt-5.5', image: 'gpt-image-2' }, anthropic: { model: 'claude-sonnet-4-5', image: '' }, google: { model: 'gemini-2.5-pro', image: 'gemini-2.5-flash-image' } };

export function money(value) {
  const n = Number(value) || 0;
  if (n === 0) return '$0';
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function compact(value) {
  const n = Number(value) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

export function ago(iso, now = Date.now()) {
  if (!iso) return 'Never';
  const mins = Math.round((now - Date.parse(iso)) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function accessLabel(u) {
  if (u.role === 'admin') return 'Admin';
  if (u.admin_unlimited) return 'Unlimited (tester)';
  if (u.plan_id === 'trial') return u.is_active ? 'Trial' : 'Trial ended';
  return u.is_active ? u.plan_id : `${u.plan_id} (inactive)`;
}

export function totals(users) {
  return users.reduce((t, u) => ({
    users: t.users + 1,
    calls: t.calls + Number(u.ai_calls || 0),
    credits: t.credits + Number(u.credits_used || 0),
    cost: t.cost + Number(u.managed_cost_usd || 0),
  }), { users: 0, calls: 0, credits: 0, cost: 0 });
}
