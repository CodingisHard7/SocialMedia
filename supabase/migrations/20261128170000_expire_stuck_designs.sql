-- A design run that stops reporting (e.g. the workflow hit a Cloudflare limit) must not stay
-- "running" forever: after 25 minutes it is marked failed and its credits are refunded.
create extension if not exists pg_cron;

create or replace function public.expire_stale_design_runs()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in
    update public.design_runs
       set status = 'failed', step = 'Failed', error = 'This took too long and was stopped. Please try again.'
     where status = 'running' and updated_at < now() - interval '25 minutes'
     returning id, user_id, client_id, kind, credits, managed
  loop
    n := n + 1;
    if r.managed and r.credits > 0 then
      perform public.refund_ai_credits(r.user_id, r.credits, case r.kind when 'design' then 'Design stopped' else 'Style guide stopped' end);
    end if;
    if r.kind = 'style' then
      update public.client_styles set status = 'failed', error = 'This took too long and was stopped. Please try again.'
       where client_id = r.client_id and status = 'building';
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.expire_stale_design_runs() from public, anon, authenticated;

select cron.schedule('expire-stale-design-runs', '*/5 * * * *', 'select public.expire_stale_design_runs()');
