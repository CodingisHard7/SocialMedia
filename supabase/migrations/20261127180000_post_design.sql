-- Phase 2: AI post design.
--   client_styles   a client's post style guide (from example posts and their website), editable
--   design_runs     one AI job: a post design, or building a style guide. Runs on Cloudflare
--                   (Workflows + Browser Rendering); the workflow reports back with a one-run token.
--   ai_system_config design model, image model and their prices (Admin page)
--   ai_usage.cost_usd the real cost of a call when known (designs use several models)

-- ---------------------------------------------------------------------------
-- Style guides
-- ---------------------------------------------------------------------------
create table public.client_styles (
  client_id uuid primary key references public.clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  guide text not null default '' check (length(guide) <= 20000),
  reference_keys text[] not null default '{}' check (cardinality(reference_keys) <= 8),
  ai_photos boolean not null default true,
  status text not null default 'empty' check (status in ('empty', 'building', 'ready', 'failed')),
  error text,
  site_shot_key text,
  built_at timestamptz,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_styles_user_idx on public.client_styles(user_id);
create trigger client_styles_set_updated_at before update on public.client_styles for each row execute procedure public.set_updated_at();
alter table public.client_styles enable row level security;

create policy client_styles_select_own on public.client_styles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy client_styles_insert_own on public.client_styles for insert to authenticated
  with check ((select auth.uid()) = user_id and public.owns_client(client_id) and public.account_is_active((select auth.uid())));
create policy client_styles_update_own on public.client_styles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.owns_client(client_id));

-- Reference images must be the user's own files for this client.
create or replace function public.check_style_references()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if exists (
    select 1 from unnest(new.reference_keys) k
    where k not like ('u/' || new.user_id::text || '/c/' || new.client_id::text || '/%')
  ) then raise exception 'Example posts must be files uploaded for this client.'; end if;
  return new;
end;
$$;
create trigger client_styles_check_refs before insert or update of reference_keys on public.client_styles
  for each row execute procedure public.check_style_references();

revoke insert, update on public.client_styles from authenticated;
grant insert (client_id, user_id, guide, reference_keys, ai_photos, edited_at) on public.client_styles to authenticated;
grant update (guide, reference_keys, ai_photos, edited_at) on public.client_styles to authenticated;

-- ---------------------------------------------------------------------------
-- Design runs
-- ---------------------------------------------------------------------------
create table public.design_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  kind text not null check (kind in ('design', 'style')),
  status text not null default 'running' check (status in ('running', 'ready', 'failed')),
  step text not null default 'Starting',
  token_hash text not null,
  credits integer not null default 0,
  managed boolean not null default true,
  html text check (length(html) <= 200000),
  png_key text,
  photo_key text,
  photo_ai boolean not null default false,
  score integer,
  issues jsonb not null default '[]'::jsonb,
  rationale text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'style' or post_id is not null)
);
create index design_runs_post_idx on public.design_runs(post_id, created_at desc);
create index design_runs_client_idx on public.design_runs(client_id);
create index design_runs_user_idx on public.design_runs(user_id, created_at desc);
create trigger design_runs_set_updated_at before update on public.design_runs for each row execute procedure public.set_updated_at();
alter table public.design_runs enable row level security;

create policy design_runs_select_own on public.design_runs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy design_runs_delete_own on public.design_runs for delete to authenticated
  using ((select auth.uid()) = user_id and status <> 'running');

-- Users read everything but the run token; only the server writes.
revoke select, insert, update on public.design_runs from authenticated;
grant select (id, user_id, client_id, post_id, kind, status, step, credits, managed, png_key, photo_key, photo_ai,
  score, issues, rationale, error, created_at, updated_at) on public.design_runs to authenticated;
grant delete on public.design_runs to authenticated;

-- ---------------------------------------------------------------------------
-- Design AI settings and real costs
-- ---------------------------------------------------------------------------
alter table public.ai_system_config
  add column design_model text,
  add column design_input_price_per_mtok numeric(10, 4) not null default 5.00 check (design_input_price_per_mtok >= 0),
  add column design_output_price_per_mtok numeric(10, 4) not null default 30.00 check (design_output_price_per_mtok >= 0),
  add column image_model text,
  add column image_price_each numeric(10, 4) not null default 0.20 check (image_price_each >= 0);

