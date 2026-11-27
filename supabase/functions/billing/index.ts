import { adminClient, authenticatedContext } from '../_shared/auth.ts';
import { handleOptions, json } from '../_shared/http.ts';
import { configuredPrices, paddleEnvironment, paddleRequest } from '../_shared/paddle.ts';

Deno.serve(async (req) => {
  const options = handleOptions(req); if (options) return options;
  try {
    const { user, userClient } = await authenticatedContext(req);

    if (req.method === 'GET') {
      const [{ data: entitlement, error }, { data: plans, error: plansError }] = await Promise.all([
        userClient.rpc('current_entitlement'),
        userClient.from('plans').select('*').order('sort_order'),
      ]);
      if (error) throw error;
      if (plansError) throw plansError;
      return json({
        ...entitlement,
        plans,
        paddle: { environment: paddleEnvironment, prices: configuredPrices(), client_token: Deno.env.get('PADDLE_CLIENT_TOKEN') || '' },
      });
    }

    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    const body = await req.json().catch(() => ({}));

    if (body.action === 'portal-session') {
      const { data: account, error } = await adminClient().from('billing_accounts')
        .select('paddle_customer_id, paddle_subscription_id').eq('user_id', user.id).single();
      if (error) throw error;
      if (!account.paddle_customer_id) return json({ error: 'No billing account exists yet' }, 400);
      const session = await paddleRequest(`/customers/${encodeURIComponent(account.paddle_customer_id)}/portal-sessions`, {
        method: 'POST',
        body: JSON.stringify({ subscription_ids: account.paddle_subscription_id ? [account.paddle_subscription_id] : [] }),
      });
      return json({ url: session.urls.general.overview });
    }

    return json({ error: 'Unsupported action' }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    return json({ error: message }, message === 'Unauthorized' ? 401 : 400);
  }
});
