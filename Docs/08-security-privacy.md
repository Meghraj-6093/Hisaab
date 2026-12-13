# Hisaab: security and privacy

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

This doc explains how Hisaab keeps people's data and money-related details safe: who we guard against, how login works, how the database refuses bad requests, where every key lives, how the server functions check what they receive, what personal data we keep and for how long, and what to check before each build phase and each release. It is built from the tested SQL migrations (001 to 005), the test script and the settled decisions. If this doc disagrees with another Doc, the other Doc wins on its own topic: **Hisaab: database schema and security rules** wins on tables, policies, functions and error codes; **Hisaab: money rules and settle-up algorithm** wins on maths; **Hisaab: product requirements (PRD)** wins on behaviour; **Hisaab: design and UX spec** wins on screens and wording; **Hisaab: system architecture** wins on file layout and request shapes.

## How to use this doc with an AI coding assistant

- Paste this whole doc into the assistant once, before the build prompts for any phase. Say: "Treat this as rules. Do not weaken any of them without asking me."
- When a build prompt touches login, the database, /api, keys, payments or personal data, paste the matching section again and add: "Check your code against this section and list anything that breaks it."
- At the end of every phase, paste the checklist for that phase (section 10) and ask the assistant to tick each line with proof (a file path, a test result or a screenshot).
- Never paste real keys into the assistant. Use the placeholder names in this doc, like RAZORPAY\_KEY\_SECRET.
- If the assistant suggests `auth.uid()`, direct table writes from the app, a public storage bucket, `service_role` in app code, or turning RLS off "to make it work", say no. The fix is always in the RPC function or the policy.

## 1. What we protect and from whom

Things worth protecting: people's UPI IDs and names, who owes whom, chat messages, receipt photos, push tokens, Pro subscription status, and the keys that run the server.

| Threat | What they might try | What stops them |
| --- | --- | --- |
| A curious room member | Read other rooms, edit someone else's bill, confirm a payment meant for someone else, delete chat history, see another member's push token | RLS limits every read to rooms they are in. Bills can only be changed by their creator (`not_creator`). Only the receiver can confirm (`not_receiver`). Messages cannot be updated or deleted. Push tokens are readable only by their owner. |
| A stranger guessing invite codes | Try many 6-character codes to find a room | Codes use 32 characters (A-H, J-N, P-Z, 2-9), so there are about 1.07 billion codes. `room_preview` and `join_room` both log a try in `join_attempts` and refuse after 20 tries per hour per person (`too_many_join_attempts`). Owners can make a new code with `rotate_invite_code`. Archived rooms cannot be joined. |
| Someone with a stolen phone | Open the app, read rooms, mark a payment as received | Android screen lock is the first defence. Clerk sessions can be revoked from the Clerk dashboard. Delete that user's rows in `push_tokens` so pushes stop. A thief can only act as that one user, and money never moves inside Hisaab. |
| A fake Razorpay webhook | Post a made-up `subscription.activated` event to get Pro free | `/api/razorpay/webhook` checks an HMAC-SHA256 signature of the raw body with RAZORPAY\_WEBHOOK\_SECRET, timing-safe. No valid signature, no change. Repeated events are ignored through `webhook_events`. |
| A malicious app build calling Supabase directly with the anon key | Insert bills with wrong shares, give themselves Pro, insert system messages, read other rooms | The anon key only identifies the project. Every table has RLS. Direct insert, update and delete are revoked on all money tables; writes go through security definer RPCs that check the caller, membership and totals. `subscriptions` is written only by the server with the service role. Chat inserts must be `kind = 'text'` from the caller's own id. |
| Leaked keys | Use CLERK\_SECRET\_KEY, SUPABASE\_SERVICE\_ROLE\_KEY or RAZORPAY\_KEY\_SECRET to bypass everything | Server keys live only in Vercel env vars, never in git or the app bundle. Section 5 has rotation steps for each key. |
| A spoofed UPI ID change to redirect payments | Change their own UPI ID to someone else's, or trick friends into paying a new ID | A user can only change their own profile row. Every UPI ID change posts "X changed their UPI ID" in every active shared room. The Pay screen shows the receiver's `upi_name`, and the payer's UPI app shows the bank's registered name before they approve. Each payment keeps a copy of the UPI ID used (`to_upi_id`). |

Out of scope for this personal app: attacks on Clerk, Supabase, Vercel, Razorpay or Google themselves, and a fully compromised phone (malware with root access).

## 2. Login and identity

### 2.1 Clerk on the device

- Package: `@clerk/clerk-expo`. Sign-in methods: Google through `useSSO`, and email codes. Turn off passwords in the Clerk dashboard so there is nothing to leak or reuse.
- `ClerkProvider` in `app/_layout.tsx` gets `publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY}` and `tokenCache` from `@clerk/clerk-expo/token-cache`. On Android this stores the session in `expo-secure-store` (Android Keystore backed). On the web export, Clerk manages its own session; Hisaab stores nothing extra.
- Never copy a Clerk token into AsyncStorage, logs, React Query cache keys, Sentry-style reporters or chat. Get a fresh token with `getToken()` each time you need one; Clerk caches and refreshes it.
- `lib/guard.ts` sends signed-out users to `app/index.tsx` (login) and users without a profile to `app/onboarding.tsx`. The guard is for the user's comfort only. The real checks are in the database and in /api.

### 2.2 Supabase trusts Clerk tokens (third-party auth)

