-- Phase 2a: AI settings (managed or bring-your-own key), credit spending, usage log.

-- Which AI powers a user's account. 'managed' = Mosscal's key, paid with credits.
-- Any other provider = the user's own key (encrypted by the ai-settings function), no credits used.
create table public.ai_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'managed' check (provider in ('managed', 'openai', 'anthropic', 'google')),
  model text,
  credential_ciphertext text,
  credential_iv text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ai_settings_set_updated_at before update on public.ai_settings for each row execute procedure public.set_updated_at();
alter table public.ai_settings enable row level security;
-- Only the Edge Functions (service role) read or write this table; the key never reaches the browser.
revoke all on public.ai_settings from anon, authenticated;

-- One row per AI call, for cost tracking and the user's history.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  feature text not null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  credits integer not null default 0,
  ok boolean not null default true,
  created_at timestamptz not null default now()
);
create index ai_usage_user_idx on public.ai_usage(user_id, created_at desc);
create index ai_usage_client_idx on public.ai_usage(client_id);
alter table public.ai_usage enable row level security;
create policy ai_usage_select_own on public.ai_usage for select to authenticated using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.ai_usage from anon, authenticated;

-- Take credits before an AI call. Returns false when the balance is too low.
-- Admins never pay. Each spend is recorded in the credit ledger.
create or replace function public.spend_ai_credits(target_user_id uuid, credit_amount integer, spend_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare account public.billing_accounts;
begin
  if credit_amount < 0 then raise exception 'Credit amount cannot be negative'; end if;
  select * into account from public.billing_accounts where user_id = target_user_id for update;
  if not found then return false; end if;
  if account.admin_unlimited or credit_amount = 0 then return true; end if;
  if account.ai_credit_balance < credit_amount then return false; end if;
  update public.billing_accounts set ai_credit_balance = ai_credit_balance - credit_amount where user_id = target_user_id;
  insert into public.credit_ledger (user_id, amount, reason, note) values (target_user_id, -credit_amount, 'usage', left(spend_note, 200));
  return true;
end;
$$;

-- Give credits back when an AI call fails.
create or replace function public.refund_ai_credits(target_user_id uuid, credit_amount integer, refund_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if credit_amount <= 0 then return; end if;
  if exists (select 1 from public.billing_accounts where user_id = target_user_id and admin_unlimited) then return; end if;
  update public.billing_accounts set ai_credit_balance = ai_credit_balance + credit_amount where user_id = target_user_id;
  insert into public.credit_ledger (user_id, amount, reason, note) values (target_user_id, credit_amount, 'admin_adjustment', left('Refund: ' || refund_note, 200));
end;
$$;

revoke all on function public.spend_ai_credits(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.refund_ai_credits(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.spend_ai_credits(uuid, integer, text) to service_role;
grant execute on function public.refund_ai_credits(uuid, integer, text) to service_role;

-- Existing users get a settings row; new users get one at sign-up.
insert into public.ai_settings (user_id) select id from auth.users on conflict do nothing;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  first_user boolean;
  trial public.plans;
begin
  perform pg_catalog.pg_advisory_xact_lock(1122334455);
  select not exists (select 1 from public.user_roles where role = 'admin') into first_user;
  select * into trial from public.plans where id = 'trial';

  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  insert into public.user_roles (user_id, role)
  values (new.id, case when first_user then 'admin' else 'user' end);
  insert into public.account_settings (user_id) values (new.id);
  insert into public.ai_settings (user_id) values (new.id);
  insert into public.billing_accounts (user_id, plan_id, subscription_status, trial_ends_at, ai_credit_balance, admin_unlimited)
  values (new.id, 'trial', 'trialing', now() + make_interval(days => trial.trial_days), trial.monthly_ai_credits, first_user);
  insert into public.credit_ledger (user_id, amount, reason, source_id)
  values (new.id, trial.monthly_ai_credits, 'signup', 'signup:' || new.id::text);
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- AI-drafted posts: the planner (service role) marks them; untouched drafts can be re-planned.
grant update (drafted_by_ai) on public.posts to service_role;
