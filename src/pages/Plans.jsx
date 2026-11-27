import { useEffect, useState } from 'react';
import { initializePaddle } from '@paddle/paddle-js';
import { useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, Loader2 } from 'lucide-react';
import { backend } from '@/api/backend';
import { useAuth } from '@/lib/AuthContext';
import { useEntitlement } from '@/hooks/useEntitlement';
import { ACTIVE_STATUSES, planFeatures, trialDaysLeft } from '@/lib/plans';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';

const PAID = ['starter', 'growth', 'pro'];

export default function Plans() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: status, isLoading, error } = useEntitlement();
  const [paddle, setPaddle] = useState(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    const token = status?.paddle?.client_token;
    if (!token || paddle) return;
    initializePaddle({
      token, environment: status.paddle.environment,
      eventCallback: (event) => {
        if (event.name === 'checkout.completed') {
          toast({ title: 'Payment complete', description: 'Your plan will update in a moment.' });
          setTimeout(() => queryClient.invalidateQueries({ queryKey: ['entitlement'] }), 2000);
        }
      },
    }).then((instance) => instance && setPaddle(instance));
  }, [status, paddle, queryClient]);

  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading plans" />;
  if (error) return <p className="text-sm text-destructive" role="alert">{error.message}</p>;

  const subscribed = status.plan_id !== 'trial' && ACTIVE_STATUSES.has(status.subscription_status);
  const checkoutReady = Boolean(paddle && PAID.every((id) => status.paddle.prices[id]));

  const choose = (planId) => {
    const priceId = status.paddle.prices[planId];
    if (!paddle || !priceId) {
      toast({ title: 'Checkout is not set up yet', description: 'Paddle prices still need to be added.', variant: 'destructive' });
      return;
    }
    paddle.Checkout.open({
      items: [{ priceId, quantity: 1 }],
      customer: { email: user.email },
      customData: { user_id: user.id, plan: planId },
      settings: { variant: 'one-page', allowLogout: false },
    });
  };

  const manage = async () => {
    setOpening(true);
    try { const { url } = await backend.billing.portal(); window.location.assign(url); }
    catch (err) { toast({ title: 'Could not open billing', description: err.message, variant: 'destructive' }); setOpening(false); }
  };

  const plans = status.plans.filter((p) => PAID.includes(p.id));
  const days = status.plan_id === 'trial' ? trialDaysLeft(status.trial_ends_at) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Plan & billing</h1>
        <p className="mt-1 text-sm text-muted-foreground">Plans are priced by how many clients you manage. Every plan includes every feature.</p>
      </header>

      <section aria-label="Your plan" className="flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-muted-foreground">Current plan</p>
          <p className="text-xl font-semibold">{status.plan_name}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {status.active_clients} of {status.max_clients} clients · {status.ai_credit_balance.toLocaleString()} AI credits left
            {days !== null && ` · ${days > 0 ? `${days} trial day${days === 1 ? '' : 's'} left` : 'trial ended'}`}
          </p>
          {status.scheduled_cancel_at && <p className="mt-1 text-sm text-amber-700">Ends on {new Date(status.scheduled_cancel_at).toLocaleDateString()}.</p>}
        </div>
        {status.has_billing_portal && (
          <Button variant="outline" onClick={manage} disabled={opening}>
            {opening ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <CreditCard className="mr-2 h-4 w-4" aria-hidden="true" />}
            Manage billing
          </Button>
        )}
      </section>

      {!checkoutReady && (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground" role="status">
          Checkout isn&apos;t connected yet. Plans show here, but payments start once Paddle is set up.
        </p>
      )}

      <section aria-label="Plans" className="grid gap-5 md:grid-cols-3">
        {plans.map((plan) => {
          const current = subscribed && status.plan_id === plan.id;
          return (
            <article key={plan.id} className={cn('flex flex-col rounded-xl border bg-card p-6 shadow-sm', current && 'border-2 border-primary')}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{plan.name}</h2>
                {current && <Badge>Current</Badge>}
              </div>
              <p className="mt-2 text-3xl font-semibold">{plan.max_clients}<span className="text-base font-normal text-muted-foreground"> clients</span></p>
              <p className="text-sm text-muted-foreground">Price to be announced</p>
              <ul className="mt-5 flex-1 space-y-2">
                {planFeatures(plan).map((line) => (
                  <li key={line} className="flex gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{line}</li>
                ))}
              </ul>
              <Button className="mt-6 w-full" variant={current ? 'outline' : 'default'} disabled={current}
                onClick={subscribed ? manage : () => choose(plan.id)}>
                {current ? 'Your plan' : subscribed ? 'Switch plan' : 'Choose plan'}
              </Button>
            </article>
          );
        })}
      </section>

      <section aria-label="Posting add-on" className="rounded-xl border bg-card p-6">
        <h2 className="font-semibold">Posting add-on</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Automatic publishing to Instagram, Facebook, LinkedIn and TikTok, priced per client. Without it, every post has a ready-to-post panel.
        </p>
        <p className="mt-3 text-sm">You have <strong>{status.posting_slots >= 1000 ? 'unlimited' : status.posting_slots}</strong> posting slot{status.posting_slots === 1 ? '' : 's'} ({status.posting_clients} in use).</p>
      </section>

      <p className="text-center text-xs text-muted-foreground">Need more than 12 clients? Contact us for a custom plan.</p>
    </div>
  );
}
