# Project notes for Claude

- Owner: Ilan. He does not code; explain outcomes in plain language, keep replies short.
- Working name "SocialMedia" until a product name is chosen. Keep the name in one place where possible (AuthShell, AppLayout, index.html).
- Mike (`~/mike`) and Quill & Ladder (`CodingisHard7/cv-tailor-supabase`) are reference only. Never change them from this project.
- Use the glossary in README.md. Social profiles are "channels" in the product, never "accounts".
- Supabase project id: `bnisttontdosjgdwpeff`. Every schema change is a new file in `supabase/migrations` AND applied to the project; run the security and performance advisors after.
- Plan limits are enforced in the database (`enforce_client_limits` trigger, RLS), not only in the UI.
- Before committing: `npm test`, `npm run lint`, `npm run build`.
