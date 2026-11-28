-- Chat edits: "make the logo smaller" on one design makes a new version (kind 'edit').
--   parent_id    the version that was edited
--   instruction  what the user asked for
--   reply        the AI's answer (a version is only made when something changed)
alter table public.design_runs drop constraint design_runs_kind_check;
alter table public.design_runs add constraint design_runs_kind_check check (kind in ('design', 'style', 'edit'));
alter table public.design_runs
  add column parent_id uuid references public.design_runs(id) on delete set null,
  add column instruction text check (length(instruction) <= 1000),
  add column reply text check (length(reply) <= 2000);
create index design_runs_parent_idx on public.design_runs(parent_id);
grant select (parent_id, instruction, reply) on public.design_runs to authenticated;
