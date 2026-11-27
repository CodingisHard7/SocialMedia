# Project notes for Claude

- Owner: Ilan. He does not code; explain outcomes in plain language, keep replies short.
- Working name "Mosscal" (repo is SocialMedia). The name lives in `src/lib/app.js`, `index.html` and `public/manifest.webmanifest`.
- **Mobile first.** Every screen must be excellent on a phone (375px wide) before desktop: 44px tap targets, 16px inputs, safe areas, bottom tab bar, full-screen editors. It will become an installable app. Check phone layout for every change.
- Live at https://mosscal.ilanborowski.com (Cloudflare Worker, deploys on push to main).
- Mike (`~/mike`) and Quill & Ladder (`CodingisHard7/cv-tailor-supabase`) are reference only. Never change them from this project.
- Use the glossary in README.md. Social profiles are "channels" in the product, never "accounts".
- Supabase project id: `bnisttontdosjgdwpeff`. Every schema change is a new file in `supabase/migrations` AND applied to the project; run the security and performance advisors after.
- Plan limits are enforced in the database (`enforce_client_limits` trigger, RLS), not only in the UI.
- Before committing: `npm test`, `npm run lint`, `npm run build`.