- In the Clerk dashboard, turn on the Supabase integration so session tokens carry `"role": "authenticated"`.
- In the Supabase dashboard, Authentication, add Clerk as a third-party auth provider with your Clerk domain. Supabase then checks the token signature itself.
- `lib/supabase.ts` `useSupabase()` creates the client with the anon key and passes the Clerk token on every request:

```ts
// lib/supabase.ts
import { createClient } from '@supabase/supabase-js';
import { useAuth } from '@clerk/clerk-expo';
import { useMemo } from 'react';

export function useSupabase() {
  const { getToken } = useAuth();
  return useMemo(() => createClient(
    process.env.EXPO_PUBLIC_SUPABASE_URL!,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
    { accessToken: async () => (await getToken()) ?? null }
  ), [getToken]);
}
```

### 2.3 requesting\_user\_id()

Clerk ids are text like `user_2abc...`, not UUIDs, so `auth.uid()` does not work. Every policy and RPC uses this function from 001:

```sql
create or replace function public.requesting_user_id()
returns text language sql stable
set search_path = ''
as $$ select nullif(auth.jwt() ->> 'sub', '') $$;
```

Every RPC starts with `if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;` so a call with only the anon key (no Clerk token) gets nothing. All policies are `to authenticated`, so the `anon` role reads nothing.

### 2.4 Server checks with @clerk/backend

Every /api endpoint except the webhook, the cron and the DB hook starts with `requireUser(req)` from `api/_lib/auth.ts`:

```ts
// api/_lib/auth.ts
import { verifyToken } from '@clerk/backend';
import type { VercelRequest } from '@vercel/node';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function requireUser(req: VercelRequest): Promise<{ userId: string; token: string }> {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new HttpError(401, 'unauthorized', 'Please sign in again.');
  try {
    const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY! });
    if (!payload.sub) throw new Error('no sub');
    return { userId: payload.sub, token };
  } catch {
    throw new HttpError(401, 'unauthorized', 'Please sign in again.');
  }
}
```

Rules: the user id always comes from the verified token, never from the request body. `verifyToken` also checks expiry. If you later add `authorizedParties`, test it on the APK, the iPhone web app and Expo Go before shipping, because native tokens may carry a different `azp`.

## 3. Database security

### 3.1 The rules in one place

1. RLS is on for every table in `public` (and on `storage.objects`). Tables with no policy at all (`join_attempts`, `webhook_events`, `receipt_scans`, `reminder_log`) are invisible to the app.
2. The app writes only through RPC functions. The one exception is a plain chat message insert, checked by the `messages_insert` policy.
3. Every RPC is `security definer` with `set search_path = ''` and uses fully qualified names (`public.rooms`, `extensions.gen_random_bytes`). This stops a caller from planting a look-alike function or table earlier in the search path.
4. Direct `insert, update, delete` are revoked from `anon, authenticated` on rooms, room\_members, expenses, expense\_shares, expense\_items, expense\_item\_people, payments, subscriptions, recurring\_bills and recurring\_bill\_people. `update, delete` are revoked on messages. `all` is revoked on webhook\_events, receipt\_scans and reminder\_log.
5. Internal helpers cannot be called from the app: `execute` is revoked from `public, anon, authenticated` on `_create_expense_as`, `_write_expense_parts`, `note_join_attempt`, `net_in_room`, `run_recurring_bills`, `is_pro`, `active_room_count`, `assert_room_slot`, `assert_feature`, `is_member_of`, `gen_invite_code`, `display_name_of`. The server can still call `is_pro` and `is_member_of` with the service role.
6. Errors are raised as short codes (`not_a_member`, `shares_do_not_add_up` ...). The app maps them to friendly text in `lib/errors.ts` `dbErrorText()`. The full list with wording is in **Hisaab: database schema and security rules**.

### 3.2 Who can read and write what

| Table | Read (select) | Write |
| --- | --- | --- |
| profiles | Your own row, and anyone you share a room with (`shares_room_with`) | Insert your own row only (`id = requesting_user_id()`). Update your own row, and only the columns `display_name, upi_id, upi_name` (004) and `auto_remind, remind_every_days` (005). No delete; `delete_my_account()` soft-deletes. |
| rooms | Members of that room | RPC only: `create_room`, `update_room` (owner), `rotate_invite_code` (owner), `archive_room` (owner, room settled) |
| room\_members | Members of that room | RPC only: `create_room`, `join_room`, `remove_member` (owner, member settled), `leave_room` (you, settled) |
| messages | Members of that room | Insert: member, `sender_id` is you, `kind = 'text'`, no `expense_id` or `payment_id`, room not archived, at most 30 a minute. System, bill and payment messages are written only by RPCs and triggers. No update or delete. |
| expenses, expense\_shares, expense\_items, expense\_item\_people | Members of the bill's room | RPC only: `create_expense` (member, room not archived), `update_expense` and `delete_expense` (creator only) |
| payments | Members of that room | RPC only: `record_payment` (payer), `confirm_payment` (receiver), `cancel_payment` (payer, while pending), `record_cash_received` (receiver) |
| push\_tokens | Your own tokens | Insert or move through `save_push_token(token, platform)`. Delete your own. The server reads others' tokens with the service role. |
| join\_attempts | Nobody | Only `note_join_attempt`, called inside `room_preview` and `join_room` |
| subscriptions | Your own row | Server only (service role): `/api/pro/subscribe` and the webhook |
| webhook\_events, receipt\_scans, reminder\_log | Nobody | Server only (service role) |
| recurring\_bills, recurring\_bill\_people | Members of that room | RPC only: `create_recurring_bill`, `set_recurring_bill_active` (Pro). `run_recurring_bills()` runs from pg\_cron only. |
| storage.objects, bucket `receipts` | Members of the room named by the first folder in the path | Upload: member of that room and Pro (`i_am_pro()`). No update or delete policy, so files cannot be overwritten or removed from the app. |

