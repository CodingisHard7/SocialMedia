-- Edit tab: changes made by hand (words, sizes, colors, fonts, photo) become a new version, kind 'manual'.
-- The app reads a version's HTML to show a live preview while editing.
alter table public.design_runs drop constraint design_runs_kind_check;
alter table public.design_runs add constraint design_runs_kind_check check (kind in ('design', 'style', 'edit', 'manual'));
grant select (html) on public.design_runs to authenticated;
