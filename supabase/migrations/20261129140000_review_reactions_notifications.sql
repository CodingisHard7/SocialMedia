-- Review link v2: emoji reactions on chat messages, and the user's notifications page.

-- Reactions: [{emoji, by: 'client'|'team', name}], one per person per message.
alter table public.review_messages
  add column reactions jsonb not null default '[]'::jsonb check (jsonb_typeof(reactions) = 'array' and jsonb_array_length(reactions) <= 30);

-- The user reacts to a message on one of their posts (the same emoji again removes it).
create or replace function public.react_review_message(target_message_id uuid, emoji text, reactor_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.review_messages; who text := left(coalesce(nullif(trim(reactor_name), ''), 'Team'), 80); mine jsonb; rest jsonb;
begin
  if emoji not in ('❤️', '👍', '👎', '😂', '‼️', '❓') then raise exception 'Unknown reaction' using errcode = 'P0001'; end if;
  select * into m from public.review_messages where id = target_message_id and user_id = (select auth.uid()) for update;
  if m.id is null then raise exception 'Message not found.' using errcode = 'P0001'; end if;
  select r into mine from jsonb_array_elements(m.reactions) r where r->>'by' = 'team' limit 1;
  select coalesce(jsonb_agg(r), '[]'::jsonb) into rest from jsonb_array_elements(m.reactions) r where r->>'by' <> 'team';
  if mine is null or mine->>'emoji' <> emoji then
    rest := rest || jsonb_build_array(jsonb_build_object('emoji', emoji, 'by', 'team', 'name', who));
  end if;
  update public.review_messages set reactions = rest where id = m.id;
  return rest;
end;
$$;
revoke all on function public.react_review_message(uuid, text, text) from public, anon;
grant execute on function public.react_review_message(uuid, text, text) to authenticated;

-- When the user last opened Notifications (for the badge).
alter table public.account_settings add column notifications_seen_at timestamptz not null default now();
grant update (notifications_seen_at) on public.account_settings to authenticated;