Note: a UPI ID is readable by everyone you share a room with. That is on purpose: friends need it to pay you. Once you leave every room you shared with someone, they can no longer read your profile; old bills still show your name through `display_name_of`.

### 3.3 How membership is checked

- `is_room_member(room)` (used in policies) checks the caller via `requesting_user_id()`. `is_room_owner(room)` adds `role = 'owner'`. `shares_room_with(other)` joins room\_members twice. All three are `security definer` so policies on room\_members do not loop back on themselves.
- `is_member_of(room, user)` is the internal version used inside RPCs to check other people too (payer is a member, every share user is a member). It is not callable by the app.
- Every RPC that touches a room checks membership first, then archived state, then the action's own rules. Example from `record_payment`: both the payer and the receiver must be members, and the room must not be archived.

### 3.4 Safe retries (idempotency)

- `expenses.client_request_id` and `payments.client_request_id` are unique UUIDs set by the app (`lib/ids.ts`). If the same request arrives twice (bad network, double tap), the RPC finds the earlier row for the same creator and returns its id instead of making a second bill or payment.
- Make one `client_request_id` when the form opens, keep it in component state, and reuse it for every retry of that one submit. Make a new one only after success.
- Recurring bills use `md5(bill_id || next_run_on)::uuid` as the request id, so a cron that runs twice in a day cannot add the same month twice.
- The Razorpay webhook is idempotent through `webhook_events.event_id` (section 6.1).

### 3.5 Rate limits and caps

| Limit | Where enforced | Error code |
| --- | --- | --- |
| 30 chat messages per minute per person | trigger `messages_rate_limit` runs `limit_message_rate()` before insert | `too_many_messages` |
| Message length 1 to 2000 characters | check on `messages.body` | constraint error |
| 20 join or preview tries per hour per person | `note_join_attempt()` inside `room_preview` and `join_room` | `too_many_join_attempts` |
| Free plan: 3 active rooms | `assert_room_slot()` in `create_room` and `join_room` | `room_limit_reached` |
| Pro-only features | `assert_feature()` (item splits, receipt path, recurring, charts, export) | `pro_required` |
| 30 receipt scans per day per user | `/api/receipt/scan` counts `receipt_scans` rows from the last 24 hours | server error `too_many_scans` |
| Receipt file 5 MB, jpeg/png/webp | bucket settings | storage error |
| UPI payment ₹1 to ₹1,00,000; cash ₹1 to ₹10,00,000 | check on `payments.amount_paise` | constraint error |
| Reminders once per room per 3 or 7 days | `/api/cron/reminders` reads `reminder_log` | none (skipped silently) |

A wrong code in `join_room` returns `null` instead of raising, so the logged attempt is kept (a raise would roll it back). The app shows "No room with that code" when it gets `null`.

### 3.6 Invite codes

- `gen_invite_code()` picks 6 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` using `extensions.gen_random_bytes`. 256 is a multiple of 32, so every character is equally likely. It loops until the code is unused.
- The table check `invite_code ~ '^[A-HJ-NP-Z2-9]{6}$'` refuses anything else.
- `rotate_invite_code(room_id)` (owner only) replaces the code and posts "X made a new invite code. The old one no longer works." Tell owners to do this if a code was shared somewhere public.
- Codes are matched after removing spaces and upper-casing, so "ab12 cd" works.

### 3.7 Prove it with the test script

`supabase/tests/test_rls.sql` runs 51 checks as different users (it sets `request.jwt.claims` with a fake `sub`). Run it on a throwaway local database after 001 to 005 (the 000 stub is for local runs only, never on the real project). All 51 must print PASS. When you add a policy or RPC, add a check that a non-member is refused.

## 4. Secrets and keys

### 4.1 Public values (safe in the app)

| Name | Why it is safe |
| --- | --- |
| EXPO\_PUBLIC\_CLERK\_PUBLISHABLE\_KEY | Only names your Clerk instance. Cannot sign anyone in by itself. |
| EXPO\_PUBLIC\_SUPABASE\_URL | A project address. |
| EXPO\_PUBLIC\_SUPABASE\_ANON\_KEY | Only says "this is the Hisaab project". With no Clerk token it has the `anon` role, which RLS gives nothing. With a Clerk token it acts as that one user, and RLS plus RPC checks decide what that user may do. This is why RLS on every table is not optional. |
| EXPO\_PUBLIC\_WEBAPP\_URL, EXPO\_PUBLIC\_SITE\_URL, EXPO\_PUBLIC\_APK\_URL | Public web addresses. |

Anything starting with `EXPO_PUBLIC_` is copied into the app bundle in plain text. Never give a secret that prefix.

### 4.2 Server-only secrets

| Name | Used by | Stored in |
| --- | --- | --- |
| CLERK\_SECRET\_KEY | `requireUser`, deleting the Clerk user | Vercel env (hisaab-app) |
| SUPABASE\_URL | `api/_lib/admin.ts` | Vercel env |
| SUPABASE\_SERVICE\_ROLE\_KEY | `api/_lib/admin.ts` only | Vercel env |
| RAZORPAY\_KEY\_ID, RAZORPAY\_KEY\_SECRET | `/api/pro/subscribe`, `/api/pro/cancel` | Vercel env |
| RAZORPAY\_PLAN\_ID | `/api/pro/subscribe` | Vercel env |
| RAZORPAY\_WEBHOOK\_SECRET | `/api/razorpay/webhook` | Vercel env, and the webhook settings in Razorpay |
| GEMINI\_API\_KEY, GEMINI\_MODEL | `/api/receipt/scan` | Vercel env |
| CRON\_SECRET | `/api/cron/reminders` | Vercel env (Vercel Cron sends it automatically) |
| HOOK\_SECRET | `/api/hooks/message` | Vercel env, and the header of the Supabase database webhook |

Where each value goes:

- Local: `.env` in the repo root (public values for Expo; server values only if you run `vercel dev`).
- Vercel project hisaab-app: all public values and all server values, for Production and Preview.
- EAS: only the `EXPO_PUBLIC_` values, as EAS environment variables for the `preview` profile, so the APK build has them. Never add server secrets to EAS.
- The /site Vercel project needs no secrets at all.

### 4.3 Never in git

`.gitignore` must contain:

```gitignore
.env
.env.*
!.env.example
*.keystore
*.jks
credentials.json
```

`.env.example` lists every name with an empty value or a placeholder, so the assistant and future-you know what is needed:

```dotenv
# Public (app bundle, Vercel, EAS)
EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_REPLACE_ME
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=REPLACE_ME
EXPO_PUBLIC_WEBAPP_URL=https://hisaab-app.vercel.app
EXPO_PUBLIC_SITE_URL=https://YOUR-SITE.vercel.app
EXPO_PUBLIC_APK_URL=https://github.com/YOUR-USER/hisaab/releases/latest/download/hisaab.apk

