-- "Notify client" only when there's something new: a saved change (version), a new message from
-- the user, or the post was (re)sent for review since the last email.
alter table public.posts add column if not exists review_notified_version integer;
