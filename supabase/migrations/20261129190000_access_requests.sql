-- Landing page: "Request early access" while sign-ups are closed. Written by the access-request
-- Edge Function (service role); admins read them on the Admin page.
create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  email text not null check (length(email) between 3 and 254),
  business text not null default '' check (length(business) <= 160),
  clients text not null default '' check (length(clients) <= 20),
  message text not null default '' check (length(message) <= 2000),
  status text not null default 'new' check (status in ('new', 'invited', 'declined')),
  created_at timestamptz not null default now()
);
create index if not exists access_requests_email_idx on public.access_requests(lower(email), created_at desc);
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;

create or replace function public.admin_access_requests()
returns setof public.access_requests language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query select * from public.access_requests order by created_at desc limit 200;
end;
$$;
revoke all on function public.admin_access_requests() from public, anon;
grant execute on function public.admin_access_requests() to authenticated;

create or replace function public.admin_set_access_request(target_id uuid, new_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  if new_status not in ('new', 'invited', 'declined') then raise exception 'Unknown status.'; end if;
  update public.access_requests set status = new_status where id = target_id;
end;
$$;
revoke all on function public.admin_set_access_request(uuid, text) from public, anon;
grant execute on function public.admin_set_access_request(uuid, text) to authenticated;

-- Who to tell about a new request (service role only).
create or replace function public.admin_emails()
returns setof text language sql stable security definer set search_path = '' as $$
  select u.email from auth.users u join public.user_roles r on r.user_id = u.id where r.role = 'admin' and u.email is not null;
$$;
revoke all on function public.admin_emails() from public, anon, authenticated;
grant execute on function public.admin_emails() to service_role;