# Server only (Vercel). Never prefix with EXPO_PUBLIC_.
CLERK_SECRET_KEY=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_PLAN_ID=
RAZORPAY_WEBHOOK_SECRET=
GEMINI_API_KEY=
GEMINI_MODEL=
CRON_SECRET=
HOOK_SECRET=
```

Before the first commit, run `git status` and make sure `.env` is not listed. If a secret was ever committed, treat it as leaked (rotate it); deleting the file later does not remove it from history.

Make CRON\_SECRET and HOOK\_SECRET long random strings, for example `openssl rand -hex 32`.

### 4.4 If a key leaks: what to do

For every rotation: make the new value, put it in Vercel env (and the other place listed), redeploy hisaab-app, test the feature, then delete the old value at the provider.

| Key | Steps |
| --- | --- |
| CLERK\_SECRET\_KEY | Clerk dashboard, API keys: create a new secret key, update Vercel, redeploy, delete the old key. Check Clerk users for strange sessions and revoke them. |
| SUPABASE\_SERVICE\_ROLE\_KEY | Supabase dashboard, Project Settings, API keys: create a new secret key and remove the old one. If the project still uses the older JWT-style keys, rolling them also changes the anon key, so also update EXPO\_PUBLIC\_SUPABASE\_ANON\_KEY in Vercel and EAS, rebuild the APK and redeploy the web app. Then check tables like subscriptions and payments for odd rows. |
| RAZORPAY\_KEY\_SECRET (and KEY\_ID) | Razorpay dashboard, Account and Settings, API keys: regenerate. Update both values in Vercel, redeploy. Look at recent subscriptions for ones you did not create. |
| RAZORPAY\_WEBHOOK\_SECRET | Razorpay dashboard, Webhooks: edit the Hisaab webhook and set a new secret. Update Vercel at the same time and redeploy. Events signed with the old secret will fail; Razorpay retries them. |
| GEMINI\_API\_KEY | Google AI Studio: delete the key, make a new one, update Vercel. Check usage for spikes. |
| CRON\_SECRET | New random value in Vercel, redeploy. Vercel Cron sends the new value from the next run. |
| HOOK\_SECRET | New random value in Vercel and in the Supabase database webhook's `x-hisaab-hook-secret` header, then redeploy. Send a test chat message to check pushes. |
| EXPO\_PUBLIC\_\* values | Public by design, nothing to rotate. If someone misuses the anon key, the fix is a tighter policy, not a new key. |
| Android signing keystore | See section 8.1. A leaked keystore lets someone sign a fake update; a lost one stops real updates. |

## 5. Server functions (/api)

### 5.1 Shared rules for every endpoint

- Start with the right check: `requireUser(req)` for user endpoints, the signature for the webhook, the Bearer secret for the cron, the hook header for the DB webhook. Do the check before reading anything else from the body.
- Accept only the expected method (`POST`, or `GET` for the cron). Anything else: 405 `method_not_allowed`.
- Validate the body by hand (or with a small schema): exact field names, types, lengths. Reject unknown shapes with 400 `bad_request`.
- Every error uses `sendError(res, status, code, message)` from `api/_lib/http.ts` and looks like `{ "error": { "code": "...", "message": "..." } }`. Messages are short and plain. Never include stack traces, SQL text, Razorpay or Gemini responses, key names or other users' data.

| Status | Code (server side) | When |
| --- | --- | --- |
| 400 | bad\_request | Wrong body shape or value |
| 401 | unauthorized | Missing or bad Clerk token, cron secret or hook secret |
| 401 | bad\_signature | Razorpay signature check failed |
| 403 | not\_a\_member | User is not in the room |
| 403 | pro\_required | Feature needs Pro |
| 405 | method\_not\_allowed | Wrong HTTP method |
| 409 | not\_settled | Account delete while a room is unsettled |
| 429 | too\_many\_scans | More than 30 scans in 24 hours |
| 502 | scan\_failed | Gemini gave no usable answer |
| 500 | internal | Anything unexpected (log it, show a generic message) |

If **Hisaab: system architecture** lists different server codes, use that list.

### 5.2 Comparing secrets safely

Use one helper for every secret compare, so timing does not leak how many characters matched:

```ts
// api/_lib/http.ts
import crypto from 'node:crypto';

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
```

### 5.3 Razorpay webhook: POST /api/razorpay/webhook

- Turn off automatic body parsing for this file and read the raw bytes with `readRawBody(req)`. The signature is over the exact bytes Razorpay sent; parsed and re-stringified JSON will not match.
- Compute `HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)` as hex and compare with the `x-razorpay-signature` header using `safeEqual`.
- Only after the signature passes: `JSON.parse` the body.

```ts
// api/razorpay/webhook.ts (core of it)
export const config = { api: { bodyParser: false } };

