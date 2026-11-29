-- "Notify client" emails the client's Reviewers (rules.client_contacts), so the separate
-- client email list isn't needed.
alter table public.clients drop column if exists review_emails;