alter table public.ai_usage
  add column cost_usd numeric(12, 6),
  add column images integer not null default 0;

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
    'design_model', c.design_model, 'design_input_price_per_mtok', c.design_input_price_per_mtok,
    'design_output_price_per_mtok', c.design_output_price_per_mtok, 'image_model', c.image_model, 'image_price_each', c.image_price_each,
    'updated_at', c.updated_at
  );
end;
$$;

create or replace function public.admin_save_design_config(new_design_model text, new_design_input numeric, new_design_output numeric, new_image_model text, new_image_price numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.ai_system_config set
    design_model = nullif(trim(coalesce(new_design_model, '')), ''),
    design_input_price_per_mtok = greatest(coalesce(new_design_input, 0), 0),
    design_output_price_per_mtok = greatest(coalesce(new_design_output, 0), 0),
    image_model = nullif(trim(coalesce(new_image_model, '')), ''),
    image_price_each = greatest(coalesce(new_image_price, 0), 0),
    updated_at = now(), updated_by = (select auth.uid())
  where id;
  return public.admin_ai_config();
end;
$$;
revoke all on function public.admin_save_design_config(text, numeric, numeric, text, numeric) from public, anon;
grant execute on function public.admin_save_design_config(text, numeric, numeric, text, numeric) to authenticated;

-- Mosscal AI for designs (service role only): the key plus the design and image models and prices.
create or replace function public.managed_ai_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('provider', c.provider, 'model', c.model,
    'api_key', public.read_secret(case c.provider when 'openai' then c.openai_key_id when 'anthropic' then c.anthropic_key_id else c.google_key_id end),
    'openai_key', public.read_secret(c.openai_key_id), 'google_key', public.read_secret(c.google_key_id),
    'design_model', c.design_model, 'image_model', c.image_model,
    'design_input_price_per_mtok', c.design_input_price_per_mtok, 'design_output_price_per_mtok', c.design_output_price_per_mtok,
    'image_price_each', c.image_price_each)
  from public.ai_system_config c where c.id;
$$;
revoke all on function public.managed_ai_access() from public, anon, authenticated;
grant execute on function public.managed_ai_access() to service_role;

-- Reports: use the stored cost when there is one, otherwise estimate from the chat model's prices.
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
      coalesce(sum(case when u.managed then coalesce(u.cost_usd, u.input_tokens * cfg.input_price_per_mtok / 1e6 + u.output_tokens * cfg.output_price_per_mtok / 1e6) else 0 end), 0) as cost,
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

create or replace function public.admin_usage_by_feature(days integer default 30)
returns table (feature text, calls bigint, input_tokens bigint, output_tokens bigint, credits_used bigint, managed_cost_usd numeric, cost_per_credit_usd numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
  with cfg as (select input_price_per_mtok, output_price_per_mtok from public.ai_system_config where id),
  rows as (
    select u.feature, u.input_tokens, u.output_tokens, u.credits, u.managed,
      case when u.managed then coalesce(u.cost_usd, u.input_tokens * cfg.input_price_per_mtok / 1e6 + u.output_tokens * cfg.output_price_per_mtok / 1e6) else 0 end as cost
    from public.ai_usage u cross join cfg
    where u.created_at > now() - make_interval(days => greatest(days, 1))
  )
  select r.feature, count(*), coalesce(sum(r.input_tokens), 0)::bigint, coalesce(sum(r.output_tokens), 0)::bigint, coalesce(sum(r.credits), 0)::bigint,
    round(coalesce(sum(r.cost), 0)::numeric, 4),
    case when sum(r.credits) filter (where r.managed) > 0 then round((sum(r.cost) / sum(r.credits) filter (where r.managed))::numeric, 5) end
  from rows r
  group by r.feature order by r.feature;
end;
$$;
