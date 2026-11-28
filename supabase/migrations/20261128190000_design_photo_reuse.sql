-- "Try another" keeps the last AI photo when the art director was happy with it.
--   photo_ok   the reviewer's verdict on the photo itself (separate from the layout)
--   new_photo  the user asked for a fresh photo on this run
alter table public.design_runs
  add column photo_ok boolean,
  add column new_photo boolean not null default false;
grant select (photo_ok, new_photo) on public.design_runs to authenticated;