const raw = await readRawBody(req);
const sig = String(req.headers['x-razorpay-signature'] ?? '');
const expected = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(raw).digest('hex');
if (!sig || !safeEqual(expected, sig)) return sendError(res, 401, 'bad_signature', 'Signature check failed.');

const eventId = String(req.headers['x-razorpay-event-id'] ?? '');
if (!eventId) return sendError(res, 400, 'bad_request', 'Missing event id.');
const body = JSON.parse(raw.toString('utf8'));

// Idempotency: first writer wins.
const { data: inserted } = await admin.from('webhook_events')
  .upsert({ event_id: eventId, event: body.event, payload: body }, { onConflict: 'event_id', ignoreDuplicates: true })
  .select('event_id');
if (!inserted || inserted.length === 0) return json(res, 200, { ok: true, duplicate: true });
```

- Handle only `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`. Others: store and return 200.
- Find the user by `razorpay_subscription_id` in `subscriptions` (saved by `/api/pro/subscribe`). Use the notes' Clerk id only as a cross-check: if it does not match the saved row, log the event id and change nothing. If the subscription id is unknown, return 200 and change nothing, so Razorpay stops retrying.
- Set `status` and `pro_until` from the subscription's `current_end` (seconds, convert to timestamptz).
- If processing fails after the event row was stored, delete that `webhook_events` row and return 500, so Razorpay's retry gets processed.

### 5.4 Cron: GET /api/cron/reminders

```ts
const auth = String(req.headers.authorization ?? '');
if (!safeEqual(auth, `Bearer ${process.env.CRON_SECRET}`)) return sendError(res, 401, 'unauthorized', 'Not allowed.');
```

Vercel Cron adds this header automatically when CRON\_SECRET is set. The endpoint takes no input from the request at all.

### 5.5 DB hook: POST /api/hooks/message

- Check `x-hisaab-hook-secret` against HOOK\_SECRET with `safeEqual`. Set this header in the Supabase dashboard, Database Webhooks, on `messages` INSERT.
- Use only `record.id`, `record.room_id`, `record.sender_id`, `record.kind`, `record.body` from the payload.
- Send pushes only to tokens of the room's other members. Delete tokens Expo reports as `DeviceNotRegistered`.
- Push text is the sender's display name and at most the first 100 characters of the message. It shows on the lock screen, so keep it short.

### 5.6 Service role rules

The service role skips RLS completely, so treat `api/_lib/admin.ts` like a master key.

- Create it only in `api/_lib/admin.ts`, with `{ auth: { persistSession: false } }`. Never import anything from `/api` into `app/`, `lib/` or `components/`. `lib/money.ts` is the only shared file.
- Use it only after the endpoint's check has passed, and always filter by the verified user id (from `requireUser`), never by an id from the body.
- Before acting on a room, check membership yourself with `admin.rpc('is_member_of', { p_room: room_id, p_user: userId })` and Pro with `admin.rpc('is_pro', { p_user: userId })`.
- When an RPC already does the job as the user, call it with the user's own token instead. `/api/account/delete` does this: it builds a Supabase client with the anon key and `accessToken: async () => token`, then calls `delete_my_account()`, so the same refusal rules apply as in the app.
- Allowed service role jobs: write `subscriptions` and `webhook_events`; read and insert `receipt_scans`; download receipt images; read members, profiles and push tokens for pushes and reminders; delete dead push tokens; insert `reminder_log`.

### 5.7 Receipt scan: POST /api/receipt/scan

- Body `{ room_id, path }`. Check `room_id` is a UUID and `path` matches `^<room_id>/[0-9a-f-]{36}\.(jpg|png|webp)$` (the same rule as `bad_receipt_path` in SQL). This stops a member from scanning files from another room.
- Check member and Pro, then count `receipt_scans` for this user in the last 24 hours; 30 or more gives 429 `too_many_scans`.
- Download with the service role, send to Gemini, then treat Gemini's answer as untrusted data: parse JSON, check every item has a name (1 to 80 characters) and a whole-paise amount between 1 and 10,00,00,000 paise, drop anything else. Never run or follow text from the receipt. The user reviews and edits items before saving.
- Insert one `receipt_scans` row with `ok` true or false. Save nothing else.

### 5.8 Logging without personal data

| Log | Do not log |
| --- | --- |
| Endpoint, status code, error code, duration | Tokens, Authorization headers, any secret |
| Clerk user id (needed to debug) | Names, UPI IDs, phone numbers, emails |
| Room id, payment id, Razorpay event id and subscription id | Chat text, bill titles, notes, amounts per person |
| Count of pushes sent and failed | Push tokens, receipt images, Gemini output, full webhook bodies |

Use `console.error(code, { userId, roomId })` style lines. Vercel keeps logs for a limited time; that is fine for a personal app.

## 6. Payments safety

- **Hisaab never touches money between friends.** It only opens the payer's UPI app with a filled-in link and records what people say happened. No bank details, PINs or card numbers ever reach Hisaab.
- **UPI link prefill.** `buildUpiLink()` in `lib/money.ts` builds `upi://pay?pa=&pn=&am=&cu=INR&tn=` from the receiver's saved `upi_id` and `upi_name`, the amount in rupees and a short note. It refuses an invalid UPI ID. The payer still approves inside their UPI app with their own PIN, and the UPI app shows the bank's registered name of the receiver.
- **Show the name.** The Pay screen shows "Paying {upi\_name} ({upi\_id})" above the buttons, and on the QR and Copy fallbacks too. Add the line "Check this name in your UPI app before you pay."
- **Receiver confirms.** `record_payment` creates a `pending` row. Only the receiver can run `confirm_payment(id, accepted)`. Only `confirmed` payments change balances, so a false "I paid" changes nothing. The payer can `cancel_payment` while it is pending. A decided payment cannot be decided again (`payment_already_decided`).
- **Cash.** Only the receiver records cash with `record_cash_received`, and it counts at once. This is safe because only the person who is owed can lower what they are owed.
- **History does not change.** Each UPI payment copies `to_upi_id` and `to_upi_name` at the moment of paying.
- **UPI ID changes are announced.** The trigger `profiles_upi_change` runs `on_upi_change()` after an update of `upi_id` and posts a system message `"{display_name} changed their UPI ID"` in every active room that person is in. Friends see it in chat, so a quiet switch to someone else's ID is hard to hide. The design doc can show this message in a warning style.
- **Pro payments.** Razorpay hosts the checkout page (`short_url`, opened with `expo-web-browser`). Card and UPI details are entered on Razorpay's page only. Hisaab stores only `razorpay_subscription_id`, `status`, `pro_until` and `cancel_at_period_end` in `subscriptions`, plus the webhook payloads in `webhook_events`.

