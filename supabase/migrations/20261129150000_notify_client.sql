-- "Notify client": the user emails the client about one post, on demand.
-- Who gets it: up to 5 addresses per client. When it last went out: posts.review_notified_at.
alter table public.clients add column if not exists review_emails text[] not null default '{}'
  check (cardinality(review_emails) <= 5);
grant update (review_emails) on public.clients to authenticated;

alter table public.posts add column if not exists review_notified_at timestamptz;
