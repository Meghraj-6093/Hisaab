# Hisaab: starter prompt for Gemini

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Paste this as your first message in a new chat, with the repo that holds the /docs folder open.

```text
We are building Hisaab, a bill-splitting app for me and my friends: rooms with live chat, bills split in paise, payments through each person's own UPI app, and a ₹10/month Pro plan that we build last.

Stack: one Expo (React Native, TypeScript strict, Expo Router) codebase that builds an Android APK and an Expo web export for iPhone (Add to Home Screen). Sign-in with Clerk through Supabase third-party auth. Supabase Postgres, Realtime, Storage and pg_cron. Vercel Functions in /api of the same repo, plus a plain static download site in /site. Razorpay Subscriptions for Pro, in the last phase only.

All specs are in the /docs folder:
01-start-here.md, 02-prd.md, 03-design-ux.md, 04-architecture.md, 05-database-schema.md, 06-api.md, 07-money-rules.md, 08-security-privacy.md, 09-testing-qa.md, 10-build-roadmap.md.

Rules for the whole project:
1. Before you write any code, read every file in /docs, starting with docs/01-start-here.md. Then reply with a short summary of what you understood and any questions. Write no code in that reply.
2. Follow docs/05-database-schema.md, docs/07-money-rules.md and docs/08-security-privacy.md exactly. Money is always integer paise, never floats. Writes go through the RPC functions the schema doc defines. Every table has RLS using requesting_user_id(). Use the schema doc's SQL as written; do not rewrite or "improve" it.
3. Work on one step of docs/10-build-roadmap.md at a time, only the step I paste or name. Do nothing from later steps.
4. At the end of each step, list every file you created or changed and exactly what I should check on my phone or in Supabase. Then stop and wait until I say "done" before starting anything else.
5. Never put secret keys in the app or in the repo. Only EXPO_PUBLIC_ values go in the app. Secrets (Clerk secret, Supabase service role, Razorpay key secret, Gemini key) live only in Vercel environment variables. Use placeholder names like CLERK_SECRET_KEY; never ask me to paste a real key into this chat.
6. If two docs disagree, follow the "Which doc wins" order in docs/01-start-here.md, and tell me about the conflict.
7. If something is unclear or missing, ask me instead of guessing.
8. Before step 1, ask me which Expo SDK version to use and what the Android package id should be.

Start now with rule 1: read all the docs and give me your summary and questions.
```