## 7. Privacy

### 7.1 What we store

| Data | Where | Who can see it |
| --- | --- | --- |
| Display name, UPI ID, UPI name | profiles | You, and people you share a room with |
| Login email or Google account | Clerk only (not in Supabase) | You, and the app owner in the Clerk dashboard |
| Rooms and membership | rooms, room\_members | Members of that room |
| Bills, shares, items | expenses and related tables | Members of that room |
| Payments (amount, method, status, UPI ID used) | payments | Members of that room |
| Chat messages | messages | Members of that room |
| Receipt photos | storage bucket `receipts` (private) | Members of that room, through short-lived signed URLs |
| Push tokens | push\_tokens | You; the server uses them to send pushes |
| Pro status | subscriptions | You; the server |
| Scan counts, join tries, reminder history, webhook events | receipt\_scans, join\_attempts, reminder\_log, webhook\_events | Nobody in the app; server only |

The app owner (Meghraj) can see everything in the Supabase and Clerk dashboards. Say so plainly in the privacy note.

### 7.2 Receipt photos

- The bucket is private (`public = false`). Never switch it to public and never use `getPublicUrl()`.
- Show a photo with `supabase.storage.from('receipts').createSignedUrl(path, 600)` (10 minutes), made fresh when the bill screen opens. Anyone holding a signed URL can open it until it expires, so never post signed URLs in chat or logs.
- Shrink to at most 1600 px before upload. This also removes most camera metadata; if your image library keeps EXIF (including location), strip it before upload.

### 7.3 How long we keep things

- Rooms, bills, payments and chat stay until the room is gone; they are the shared record friends rely on. Bills are soft-deleted (`deleted_at`) and hidden.
- Receipt photos stay as long as the bill. A deleted bill's photo stays in the bucket for now.
- Optional clean-up job for later (add only if Meghraj asks; it is not in migrations 001 to 005):

```sql
-- optional, schedule daily with pg_cron
delete from public.join_attempts  where created_at < now() - interval '2 days';
delete from public.receipt_scans  where created_at < now() - interval '60 days';
delete from public.webhook_events where received_at < now() - interval '180 days';
delete from public.reminder_log   where sent_at < now() - interval '180 days';
```

### 7.4 Deleting an account

1. The app (settings) calls `POST /api/account/delete` with the Clerk token.
2. The endpoint calls `delete_my_account()` with the user's own token. It refuses with `not_settled` if the user owes or is owed ₹1 or more in any room (`abs(net_in_room) >= 100` paise). The app says which rooms to settle first.
3. If settled, it leaves every room (`leave_room`), deletes the user's push tokens, and changes the profile to `display_name = 'Deleted user'`, `upi_id = null`, `upi_name = null`, `deleted_at = now()`. Old bills and messages stay readable for the others, under "Deleted user".
4. Only after the database step succeeds, the endpoint deletes the Clerk user with the Clerk backend API (`createClerkClient({ secretKey }).users.deleteUser(userId)`). If the Clerk step fails, return 500; the user can try again and the database step is safe to repeat.
5. If the user has an active Pro subscription, cancel it at Razorpay first, so a deleted user is not charged again.
6. The app signs out and returns to login.

### 7.5 Data export (Pro)

`get_room_export(room_id)` returns one room's bills and payments for a member, with only the caller's own share per bill. The CSV or PDF is made on the device and shared through the phone's share sheet. Hisaab does not keep a copy.

### 7.6 Who else receives data

