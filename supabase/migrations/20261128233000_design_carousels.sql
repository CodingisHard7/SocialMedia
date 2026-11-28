-- Carousel designs: one run holds every slide, so a version is always the whole carousel.
--   slides       [{png_key, photo_key, photo_ai}] in order; png_key/photo_key on the run mirror slide 1
--   slide_html   each slide's HTML (read on demand, like html)
--   slide_index  for chat and hand edits: which slide of the parent changed
--   photo_keys   "Design with my images": the user's photos, in order
alter table public.design_runs
  add column slides jsonb check (slides is null or (jsonb_typeof(slides) = 'array' and jsonb_array_length(slides) between 1 and 10)),
  add column slide_html text[] check (slide_html is null or (cardinality(slide_html) <= 10 and length(array_to_string(slide_html, '')) <= 1000000)),
  add column slide_index smallint check (slide_index between 0 and 9),
  add column photo_keys text[] check (photo_keys is null or cardinality(photo_keys) <= 10);
grant select (slides, slide_html, slide_index, photo_keys) on public.design_runs to authenticated;
