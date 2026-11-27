-- Advisor follow-ups for the foundation migration.
create index if not exists billing_accounts_plan_idx on public.billing_accounts(plan_id);

-- Supabase's RLS auto-enable helper should not be callable through the API.
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