| Service | What it gets |
| --- | --- |
| Clerk | Login email or Google account, sessions |
| Supabase | All app data (database, storage) |
| Vercel | Web app files, server logs (no personal data per 5.8) |
| Expo push service | Push tokens and push text (sender name, short message) |
| Razorpay | Pro subscriber's payment details (on Razorpay's own page) and the Clerk id in subscription notes |
| Google Gemini | Receipt images only, when a Pro user taps Scan. No names, UPI IDs or chat. |

No analytics, tracking pixels, ad SDKs or third-party scripts in the app or on the download site. The site sets no cookies.

### 7.7 India's DPDP Act 2023, in plain words

The Digital Personal Data Protection Act, 2023 sets rules for handling people's personal data in India. A small app used by friends may be partly outside it as "personal or domestic" use, but once strangers join or Pro is sold, it is safer to follow the basics anyway. This is not legal advice; check the current rules before opening Hisaab to people you do not know.

- Tell people what you collect and why (the privacy note below).
- Collect only what the app needs. Hisaab has no phone numbers, contacts, location or age.
- Keep it safe (this whole doc).
- Let people correct their data (edit profile) and delete it (account delete).
- Answer questions: give a contact email.
- If there is a breach, tell the people affected quickly and rotate keys.

Privacy note to put on the download site (`site/index.html`, a "Privacy" section) and in the app's settings:

> Hisaab keeps your name, UPI ID, the rooms you join, the bills and payments in them, your chat messages and any receipt photos you add. People in your rooms can see your name and UPI ID so they can pay you. Login is handled by Clerk. Data is stored with Supabase. If you use Pro, Razorpay handles payment and Google Gemini reads receipt photos you choose to scan. Hisaab never handles money between friends and never sees your UPI PIN or bank details. There are no ads or trackers. You can delete your account in Settings once you are settled up in every room. Questions: YOUR-CONTACT-EMAIL.

## 8. App and device

### 8.1 APK signing

- Let EAS create and manage the Android keystore (`eas build -p android --profile preview` and accept "Generate a new keystore"). EAS keeps it on Expo's servers.
- Download a backup once with `eas credentials` (Android, preview, keystore, download) and keep it offline (a password manager or an encrypted drive). Never commit it.
- Every update must be signed with the same keystore, or Android refuses to install it over the old app. A leaked keystore lets someone sign a fake "update"; another reason to only download from the official link.

### 8.2 Sideloading warning on the download site

Put this above the APK button in `site/index.html`:

> Android will warn you because Hisaab is not from the Play Store. Only download Hisaab from this page. Tap Download, open the file, and if asked, allow "Install unknown apps" for your browser just for this install. You can turn it off again afterwards in Settings. Never install a Hisaab APK someone sends you on WhatsApp or anywhere else.

Also show the version from `latest.json` next to the button, and link only to the GitHub release asset (EXPO\_PUBLIC\_APK\_URL).

### 8.3 Deep links and the join page

- Accept only `hisaab://join?code=XXXXXX` and `https://SITE_URL/join.html?code=XXXXXX`. Ignore every other path or parameter.
- Clean and check the code before doing anything: remove spaces, upper-case, then test `^[A-HJ-NP-Z2-9]{6}$`. If it fails, show "That invite link is broken" and call nothing.
- In `app/join.tsx`, a valid code calls `room_preview(code)` and shows the room name, emoji and member count. Joining happens only when the user taps Join (`join_room`). A link never joins a room by itself.
- In `site/js/join.js`, read the code with `URLSearchParams`, check it with the same regex, build the intent URL with `encodeURIComponent`, and put any text on the page with `textContent`, never `innerHTML`.

