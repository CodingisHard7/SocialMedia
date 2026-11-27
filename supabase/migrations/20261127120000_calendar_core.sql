-- Phase 1: calendar core — client rules and brand, months, posts, media.

-- ---------------------------------------------------------------------------
-- Client rules (posting plan) and brand basics, stored as cleaned JSON.
-- The app normalises both (src/lib/rules.js, src/lib/brand.js).
-- ---------------------------------------------------------------------------
alter table public.clients
  add column rules jsonb not null default '{}'::jsonb,
  add column rules_saved_at timestamptz,
  add column brand jsonb not null default '{}'::jsonb;

grant update (rules, rules_saved_at, brand) on public.clients to authenticated;

-- Helper: does the signed-in user own this client?
create or replace function public.owns_client(target_client_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.clients c where c.id = target_client_id and c.user_id = (select auth.uid()));
$$;
revoke all on function public.owns_client(uuid) from public, anon;
grant execute on function public.owns_client(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- A client's month: the brief written before planning.
-- ---------------------------------------------------------------------------
create table public.content_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  brief text not null default '' check (length(brief) <= 8000),
  planned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month)
);
create index content_months_user_idx on public.content_months(user_id);

-- ---------------------------------------------------------------------------
-- One post on the calendar.
--   caption            the main caption
--   caption_overrides  {platform: caption} when same_caption is false
--   media              ordered [{key, mime, name, size}]; several images = carousel
--   client_status      review track (used from Phase 3)
--   publish_status     publishing track (used from Phase 3)
-- ---------------------------------------------------------------------------
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  scheduled_for timestamptz,
  post_type text not null default '' check (length(post_type) <= 60),
  format text not null default 'single_image' check (format in ('single_image', 'carousel', 'reel', 'story', 'video')),
  platforms text[] not null default '{}' check (platforms <@ array['instagram', 'facebook', 'linkedin', 'tiktok']::text[]),
  topic text not null default '' check (length(topic) <= 200),
  headline text not null default '' check (length(headline) <= 200),
  caption text not null default '' check (length(caption) <= 5000),
  caption_overrides jsonb not null default '{}'::jsonb check (jsonb_typeof(caption_overrides) = 'object'),
  same_caption boolean not null default true,
  hashtags text[] not null default '{}' check (cardinality(hashtags) <= 30),
  link_url text not null default '' check (link_url = '' or link_url ~* '^https?://'),
  visual_notes text not null default '' check (length(visual_notes) <= 1000),
  notes text not null default '' check (length(notes) <= 4000),
  is_placeholder boolean not null default false,
  drafted_by_ai boolean not null default false,
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 10),
  client_status text not null default 'not_shared'
    check (client_status in ('not_shared', 'awaiting_review', 'changes_requested', 'resent', 'approved')),
  publish_status text not null default 'draft'
    check (publish_status in ('draft', 'scheduled', 'posted', 'failed')),
  live_url text not null default '' check (live_url = '' or live_url ~* '^https?://'),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_client_month_idx on public.posts(client_id, month, scheduled_for);
create index posts_user_idx on public.posts(user_id);

-- Edits to the post's content bump its version, so a later approval can say which one it saw.
create or replace function public.bump_post_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.scheduled_for, new.post_type, new.format, new.platforms, new.topic, new.headline, new.caption,
      new.caption_overrides, new.same_caption, new.hashtags, new.link_url, new.media)
     is distinct from
     (old.scheduled_for, old.post_type, old.format, old.platforms, old.topic, old.headline, old.caption,
      old.caption_overrides, old.same_caption, old.hashtags, old.link_url, old.media) then
    new.version = old.version + 1;
  end if;
  return new;
end;
$$;
create trigger posts_bump_version before update on public.posts for each row execute procedure public.bump_post_version();

-- ---------------------------------------------------------------------------
-- Every file in media storage (Cloudflare R2), for the plan's storage limit.
-- Rows are written by the Worker with the user's own token.
-- ---------------------------------------------------------------------------
create table public.media_objects (
  key text primary key check (key ~ '^u/[0-9a-f-]{36}/'),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  mime text not null,
  bytes bigint not null check (bytes >= 0),
  name text not null default '',
  created_at timestamptz not null default now()
);
create index media_objects_user_idx on public.media_objects(user_id);
create index media_objects_client_idx on public.media_objects(client_id);

create or replace function public.storage_status()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'used_bytes', coalesce((select sum(m.bytes) from public.media_objects m where m.user_id = (select auth.uid())), 0),
    'limit_bytes', case when a.admin_unlimited then 1099511627776 else p.storage_gb::bigint * 1073741824 end
  )
  from public.billing_accounts a join public.plans p on p.id = a.plan_id
  where a.user_id = (select auth.uid());
$$;
revoke all on function public.storage_status() from public, anon;
grant execute on function public.storage_status() to authenticated;

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
create trigger content_months_set_updated_at before update on public.content_months for each row execute procedure public.set_updated_at();
create trigger posts_set_updated_at before update on public.posts for each row execute procedure public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security: users see and change only their own; writes need an active account.
-- ---------------------------------------------------------------------------
alter table public.content_months enable row level security;
alter table public.posts enable row level security;
alter table public.media_objects enable row level security;

create policy content_months_select_own on public.content_months for select to authenticated
  using ((select auth.uid()) = user_id);
create policy content_months_insert_own on public.content_months for insert to authenticated
  with check ((select auth.uid()) = user_id and public.owns_client(client_id) and public.account_is_active((select auth.uid())));
create policy content_months_update_own on public.content_months for update to authenticated
  using ((select auth.uid()) = user_id and public.account_is_active((select auth.uid())))
  with check ((select auth.uid()) = user_id and public.owns_client(client_id));

create policy posts_select_own on public.posts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy posts_insert_own on public.posts for insert to authenticated
  with check ((select auth.uid()) = user_id and public.owns_client(client_id) and public.account_is_active((select auth.uid())));
create policy posts_update_own on public.posts for update to authenticated
  using ((select auth.uid()) = user_id and public.account_is_active((select auth.uid())))
  with check ((select auth.uid()) = user_id and public.owns_client(client_id));
create policy posts_delete_own on public.posts for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy media_objects_select_own on public.media_objects for select to authenticated
  using ((select auth.uid()) = user_id);
create policy media_objects_insert_own on public.media_objects for insert to authenticated
  with check ((select auth.uid()) = user_id and key like ('u/' || (select auth.uid())::text || '/%')
    and (client_id is null or public.owns_client(client_id)) and public.account_is_active((select auth.uid())));
create policy media_objects_delete_own on public.media_objects for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Columns the app may write. Status and version fields are set by the server only.
revoke insert, update on public.posts from authenticated;
grant insert (user_id, client_id, month, scheduled_for, post_type, format, platforms, topic, headline, caption,
  caption_overrides, same_caption, hashtags, link_url, visual_notes, notes, is_placeholder, media) on public.posts to authenticated;
grant update (scheduled_for, month, post_type, format, platforms, topic, headline, caption, caption_overrides,
  same_caption, hashtags, link_url, visual_notes, notes, is_placeholder, media) on public.posts to authenticated;
revoke insert, update on public.content_months from authenticated;
grant insert (user_id, client_id, month, brief) on public.content_months to authenticated;
grant update (brief) on public.content_months to authenticated;
revoke update on public.media_objects from authenticated;
