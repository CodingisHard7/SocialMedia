-- Client review link (Phase 3).
--   One permanent, no-login link per client. The user chooses which posts are on it ("send for review").
--   The client approves a post with their name (recording the version they saw) or chats about it.
--   Everything the public page reads or writes goes through the "review" Edge Function (service role),
--   which checks the link's token; the tables below are only open to the owner.

-- The link -------------------------------------------------------------------
create table public.review_links (
  client_id uuid primary key references public.clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{32,128}$'),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index review_links_user_idx on public.review_links(user_id);
create trigger review_links_set_updated_at before update on public.review_links for each row execute procedure public.set_updated_at();
alter table public.review_links enable row level security;
create policy review_links_select_own on public.review_links for select to authenticated
  using ((select auth.uid()) = user_id);
create policy review_links_insert_own on public.review_links for insert to authenticated
  with check ((select auth.uid()) = user_id and public.owns_client(client_id) and public.account_is_active((select auth.uid())));
create policy review_links_update_own on public.review_links for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke insert, update on public.review_links from authenticated;
grant insert (client_id, user_id, token, enabled) on public.review_links to authenticated;
grant update (token, enabled) on public.review_links to authenticated;

-- Review state on each post (client_status already exists: not_shared → awaiting_review → approved) ---
alter table public.posts
  add column review_shared_at timestamptz,
  add column review_approved_version integer,
  add column review_approved_name text not null default '' check (length(review_approved_name) <= 80),
  add column review_approved_at timestamptz,
  add column review_unseen integer not null default 0 check (review_unseen >= 0);

-- The conversation on each post ----------------------------------------------
--   author  client (from the review link), team (the user), system (approved / reopened)
--   kind    message, approve, reopen
create table public.review_messages (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author text not null check (author in ('client', 'team', 'system')),
  kind text not null default 'message' check (kind in ('message', 'approve', 'reopen')),
  name text not null default '' check (length(name) <= 80),
  message text not null default '' check (length(message) <= 4000),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 4),
  post_version integer,
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index review_messages_post_idx on public.review_messages(post_id, created_at);
create index review_messages_client_idx on public.review_messages(client_id);
create index review_messages_user_idx on public.review_messages(user_id);
alter table public.review_messages enable row level security;
create policy review_messages_select_own on public.review_messages for select to authenticated
  using ((select auth.uid()) = user_id);
-- The user writes only their own team messages, on their own posts.
create policy review_messages_insert_team on public.review_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and author = 'team' and kind = 'message'
    and exists (select 1 from public.posts p where p.id = post_id and p.user_id = (select auth.uid()) and p.client_id = review_messages.client_id)
    and public.account_is_active((select auth.uid())));
revoke insert, update, delete on public.review_messages from authenticated;
grant insert (post_id, client_id, user_id, author, kind, name, message, attachments) on public.review_messages to authenticated;

-- Email alerts for the user when a client responds --------------------------------
alter table public.account_settings add column notify_email boolean not null default true;
grant update (notify_email) on public.account_settings to authenticated;

-- Team actions -------------------------------------------------------------------
-- Put posts on the client's link, or take them off (feedback is kept). Returns how many changed.
create or replace function public.share_posts(post_ids uuid[], share boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.account_is_active((select auth.uid())) then
    raise exception 'Your plan is not active.' using errcode = 'P0001';
  end if;
  if share then
    update public.posts set client_status = 'awaiting_review', review_shared_at = now()
     where id = any(post_ids) and user_id = (select auth.uid()) and client_status = 'not_shared' and not is_placeholder;
  else
    update public.posts set client_status = 'not_shared'
     where id = any(post_ids) and user_id = (select auth.uid()) and client_status <> 'not_shared';
  end if;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.share_posts(uuid[], boolean) from public, anon;
grant execute on function public.share_posts(uuid[], boolean) to authenticated;

-- Reopen an approved post for changes: the client can comment again and approve the new version.
create or replace function public.reopen_post(target_post_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  select * into p from public.posts where id = target_post_id and user_id = (select auth.uid());
  if p.id is null then raise exception 'Post not found.' using errcode = 'P0001'; end if;
  if p.client_status <> 'approved' then return; end if;
  update public.posts set client_status = 'awaiting_review', review_approved_version = null, review_approved_name = '', review_approved_at = null
   where id = p.id;
  insert into public.review_messages (post_id, client_id, user_id, author, kind, name, post_version)
  values (p.id, p.client_id, p.user_id, 'system', 'reopen',
    coalesce(nullif((select full_name from public.profiles where id = p.user_id), ''), 'Your social media manager'), p.version);
end;
$$;
revoke all on function public.reopen_post(uuid) from public, anon;
grant execute on function public.reopen_post(uuid) to authenticated;

-- The user has read the client's messages on a post.
create or replace function public.mark_review_seen(target_post_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.review_messages set seen = true
   where post_id = target_post_id and user_id = (select auth.uid()) and author = 'client' and not seen;
  update public.posts set review_unseen = 0 where id = target_post_id and user_id = (select auth.uid()) and review_unseen > 0;
$$;
revoke all on function public.mark_review_seen(uuid) from public, anon;
grant execute on function public.mark_review_seen(uuid) to authenticated;
