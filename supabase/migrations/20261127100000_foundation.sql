-- Phase 0 foundation: users, roles, account settings, plans, billing, credits, clients.
--
-- Glossary (see the plan doc):
--   user     = the freelancer who signs up and pays (auth.users + profiles)
--   account  = the user's subscription and settings (billing_accounts, account_settings)
--   client   = a business the user manages (clients); plan tiers cap how many
--   channel  = a client's social profile (later, with the Posting add-on)

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

-- What the user shows their clients: name, logo, colour, reply-to email.
create table public.account_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  business_name text not null default '',
  logo_url text not null default '',
  brand_color text not null default '' check (brand_color = '' or brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  reply_to_email text not null default '',
  timezone text not null default 'America/New_York',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Plans and billing
-- ---------------------------------------------------------------------------
-- One row per plan. Limits live here so they can change without code changes.
create table public.plans (
  id text primary key check (id in ('trial', 'starter', 'growth', 'pro', 'custom')),
  name text not null,
  max_clients integer not null check (max_clients >= 0),
  monthly_ai_credits integer not null check (monthly_ai_credits >= 0),
  storage_gb integer not null check (storage_gb >= 0),
  trial_days integer not null default 0 check (trial_days >= 0),
  sort_order integer not null default 0
);

-- Credit amounts are placeholders until AI cost per credit is measured.
insert into public.plans (id, name, max_clients, monthly_ai_credits, storage_gb, trial_days, sort_order) values
  ('trial',   'Free trial', 1,  50,   2,  14, 0),
  ('starter', 'Starter',    3,  300,  25, 0,  1),
  ('growth',  'Growth',     6,  700,  50, 0,  2),
  ('pro',     'Pro',        12, 1500, 100, 0, 3),
  ('custom',  'Custom',     12, 1500, 100, 0, 4);

create table public.billing_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_id text not null default 'trial' references public.plans(id),
  subscription_status text not null default 'trialing'
    check (subscription_status in ('none', 'active', 'trialing', 'past_due', 'paused', 'canceled')),
  trial_ends_at timestamptz,
  paddle_customer_id text unique,
  paddle_subscription_id text unique,
  plan_price_id text,
  -- Posting add-on: one slot = automatic posting for one client.
  posting_slots integer not null default 0 check (posting_slots >= 0),
  -- Custom plans only: overrides plans.max_clients.
  custom_max_clients integer check (custom_max_clients is null or custom_max_clients >= 0),
  ai_credit_balance integer not null default 0 check (ai_credit_balance >= 0),
  admin_unlimited boolean not null default false,
  current_period_starts_at timestamptz,
  current_period_ends_at timestamptz,
  scheduled_cancel_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null,
  reason text not null check (reason in ('signup', 'subscription_payment', 'credit_pack', 'admin_adjustment', 'usage')),
  source_id text,
  note text not null default '',
  created_at timestamptz not null default now()
);
create unique index credit_ledger_source_idx on public.credit_ledger(reason, source_id) where source_id is not null;
create index credit_ledger_user_idx on public.credit_ledger(user_id, created_at desc);

create table public.paddle_webhook_events (
  event_id text primary key,
  event_type text not null,
  occurred_at timestamptz,
  processed_at timestamptz not null default now()
);

-- Is this account allowed to work right now? (paid, in trial, or admin)
create or replace function public.account_is_active(target_user_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.billing_accounts a
    where a.user_id = target_user_id
      and (
        a.admin_unlimited
        or (a.plan_id = 'trial' and a.trial_ends_at > now())
        or (a.plan_id <> 'trial' and a.subscription_status in ('active', 'trialing', 'past_due'))
      )
  );
$$;

create or replace function public.client_limit(target_user_id uuid)
returns integer language sql stable security invoker set search_path = '' as $$
  select case
    when a.admin_unlimited then 1000
    when not public.account_is_active(target_user_id) then 0
    else coalesce(a.custom_max_clients, p.max_clients)
  end
  from public.billing_accounts a
  join public.plans p on p.id = a.plan_id
  where a.user_id = target_user_id;
$$;

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  website text not null default '',
  timezone text not null default 'America/New_York',
  posting_enabled boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index clients_user_idx on public.clients(user_id) where archived_at is null;

-- Plan limits: active clients <= plan's client count; posting clients <= posting slots.
create or replace function public.enforce_client_limits()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  active_count integer;
  posting_count integer;
  slots integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(hashtext(new.user_id::text));

  if new.archived_at is null and (tg_op = 'INSERT' or old.archived_at is not null) then
    select count(*) into active_count from public.clients
      where user_id = new.user_id and archived_at is null and id <> new.id;
    if active_count >= coalesce(public.client_limit(new.user_id), 0) then
      raise exception 'Your plan allows % client(s). Upgrade to add more.', coalesce(public.client_limit(new.user_id), 0)
        using errcode = 'P0001';
    end if;
  end if;

  if new.posting_enabled and new.archived_at is null
     and (tg_op = 'INSERT' or not old.posting_enabled or old.archived_at is not null) then
    select count(*) into posting_count from public.clients
      where user_id = new.user_id and posting_enabled and archived_at is null and id <> new.id;
    select case when admin_unlimited then 1000 else posting_slots end into slots
      from public.billing_accounts where user_id = new.user_id;
    if posting_count >= coalesce(slots, 0) then
      raise exception 'All your posting slots are in use. Add a posting slot to turn on automatic posting for this client.'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger clients_enforce_limits before insert or update on public.clients
  for each row execute procedure public.enforce_client_limits();

