-- Admin page: key fields start empty and show "saved". Leaving one empty keeps what's saved.
create or replace function public.admin_save_drive_config(new_client_id text, new_api_key text, new_app_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.app_config set
    google_client_id = coalesce(nullif(trim(coalesce(new_client_id, '')), ''), google_client_id),
    google_api_key = coalesce(nullif(trim(coalesce(new_api_key, '')), ''), google_api_key),
    google_app_id = nullif(regexp_replace(coalesce(new_app_id, ''), '\D', '', 'g'), ''),
    updated_at = now(), updated_by = (select auth.uid())
  where id;
  return public.drive_config();
end;
$$;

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
    cf_account_id = coalesce(nullif(lower(trim(coalesce(new_account_id, ''))), ''), cf_account_id),
    mail_from = nullif(lower(trim(coalesce(new_mail_from, ''))), ''),
    updated_at = now(), updated_by = (select auth.uid())
  where id;
  return public.admin_email_config();
end;
$$;
