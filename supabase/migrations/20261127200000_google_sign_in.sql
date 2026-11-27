-- Google sign-in: Google sends the person's name as "name" (or "full_name"); use either for the profile.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  first_user boolean;
  trial public.plans;
begin
  perform pg_catalog.pg_advisory_xact_lock(1122334455);
  select not exists (select 1 from public.user_roles where role = 'admin') into first_user;
  select * into trial from public.plans where id = 'trial';

  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''),
    left(coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'name', ''), ''), 200));
  insert into public.user_roles (user_id, role)
  values (new.id, case when first_user then 'admin' else 'user' end);
  insert into public.account_settings (user_id) values (new.id);
  insert into public.ai_settings (user_id) values (new.id);
  insert into public.billing_accounts (user_id, plan_id, subscription_status, trial_ends_at, ai_credit_balance, admin_unlimited)
  values (new.id, 'trial', 'trialing', now() + make_interval(days => trial.trial_days), trial.monthly_ai_credits, first_user);
  insert into public.credit_ledger (user_id, amount, reason, source_id)
  values (new.id, trial.monthly_ai_credits, 'signup', 'signup:' || new.id::text);
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
