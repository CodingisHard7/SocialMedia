import { adminClient } from '../_shared/auth.ts';
import { json } from '../_shared/http.ts';
import { isPostingSlotPrice, planForPrice } from '../_shared/paddle.ts';

const encoder = new TextEncoder();

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i += 1) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifySignature(rawBody: string, header: string, secret: string) {
  const parts = header.split(';').map((part) => part.split('='));
  const timestamp = parts.find(([key]) => key === 'ts')?.[1] || '';
  const signatures = parts.filter(([key]) => key === 'h1').map(([, value]) => value);
  if (!timestamp || !signatures.length || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = await hmacHex(secret, `${timestamp}:${rawBody}`);
  return signatures.some((signature) => safeEqual(signature, expected));
}

// deno-lint-ignore no-explicit-any
type PaddleData = any;

async function findUserId(data: PaddleData): Promise<string | null> {
  const db = adminClient();
  if (data?.custom_data?.user_id) return data.custom_data.user_id;
  if (data?.id?.startsWith?.('sub_')) {
    const { data: bySub } = await db.from('billing_accounts').select('user_id').eq('paddle_subscription_id', data.id).maybeSingle();
    if (bySub?.user_id) return bySub.user_id;
  }
  const customerId = data?.customer_id || (data?.id?.startsWith?.('ctm_') ? data.id : null);
  if (customerId) {
    const { data: account } = await db.from('billing_accounts').select('user_id').eq('paddle_customer_id', customerId).maybeSingle();
    if (account?.user_id) return account.user_id;
  }
  if (data?.email) {
    const { data: profile } = await db.from('profiles').select('id').ilike('email', data.email).maybeSingle();
    return profile?.id || null;
  }
  return null;
}

/** A subscription carries one plan item and, optionally, a posting-slot item with a quantity. */
function readItems(items: PaddleData[] = []) {
  let planId: string | null = null;
  let planPriceId: string | null = null;
  let postingSlots = 0;
  for (const item of items) {
    const priceId = item?.price?.id || item?.price_id || null;
    const plan = planForPrice(priceId);
    if (plan) { planId = plan; planPriceId = priceId; }
    else if (isPostingSlotPrice(priceId)) postingSlots += Number(item?.quantity || 0);
  }
  return { planId, planPriceId, postingSlots };
}

async function processEvent(event: PaddleData) {
  const db = adminClient();
  const data = event.data || {};
  const userId = await findUserId(data);

  if (event.event_type === 'customer.created' || event.event_type === 'customer.updated') {
    if (userId) await db.from('billing_accounts').update({ paddle_customer_id: data.id }).eq('user_id', userId);
    return;
  }

  if (event.event_type.startsWith('subscription.')) {
    if (!userId) throw new Error('Unable to match Paddle subscription to an app user');
    const { planId, planPriceId, postingSlots } = readItems(data.items);
    if (!planId) throw new Error('Subscription has no known plan price');
    const live = ['active', 'trialing', 'past_due'].includes(data.status);
    const { error } = await db.from('billing_accounts').update({
      paddle_customer_id: data.customer_id,
      paddle_subscription_id: data.id,
      plan_id: planId,
      plan_price_id: planPriceId,
      subscription_status: data.status,
      posting_slots: live ? postingSlots : 0,
      current_period_starts_at: data.current_billing_period?.starts_at || null,
      current_period_ends_at: data.current_billing_period?.ends_at || null,
      scheduled_cancel_at: data.scheduled_change?.action === 'cancel' ? data.scheduled_change.effective_at : null,
    }).eq('user_id', userId);
    if (error) throw error;

    // Fewer slots than posting clients: keep the longest-standing ones, turn the rest off.
    {
      const { data: posting } = await db.from('clients').select('id').eq('user_id', userId)
        .eq('posting_enabled', true).is('archived_at', null).order('updated_at', { ascending: true });
      const extra = (posting || []).slice(live ? postingSlots : 0).map((row) => row.id);
      if (extra.length) await db.from('clients').update({ posting_enabled: false }).in('id', extra);
    }
    return;
  }

  // Each paid plan invoice adds that plan's monthly AI credits (once per transaction).
  if (event.event_type === 'transaction.completed' && data.subscription_id) {
    const { planId } = readItems(data.items);
    if (!planId) return;
    if (!userId) throw new Error('Unable to match Paddle transaction to an app user');
    const { data: plan, error: planError } = await db.from('plans').select('monthly_ai_credits').eq('id', planId).single();
    if (planError) throw planError;
    const { error } = await db.rpc('grant_ai_credits', {
      target_user_id: userId, credit_amount: plan.monthly_ai_credits, credit_reason: 'subscription_payment', credit_source_id: data.id,
    });
    if (error) throw error;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const rawBody = await req.text();
  const signature = req.headers.get('paddle-signature') || '';
  const secret = Deno.env.get('PADDLE_WEBHOOK_SECRET') || '';
  if (!rawBody || !signature || !secret) return json({ error: 'Missing webhook signature or configuration' }, 400);
  try {
    if (!(await verifySignature(rawBody, signature, secret))) throw new Error('Invalid Paddle signature');
    const event = JSON.parse(rawBody);
    const db = adminClient();
    const { error: eventError } = await db.from('paddle_webhook_events').insert({ event_id: event.event_id, event_type: event.event_type, occurred_at: event.occurred_at || null });
    if (eventError?.code === '23505') return json({ received: true, duplicate: true });
    if (eventError) throw eventError;
    try { await processEvent(event); }
    catch (processingError) { await db.from('paddle_webhook_events').delete().eq('event_id', event.event_id); throw processingError; }
    return json({ received: true });
  } catch (error) {
    console.error('Paddle webhook error', error);
    return json({ error: 'Webhook processing failed' }, 500);
  }
});
