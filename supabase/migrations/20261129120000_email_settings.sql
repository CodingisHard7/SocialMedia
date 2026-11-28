-- Email alerts (client review): Cloudflare Email Service settings, set on the Admin page.
-- The API token lives in Supabase Vault, like the AI keys; only the Edge Functions can read it.
alter table public.app_config
  add column cf_account_id text check (cf_account_id is null or cf_account_id ~ '^[a-f0-9]{32}$'),
  add column cf_email_token_id uuid,
  add column mail_from text check (mail_from is null or mail_from ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- For the Admin page: never the token itself, only whether one is saved.
create or replace function public.admin_email_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select jsonb_build_object('account_id', c.cf_account_id, 'mail_from', c.mail_from,
    'has_token', c.cf_email_token_id is not null,
    'ready', c.cf_account_id is not null and c.cf_email_token_id is not null and c.mail_from is not null)
    from public.app_config c where c.id);
end;
$$;
revoke all on function public.admin_email_config() from public, anon;
grant execute on function public.admin_email_config() to authenticated;

-- Save the settings. A blank token keeps the saved one.
create or replace function public.admin_save_email_config(new_account_id text, new_mail_from text, new_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.app_config; key_id uuid;
begin
  perform public.require_admin();
  select * into c from public.app_config where id for update;
  if new_token is not null and length(trim(new_token)) > 0 then
    if length(trim(new_token)) < 30 then raise exception 'That does not look like a complete API token.'; end if;
    key_id := public.store_secret(c.cf_email_token_id, trim(new_token), 'mosscal-cloudflare-email');
    update public.app_config set cf_email_token_id = key_id where id;
  end if;
  update public.app_config set
    cf_account_id = nullif(lower(trim(coalesce(new_account_id, ''))), ''),
    mail_from = nullif(lower(trim(coalesce(new_mail_from, ''))), ''),
    updated_at = now(), updated_by = (select auth.uid())
  where id;
  return public.admin_email_config();
end;
$$;
revoke all on function public.admin_save_email_config(text, text, text) from public, anon;
grant execute on function public.admin_save_email_config(text, text, text) to authenticated;

-- For the Edge Functions (service role only): the token, to send with.
create or replace function public.email_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('account_id', c.cf_account_id, 'mail_from', c.mail_from, 'token', public.read_secret(c.cf_email_token_id))
  from public.app_config c where c.id and c.cf_email_token_id is not null;
$$;
revoke all on function public.email_access() from public, anon, authenticated;
grant execute on function public.email_access() to service_role;