-- ---------------------------------------------------------------------------
-- New user setup
-- ---------------------------------------------------------------------------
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
  insert into public.billing_accounts (user_id, plan_id, subscription_status, trial_ends_at, ai_credit_balance, admin_unlimited)
  values (new.id, 'trial', 'trialing', now() + make_interval(days => trial.trial_days), trial.monthly_ai_credits, first_user);
  insert into public.credit_ledger (user_id, amount, reason, source_id)
  values (new.id, trial.monthly_ai_credits, 'signup', 'signup:' || new.id::text);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Billing helpers (service role only)
-- ---------------------------------------------------------------------------
create or replace function public.grant_ai_credits(target_user_id uuid, credit_amount integer, credit_reason text, credit_source_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if credit_amount < 0 then raise exception 'Credit amount cannot be negative'; end if;
  insert into public.credit_ledger (user_id, amount, reason, source_id)
  values (target_user_id, credit_amount, credit_reason, credit_source_id)
  on conflict do nothing;
  if not found then return false; end if;
  update public.billing_accounts set ai_credit_balance = ai_credit_balance + credit_amount, updated_at = now()
  where user_id = target_user_id;
  return true;
end;
$$;

-- What the signed-in user sees about their plan.
create or replace function public.current_entitlement()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'plan_id', a.plan_id,
    'plan_name', p.name,
    'subscription_status', a.subscription_status,
    'is_active', public.account_is_active(a.user_id),
    'trial_ends_at', a.trial_ends_at,
    'max_clients', public.client_limit(a.user_id),
    'active_clients', (select count(*) from public.clients c where c.user_id = a.user_id and c.archived_at is null),
    'posting_slots', case when a.admin_unlimited then 1000 else a.posting_slots end,
    'posting_clients', (select count(*) from public.clients c where c.user_id = a.user_id and c.posting_enabled and c.archived_at is null),
    'ai_credit_balance', a.ai_credit_balance,
    'monthly_ai_credits', p.monthly_ai_credits,
    'storage_gb', p.storage_gb,
    'admin_unlimited', a.admin_unlimited,
    'current_period_ends_at', a.current_period_ends_at,
    'scheduled_cancel_at', a.scheduled_cancel_at,
    'has_billing_portal', a.paddle_customer_id is not null
  )
  from public.billing_accounts a
  join public.plans p on p.id = a.plan_id
  where a.user_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger profiles_set_updated_at before update on public.profiles for each row execute procedure public.set_updated_at();
create trigger account_settings_set_updated_at before update on public.account_settings for each row execute procedure public.set_updated_at();
create trigger billing_accounts_set_updated_at before update on public.billing_accounts for each row execute procedure public.set_updated_at();
create trigger clients_set_updated_at before update on public.clients for each row execute procedure public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.account_settings enable row level security;
alter table public.plans enable row level security;
alter table public.billing_accounts enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.paddle_webhook_events enable row level security;
alter table public.clients enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated
  using ((select auth.uid()) = id or (select public.is_admin()));
create policy profiles_update_own on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy user_roles_select_own on public.user_roles for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy account_settings_select_own on public.account_settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy account_settings_update_own on public.account_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy plans_select_all on public.plans for select to anon, authenticated using (true);

create policy billing_accounts_select_own on public.billing_accounts for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy credit_ledger_select_own on public.credit_ledger for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

create policy clients_select_own on public.clients for select to authenticated
  using ((select auth.uid()) = user_id);
create policy clients_insert_own on public.clients for insert to authenticated
  with check ((select auth.uid()) = user_id and public.account_is_active((select auth.uid())));
create policy clients_update_own on public.clients for update to authenticated
  using ((select auth.uid()) = user_id and public.account_is_active((select auth.uid())))
  with check ((select auth.uid()) = user_id);
create policy clients_delete_own on public.clients for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Users may only edit their own name on profiles, not email.
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
-- Users may edit their branding fields, not the key.
revoke update on public.account_settings from authenticated;
grant update (business_name, logo_url, brand_color, reply_to_email, timezone) on public.account_settings to authenticated;
-- Clients: posting_enabled is controlled by the user within their slots (trigger enforces).
revoke update on public.clients from authenticated;
grant update (name, website, timezone, posting_enabled, archived_at) on public.clients to authenticated;

-- Billing tables are written only by the service role (webhooks, functions).
revoke insert, update, delete on public.billing_accounts, public.credit_ledger, public.plans, public.user_roles from authenticated, anon;
revoke all on public.paddle_webhook_events from authenticated, anon;

revoke all on function public.grant_ai_credits(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.grant_ai_credits(uuid, integer, text, text) to service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.enforce_client_limits() from public, anon, authenticated;
revoke all on function public.current_entitlement() from public, anon;
grant execute on function public.current_entitlement() to authenticated;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
revoke all on function public.account_is_active(uuid) from public, anon;
grant execute on function public.account_is_active(uuid) to authenticated, service_role;
revoke all on function public.client_limit(uuid) from public, anon;
grant execute on function public.client_limit(uuid) to authenticated, service_role;
