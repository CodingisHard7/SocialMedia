-- "Design with AI image" vs "Design with my image".
--   photo_mode  auto = the post's photo if it has one, else an AI photo (older runs)
--               ai   = always an AI photo
--               own  = the user's photo in photo_key, framed by the designer
alter table public.design_runs
  add column photo_mode text not null default 'auto' check (photo_mode in ('auto', 'ai', 'own'));
grant select (photo_mode) on public.design_runs to authenticated;
