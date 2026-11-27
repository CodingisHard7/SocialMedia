-- Admin page: Mosscal AI set-up and per-user usage. API keys live in Supabase Vault (encrypted at rest),
-- so no secrets need adding by hand. Keys are written through functions and never read back to a browser.

-- ---------------------------------------------------------------------------
-- Vault helpers (service role and admin functions only)
-- ---------------------------------------------------------------------------
create or replace function public.store_secret(existing_id uuid, secret_value text, secret_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if existing_id is not null and exists (select 1 from vault.secrets where id = existing_id) then
    perform vault.update_secret(existing_id, secret_value);
    return existing_id;
  end if;
  return vault.create_secret(secret_value, secret_name || '-' || gen_random_uuid()::text);
end;
$$;

create or replace function public.read_secret(secret_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where id = secret_id;
$$;

create or replace function public.forget_secret(secret_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from vault.secrets where id = secret_id;
$$;

revoke all on function public.store_secret(uuid, text, text) from public, anon, authenticated;
revoke all on function public.read_secret(uuid) from public, anon, authenticated;
revoke all on function public.forget_secret(uuid) from public, anon, authenticated;
grant execute on function public.store_secret(uuid, text, text) to service_role;
grant execute on function public.read_secret(uuid) to service_role;
grant execute on function public.forget_secret(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Mosscal AI configuration (one row)
-- ---------------------------------------------------------------------------
create table public.ai_system_config (
  id boolean primary key default true check (id),
  provider text not null default 'openai' check (provider in ('openai', 'anthropic', 'google')),
  model text,
  openai_key_id uuid,
  anthropic_key_id uuid,
  google_key_id uuid,
  -- What the chosen model costs you, in US dollars per million tokens. Used for the usage report.
  input_price_per_mtok numeric(10, 4) not null default 0.25 check (input_price_per_mtok >= 0),
  output_price_per_mtok numeric(10, 4) not null default 2.00 check (output_price_per_mtok >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into public.ai_system_config (id) values (true);
create index ai_system_config_updated_by_idx on public.ai_system_config(updated_by);
alter table public.ai_system_config enable row level security;
revoke all on public.ai_system_config from anon, authenticated;

-- Users' own keys move to the vault too.
alter table public.ai_settings drop column credential_ciphertext, drop column credential_iv;
alter table public.ai_settings add column credential_secret_id uuid;

-- Which calls ran on Mosscal AI (they cost you money) vs the user's own key.
alter table public.ai_usage add column managed boolean not null default true;

-- ---------------------------------------------------------------------------
-- Admin functions: each checks is_admin() itself
-- ---------------------------------------------------------------------------
create or replace function public.require_admin()
returns void language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
end;
$$;

create or replace function public.admin_ai_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.ai_system_config;
begin
  perform public.require_admin();
  select * into c from public.ai_system_config where id;
  return jsonb_build_object(
    'provider', c.provider, 'model', c.model,
    'has_key', jsonb_build_object('openai', c.openai_key_id is not null, 'anthropic', c.anthropic_key_id is not null, 'google', c.google_key_id is not null),
    'input_price_per_mtok', c.input_price_per_mtok, 'output_price_per_mtok', c.output_price_per_mtok,
    'updated_at', c.updated_at
  );
end;
$$;

-- Save provider, model, prices, and optionally a new key for the chosen provider.
create or replace function public.admin_save_ai_config(new_provider text, new_model text, new_input_price numeric, new_output_price numeric, new_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ai_system_config; key_id uuid;
begin
  perform public.require_admin();
  if new_provider not in ('openai', 'anthropic', 'google') then raise exception 'Unknown provider'; end if;
  select * into c from public.ai_system_config where id for update;
  if new_key is not null and length(trim(new_key)) > 0 then
    if length(trim(new_key)) < 20 then raise exception 'That does not look like a complete API key.'; end if;
    key_id := public.store_secret(
      case new_provider when 'openai' then c.openai_key_id when 'anthropic' then c.anthropic_key_id else c.google_key_id end,
      trim(new_key), 'mosscal-ai-' || new_provider);
    update public.ai_system_config set
      openai_key_id = case when new_provider = 'openai' then key_id else openai_key_id end,
      anthropic_key_id = case when new_provider = 'anthropic' then key_id else anthropic_key_id end,
      google_key_id = case when new_provider = 'google' then key_id else google_key_id end
    where id;
  end if;
  update public.ai_system_config set
    provider = new_provider,
    model = nullif(trim(coalesce(new_model, '')), ''),
    input_price_per_mtok = greatest(coalesce(new_input_price, 0), 0),
    output_price_per_mtok = greatest(coalesce(new_output_price, 0), 0),
    updated_at = now(), updated_by = (select auth.uid())
  where id;
  return public.admin_ai_config();
end;
$$;

-- The Mosscal AI key for the Edge Functions (service role only).
create or replace function public.managed_ai_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('provider', c.provider, 'model', c.model,
    'api_key', public.read_secret(case c.provider when 'openai' then c.openai_key_id when 'anthropic' then c.anthropic_key_id else c.google_key_id end))
  from public.ai_system_config c where c.id;
$$;
revoke all on function public.managed_ai_access() from public, anon, authenticated;
grant execute on function public.managed_ai_access() to service_role;

-- Every user with plan, credits, clients and AI usage over the last N days.
create or replace function public.admin_user_overview(days integer default 30)
returns table (
  user_id uuid, email text, full_name text, role text, created_at timestamptz,
  plan_id text, subscription_status text, is_active boolean, admin_unlimited boolean, trial_ends_at timestamptz,
  ai_credit_balance integer, clients bigint, posts bigint,
  ai_calls bigint, failed_calls bigint, input_tokens bigint, output_tokens bigint, credits_used bigint, managed_cost_usd numeric,
  own_key boolean, last_ai_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
  with cfg as (select input_price_per_mtok, output_price_per_mtok from public.ai_system_config where id),
  usage as (
    select u.user_id,
      count(*) as calls, count(*) filter (where not u.ok) as failed,
      coalesce(sum(u.input_tokens), 0)::bigint as inp, coalesce(sum(u.output_tokens), 0)::bigint as outp,
      coalesce(sum(u.credits), 0)::bigint as cred,
      coalesce(sum(case when u.managed then u.input_tokens * cfg.input_price_per_mtok / 1e6 + u.output_tokens * cfg.output_price_per_mtok / 1e6 else 0 end), 0) as cost,
      max(u.created_at) as last_at
    from public.ai_usage u cross join cfg
    where u.created_at > now() - make_interval(days => greatest(days, 1))
    group by u.user_id
  )
  select p.id, p.email, p.full_name, r.role, p.created_at,
    a.plan_id, a.subscription_status, public.account_is_active(p.id), a.admin_unlimited, a.trial_ends_at,
    a.ai_credit_balance,
    (select count(*) from public.clients c where c.user_id = p.id and c.archived_at is null),
    (select count(*) from public.posts po where po.user_id = p.id),
    coalesce(us.calls, 0), coalesce(us.failed, 0), coalesce(us.inp, 0), coalesce(us.outp, 0), coalesce(us.cred, 0), round(coalesce(us.cost, 0)::numeric, 4),
    coalesce(s.provider <> 'managed', false), us.last_at
  from public.profiles p
  join public.billing_accounts a on a.user_id = p.id
  left join public.user_roles r on r.user_id = p.id
  left join public.ai_settings s on s.user_id = p.id
  left join usage us on us.user_id = p.id
  order by p.created_at desc;
end;
$$;

-- AI usage by feature over the last N days (whole app).
create or replace function public.admin_usage_by_feature(days integer default 30)
returns table (feature text, calls bigint, input_tokens bigint, output_tokens bigint, credits_used bigint, managed_cost_usd numeric, cost_per_credit_usd numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
  with cfg as (select input_price_per_mtok, output_price_per_mtok from public.ai_system_config where id)
  select u.feature, count(*), coalesce(sum(u.input_tokens), 0)::bigint, coalesce(sum(u.output_tokens), 0)::bigint, coalesce(sum(u.credits), 0)::bigint,
    round(coalesce(sum(case when u.managed then u.input_tokens * cfg.input_price_per_mtok / 1e6 + u.output_tokens * cfg.output_price_per_mtok / 1e6 else 0 end), 0)::numeric, 4),
    case when sum(u.credits) filter (where u.managed) > 0
      then round((sum(case when u.managed then u.input_tokens * cfg.input_price_per_mtok / 1e6 + u.output_tokens * cfg.output_price_per_mtok / 1e6 else 0 end)
        / sum(u.credits) filter (where u.managed))::numeric, 5) end
  from public.ai_usage u cross join cfg
  where u.created_at > now() - make_interval(days => greatest(days, 1))
  group by u.feature order by u.feature;
end;
$$;

-- Give or take credits.
create or replace function public.admin_adjust_credits(target_user_id uuid, credit_amount integer, adjust_note text)
returns integer language plpgsql security definer set search_path = '' as $$
declare balance integer;
begin
  perform public.require_admin();
  update public.billing_accounts set ai_credit_balance = greatest(0, ai_credit_balance + credit_amount)
    where user_id = target_user_id returning ai_credit_balance into balance;
  if not found then raise exception 'User not found'; end if;
  insert into public.credit_ledger (user_id, amount, reason, note, created_at)
    values (target_user_id, credit_amount, 'admin_adjustment', left(coalesce(adjust_note, ''), 200), now());
  return balance;
end;
$$;

-- Test accounts: unlimited access on/off, or extend a trial.
create or replace function public.admin_set_access(target_user_id uuid, unlimited boolean, extend_trial_days integer default 0)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  if target_user_id = (select auth.uid()) and not unlimited then raise exception 'You cannot remove your own admin access.'; end if;
  update public.billing_accounts set
    admin_unlimited = unlimited,
    trial_ends_at = case when coalesce(extend_trial_days, 0) > 0 then greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => extend_trial_days) else trial_ends_at end
  where user_id = target_user_id;
  if not found then raise exception 'User not found'; end if;
end;
$$;

revoke all on function public.require_admin() from public, anon;
grant execute on function public.require_admin() to authenticated;
do $$ declare f text;
begin
  foreach f in array array[
    'public.admin_ai_config()', 'public.admin_save_ai_config(text, text, numeric, numeric, text)',
    'public.admin_user_overview(integer)', 'public.admin_usage_by_feature(integer)',
    'public.admin_adjust_credits(uuid, integer, text)', 'public.admin_set_access(uuid, boolean, integer)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
