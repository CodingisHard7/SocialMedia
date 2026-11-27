const environment = Deno.env.get('PADDLE_ENV') === 'production' ? 'production' : 'sandbox';
const baseUrl = environment === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
export const paddleEnvironment = environment;

export async function paddleRequest(path: string, init: RequestInit = {}) {
  const apiKey = Deno.env.get('PADDLE_API_KEY');
  if (!apiKey) throw new Error('Paddle is not configured');
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.detail || payload?.error?.code || `Paddle request failed (${response.status})`);
  return payload.data;
}

/** Paddle price ids, set as Edge Function secrets. Empty until Paddle is set up. */
export function configuredPrices() {
  return {
    starter: Deno.env.get('PADDLE_PRICE_STARTER') || '',
    growth: Deno.env.get('PADDLE_PRICE_GROWTH') || '',
    pro: Deno.env.get('PADDLE_PRICE_PRO') || '',
    posting_slot: Deno.env.get('PADDLE_PRICE_POSTING_SLOT') || '',
  };
}

export type PlanId = 'starter' | 'growth' | 'pro';

export function planForPrice(priceId: string | null | undefined): PlanId | null {
  if (!priceId) return null;
  const prices = configuredPrices();
  if (priceId === prices.starter) return 'starter';
  if (priceId === prices.growth) return 'growth';
  if (priceId === prices.pro) return 'pro';
  return null;
}

export function isPostingSlotPrice(priceId: string | null | undefined) {
  const slot = configuredPrices().posting_slot;
  return Boolean(priceId && slot && priceId === slot);
}
