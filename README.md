# SocialMedia (working name)

A content calendar for freelance social media managers: plan a client's month with AI, build on-brand posts, get client sign-off through a no-login link, and publish to Instagram, Facebook, LinkedIn and TikTok.

Spun out of the Content Calendar feature in Mike. The product plan lives in the "Content Calendar SaaS — Product & Build Plan" doc.

## Stack

- **App:** React + Vite + Tailwind (shadcn/ui), served by a Cloudflare Worker (`worker/`, `wrangler.jsonc`).
- **Accounts and data:** Supabase (Auth, Postgres, Edge Functions) — project `bnisttontdosjgdwpeff`.
- **Billing:** Paddle (plans by client count + Posting add-on per client).
- **Posting:** Zernio (Phase 3).

## Local setup

1. `cp .env.example .env.local`
2. `npm install`
3. `npm run dev` → http://localhost:5175

## Checks

- `npm test` — unit tests
- `npm run lint`
- `npm run build`

## Layout

- `src/pages` — screens (Clients, Plans, Settings, auth pages)
- `src/api/backend.js` — every call to Supabase goes through here
- `supabase/migrations` — database schema (apply in order)
- `supabase/functions` — Edge Functions (`billing`, `paddle-webhook`)

## Glossary

User (the freelancer) · Account (their login + subscription) · Client (a business they manage; plans cap these) · Reviewer (approves via no-login link) · Channel (a client's social profile; the Posting add-on covers up to 4 per client).
