-- Phase 3 posting: approved posts go out through Zernio (Instagram, Facebook, LinkedIn), and every
-- post has a ready-to-post panel for posting by hand.
--
--   app_config        the Zernio API key and the webhook secret (both in Vault), the webhook's id
--   clients           zernio_profile_id (one Zernio profile per client), channels (connected
--                     accounts, written by the server), require_approval (user's switch)
--   posts             zernio_post_id, publish_results (one row per channel), publish_error, published_at
--   mark_posted()     the user marks a post as posted by hand, with its live link

-- ---------------------------------------------------------------------------
-- Admin: the Zernio key
-- ---------------------------------------------------------------------------
alter table public.app_config
  add column if not exists zernio_key_id uuid,
  add column if not exists zernio_webhook_secret_id uuid,
  add column if not exists zernio_webhook_id text;

create or replace function public.admin_posting_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select jsonb_build_object('has_key', c.zernio_key_id is not null, 'webhook_ready', c.zernio_webhook_id is not null,
    'ready', c.zernio_key_id is not null and c.zernio_webhook_id is not null)
    from public.app_config c where c.id);
end;
$$;
revoke all on function public.admin_posting_config() from public, anon;
grant execute on function public.admin_posting_config() to authenticated;

-- A blank key keeps the saved one. A webhook secret is made once; the Edge Function registers the webhook.
create or replace function public.admin_save_posting_config(new_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.app_config; key_id uuid; secret_id uuid;
begin
  perform public.require_admin();
  select * into c from public.app_config where id for update;
  if new_key is not null and length(trim(new_key)) > 0 then
    if length(trim(new_key)) < 20 then raise exception 'That does not look like a complete API key.'; end if;
    key_id := public.store_secret(c.zernio_key_id, trim(new_key), 'mosscal-zernio');
    update public.app_config set zernio_key_id = key_id, zernio_webhook_id = null where id;
  end if;
  if c.zernio_webhook_secret_id is null then
    secret_id := public.store_secret(null, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'mosscal-zernio-webhook');
    update public.app_config set zernio_webhook_secret_id = secret_id where id;
  end if;
  update public.app_config set updated_at = now(), updated_by = (select auth.uid()) where id;
  return public.admin_posting_config();
end;
$$;
revoke all on function public.admin_save_posting_config(text) from public, anon;
grant execute on function public.admin_save_posting_config(text) to authenticated;

-- For the Edge Functions (service role only).
create or replace function public.posting_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('key', public.read_secret(c.zernio_key_id), 'webhook_secret', public.read_secret(c.zernio_webhook_secret_id),
    'webhook_id', c.zernio_webhook_id)
  from public.app_config c where c.id and c.zernio_key_id is not null;
$$;
revoke all on function public.posting_access() from public, anon, authenticated;
grant execute on function public.posting_access() to service_role;

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
alter table public.clients
  add column if not exists zernio_profile_id text,
  add column if not exists channels jsonb not null default '[]'::jsonb check (jsonb_typeof(channels) = 'array'),
  add column if not exists require_approval boolean not null default true;
grant update (require_approval) on public.clients to authenticated;

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
alter table public.posts
  add column if not exists zernio_post_id text,
  add column if not exists publish_results jsonb not null default '[]'::jsonb check (jsonb_typeof(publish_results) = 'array'),
  add column if not exists publish_error text not null default '',
  add column if not exists published_at timestamptz;
alter table public.posts drop constraint if exists posts_publish_status_check;
alter table public.posts add constraint posts_publish_status_check
  check (publish_status in ('draft', 'scheduled', 'posted', 'partial', 'failed'));
create index if not exists posts_zernio_idx on public.posts(zernio_post_id) where zernio_post_id is not null;

-- Posted by hand: the user marks it, with the live link if they have it. Not for posts Zernio is handling.
create or replace function public.mark_posted(target_post_id uuid, posted boolean, link text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare p public.posts;
begin
  select * into p from public.posts where id = target_post_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Post not found.'; end if;
  if p.zernio_post_id is not null and p.publish_status = 'scheduled' then
    raise exception 'This post is scheduled to go out automatically. Unschedule it first.';
  end if;
  link := trim(coalesce(link, ''));
  if link <> '' and link !~* '^https?://' then link := 'https://' || link; end if;
  if length(link) > 2000 then raise exception 'That link is too long.'; end if;
  if posted then
    update public.posts set publish_status = 'posted', live_url = link, published_at = coalesce(published_at, now()), publish_error = ''
      where id = p.id;
  else
    update public.posts set publish_status = 'draft', live_url = '', published_at = null, publish_results = '[]'::jsonb, zernio_post_id = null
      where id = p.id;
  end if;
end;
$$;
revoke all on function public.mark_posted(uuid, boolean, text) from public, anon;
grant execute on function public.mark_posted(uuid, boolean, text) to authenticated;
