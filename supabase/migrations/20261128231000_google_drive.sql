-- Google Drive import: the Google Picker needs three public values from the Google Cloud project.
-- They are not secrets (the browser sees them), but only admins may change them.
create table public.app_config (
  id boolean primary key default true check (id),
  google_client_id text,
  google_api_key text,
  google_app_id text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.app_config enable row level security;
insert into public.app_config (id) values (true);
create index app_config_updated_by_idx on public.app_config (updated_by);

-- Signed-in users read the Drive settings; empty means Drive isn't set up.
create or replace function public.drive_config()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('client_id', c.google_client_id, 'api_key', c.google_api_key, 'app_id', c.google_app_id,
    'ready', coalesce(c.google_client_id, '') <> '' and coalesce(c.google_api_key, '') <> '')
  from public.app_config c where c.id and (select auth.uid()) is not null;
$$;
revoke all on function public.drive_config() from public, anon;
grant execute on function public.drive_config() to authenticated;

create or replace function public.admin_save_drive_config(new_client_id text, new_api_key text, new_app_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.app_config set
    google_client_id = nullif(trim(coalesce(new_client_id, '')), ''),
    google_api_key = nullif(trim(coalesce(new_api_key, '')), ''),
    google_app_id = nullif(regexp_replace(coalesce(new_app_id, ''), '\D', '', 'g'), ''),
    updated_at = now(), updated_by = (select auth.uid())
  where id;
  return public.drive_config();
end;
$$;
revoke all on function public.admin_save_drive_config(text, text, text) from public, anon;
grant execute on function public.admin_save_drive_config(text, text, text) to authenticated;