```js
// site/js/join.js
const raw = new URLSearchParams(location.search).get('code') || '';
const code = raw.replace(/\s/g, '').toUpperCase();
const ok = /^[A-HJ-NP-Z2-9]{6}$/.test(code);
document.getElementById('code').textContent = ok ? code : 'Invalid code';
if (ok) {
  const intent = `intent://join?code=${encodeURIComponent(code)}#Intent;scheme=hisaab;package=com.yourname.hisaab;end`;
  document.getElementById('open-app').setAttribute('href', intent);
}
```

### 8.4 No secrets in the bundle

- Only `EXPO_PUBLIC_` values are in the app. After `npx expo export --platform web`, run:

```bash
grep -rIl -E "SERVICE_ROLE|sk_live|sk_test|RAZORPAY_KEY_SECRET|WEBHOOK_SECRET|CRON_SECRET|HOOK_SECRET|GEMINI_API_KEY" dist/ && echo "FOUND A SECRET" || echo "clean"
```

- Also search the code: `grep -rn "process.env" app lib components` must show only `EXPO_PUBLIC_` names.

### 8.5 Web app over HTTPS and headers

Vercel serves both projects over HTTPS automatically. Never share an `http://` link. Add safe headers in `vercel.json` (hisaab-app):

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Permissions-Policy", "value": "camera=(self), microphone=(), geolocation=()" }
      ]
    }
  ]
}
```

Merge this with the existing `rewrites` and `crons` keys; do not replace them. For the static /site project, add the same headers plus `Content-Security-Policy: default-src 'self'; img-src 'self' data:; frame-ancestors 'none'`. Skip a strict CSP on the web app for now, because Clerk and Supabase need several outside origins; add one only after testing login.

## 9. Security checklist per build phase

### Phase 1: setup, login, onboarding, rooms, invite, chat (migration 001)

- [ ] `.gitignore` has `.env`, keystore files and `credentials.json`; `.env.example` is committed with placeholders only.
- [ ] Clerk: passwords off; Google and email code on; Supabase integration on (token has `role: authenticated`).
- [ ] Supabase: Clerk added as third-party auth provider.
- [ ] `tokenCache` from `@clerk/clerk-expo/token-cache` is passed to `ClerkProvider`.
- [ ] 001 applied. RLS is on for profiles, rooms, room\_members, messages.
- [ ] No code uses `auth.uid()`.
- [ ] Onboarding checks the UPI ID with `isValidUpiId()` and the database check accepts it.
- [ ] Join screen checks the code format before calling `room_preview` or `join_room`; joining needs a tap.
- [ ] Chat inserts only `{ room_id, sender_id, body }` with `kind` left as `text`.
- [ ] Download site: sideload warning text, APK link only to the GitHub release, no third-party scripts, `join.js` uses `textContent`.
- [ ] Signed in as user B, user A's room is invisible (try `select * from rooms` through the app client).

### Phase 2: bills and splits (migration 002)

- [ ] 002 applied; direct writes on expense tables revoked.
- [ ] App creates and edits bills only with `create_expense`, `update_expense`, `delete_expense`.
- [ ] Each bill form keeps one `client_request_id` for all retries.
- [ ] Editing someone else's bill shows the `not_creator` text.
- [ ] Changing your UPI ID posts "X changed their UPI ID" in each active room.
- [ ] Amounts are whole paise everywhere (`lib/money.ts`).

### Phase 3: payments (migration 003)

- [ ] 003 applied; direct writes on payments revoked.
- [ ] Pay screen shows `upi_name` and `upi_id` and the "check this name" line.
- [ ] Only the receiver sees Confirm and Reject; only the payer sees Cancel while pending.
- [ ] Only confirmed payments change balances; pending ones show as pending.
- [ ] Cash can only be recorded by the receiver.
- [ ] `record_payment` uses a `client_request_id`.

### Phase 4: room management, push, account delete (migration 004)

- [ ] 004 applied. Column grants on profiles: only `display_name, upi_id, upi_name` updatable.
- [ ] Owner-only actions refuse non-owners (`not_owner`); remove and leave refuse unsettled people.
- [ ] Join rate limit works: 21st wrong try in an hour gives `too_many_join_attempts`.
- [ ] Chat rate limit works: 31st message in a minute gives `too_many_messages`.
- [ ] `/api` exists with `requireUser`, `safeEqual`, `sendError`; error bodies leak nothing.
- [ ] HOOK\_SECRET set in Vercel and in the Supabase database webhook header; a request without it gets 401.
- [ ] Push text is name plus at most 100 characters; dead tokens are deleted.
- [ ] Account delete: refused while unsettled; afterwards the profile reads "Deleted user" and the Clerk user is gone.
- [ ] `api/_lib/admin.ts` is never imported by app code.
- [ ] Run `supabase/tests/test_rls.sql` locally: all checks PASS.

### Phase 5: Pro (migration 005, pg\_cron enabled first)

- [ ] 005 applied; `subscriptions`, `webhook_events`, `receipt_scans`, `reminder_log` not writable by the app.
- [ ] Webhook: raw body, HMAC-SHA256, `safeEqual`, idempotent by `x-razorpay-event-id`. A request with a wrong signature gets 401 and changes nothing.
- [ ] Webhook trusts the saved `razorpay_subscription_id`, not only the notes.
- [ ] Cron endpoint refuses requests without `Bearer CRON_SECRET`.
- [ ] Receipts bucket is private, 5 MB, jpeg/png/webp; photos shown with signed URLs of 10 minutes.
- [ ] Receipt scan checks the path pattern, membership, Pro and the 30-a-day limit; Gemini output is validated and saves nothing.
- [ ] Pro features refuse free users (`pro_required`) in SQL, not only in the UI.
- [ ] Account delete cancels an active Razorpay subscription.
- [ ] Use Razorpay test mode keys until everything passes, then switch to live keys in Vercel only.
- [ ] `test_rls.sql` passes again with 005.

## 10. Pre-release checklist (every APK or web release)

- [ ] `git status` clean; no `.env` or keystore in the repo or its history.
- [ ] Secret search on `dist/` prints "clean" (section 8.4).
- [ ] `process.env` in app code uses only `EXPO_PUBLIC_` names.
- [ ] Vercel env: every server secret set for Production; nothing secret has the `EXPO_PUBLIC_` prefix.
- [ ] EAS env: only `EXPO_PUBLIC_` values.
- [ ] `test_rls.sql` passes on a fresh local database with 001 to 005.
- [ ] Supabase dashboard, Advisors (security): no table without RLS, no warnings you have not understood.
- [ ] Every table in `public` has RLS on (`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity;` returns no rows).
- [ ] Two-account test on a real phone: B cannot see A's rooms, cannot confirm A's payment, cannot edit A's bill.
- [ ] Wrong webhook signature, missing cron secret and missing hook secret each get 401.
- [ ] Error responses show only `{ error: { code, message } }`.
- [ ] Vercel logs from the test run hold no names, UPI IDs, chat text or tokens.
- [ ] APK signed by the EAS keystore (same as last release); `latest.json` version and APK link updated; GitHub release asset name matches EXPO\_PUBLIC\_APK\_URL.
- [ ] Web app and site load only over HTTPS with the headers in 8.5.
- [ ] Privacy note and sideload warning are on the site; privacy note is in app settings.
- [ ] Keystore backup and a list of where each secret lives are stored offline.
