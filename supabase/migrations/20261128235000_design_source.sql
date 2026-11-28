-- What the post said when a design was made (topic, headline, caption, art direction, type, format),
-- so the app can warn when the post has changed since.
alter table public.design_runs
  add column source jsonb check (source is null or (jsonb_typeof(source) = 'object' and length(source::text) <= 20000));
grant select (source) on public.design_runs to authenticated;
