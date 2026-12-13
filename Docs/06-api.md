# Hisaab: API and server functions

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

This doc is the reference for everything Hisaab calls on a server: the seven Vercel Functions in `/api`, the shared helpers in `/api/_lib`, every Supabase RPC function the app may call (from migrations 001 to 005), the tables and views the app reads, every error code, and the setup steps for the Supabase database webhook and Vercel Cron. Names, codes and columns here are copied from the tested SQL files.

If this doc disagrees with another Hisaab Doc: **Hisaab: database schema and security rules** wins on tables, columns and error codes (it also has the app wording for each code), **Hisaab: money rules and settle-up algorithm** wins on maths, **Hisaab: product requirements (PRD)** wins on behaviour, and **Hisaab: design and UX spec** wins on screens and wording. **Hisaab: system architecture** gives the big picture.

## How to use this doc with an AI coding assistant

- Paste one section at a time, together with the build step you are on. For example, paste "Conventions" and "POST /api/pro/subscribe" when building the Pro screen.
- Tell the assistant: "Use these exact file paths, function names, table names and error codes. Do not rename anything. Do not add packages other than the ones listed."
- Always paste the "Conventions" section along with an endpoint, because every endpoint uses the `/api/_lib` helpers.
- When building a screen that calls the database, paste the matching part of "RPC reference" so the assistant uses the right parameter names (a wrong name gives `PGRST202 Could not find the function`).
- Keys never go into prompts or code. Use the placeholder names (for example `RAZORPAY_KEY_SECRET`) and add the real values in Vercel.
- After each step, test it (curl commands are given) before asking for the next.

## 1. Conventions

### Base URL

| Caller | Base URL | Why |
| --- | --- | --- |
| Android APK, Expo Go | `EXPO_PUBLIC_WEBAPP_URL` (for example `https://hisaab-app.vercel.app`) | Native apps need an absolute URL. No CORS applies to native fetch. |
| iPhone web app (Expo web export) | empty string, so paths are relative (`/api/pro/subscribe`) | The web app and `/api` live in the same Vercel project "hisaab-app", so it is same origin. Relative paths also work on preview deployments. |
| Vercel Cron | Vercel calls `/api/cron/reminders` itself |  |
| Supabase database webhook | full URL `https://<your hisaab-app domain>/api/hooks/message` |  |
| Razorpay | full URL `https://<your hisaab-app domain>/api/razorpay/webhook` |  |

### Auth

| Endpoint | Auth |
| --- | --- |
| `/api/pro/subscribe`, `/api/pro/cancel`, `/api/receipt/scan`, `/api/account/delete` | `Authorization: Bearer <Clerk session token>` from `useAuth().getToken()`. Verified by `requireUser()`. The Clerk user id (`sub`) is the Hisaab user id. |
| `/api/razorpay/webhook` | `x-razorpay-signature` (HMAC-SHA256 of the raw body with `RAZORPAY_WEBHOOK_SECRET`) |
| `/api/cron/reminders` | `Authorization: Bearer <CRON_SECRET>` (Vercel Cron adds it when the env var exists) |
| `/api/hooks/message` | `x-hisaab-hook-secret: <HOOK_SECRET>` |

### Bodies

- Requests and responses are JSON (`Content-Type: application/json`). Field names are `snake_case`, the same as the database.
- Money is always integer paise (`amount_paise`, `total_paise`). Never send rupees as floats to or from `/api`. The only place rupees appear is inside the Gemini reply, which the server converts with `/lib/money.ts`.
- Ids: room ids and bill ids are uuids, user ids are Clerk ids (text such as `user_2abc...`).
- Every handler uses the Web standard signature: `export async function POST(request: Request): Promise<Response>` (or `GET`). Vercel supports this for plain `/api` functions with no framework. Vercel never parses the body for this signature, which is exactly what the Razorpay webhook needs (see the raw body note below).
- Files and folders in `/api` that start with `_` (like `/api/_lib`) are not turned into functions by Vercel.

### Error shape and HTTP status

Every error response has this shape and nothing else:

```json
{ "error": { "code": "scan_limit_reached", "message": "You have used today's 30 receipt scans. Try again tomorrow." } }
```

`code` is stable and the app switches on it. `message` is a plain English fallback; the app should prefer its own wording from the schema doc.

| Status | When | Example codes |
| --- | --- | --- |
| 200 | Success. Webhooks also get 200 for duplicates and events we ignore. |  |
| 400 | Body is not JSON or a field is wrong | `bad_json`, `invalid_input`, `bad_receipt_path`, `bad_signature`, `missing_event_id` |
| 401 | No token, bad token, bad cron or hook secret | `unauthorized` |
| 403 | Signed in but not allowed | `not_a_member`, `pro_required` |
| 404 | Thing not found | `receipt_not_found` |
| 405 | Wrong method (Vercel answers this itself for methods a file does not export) |  |
| 409 | Request is fine but the current state blocks it | `no_profile`, `already_pro`, `no_subscription`, `room_archived`, `not_settled` |
| 413 | Body or file too big | `body_too_large`, `receipt_too_large` |
| 422 | The receipt could not be read | `receipt_unreadable` |
| 429 | Daily limit used up | `scan_limit_reached` |
| 500 | Our bug or a missing env var | `server_error`, `server_misconfigured`, `db_error`, `delete_not_confirmed` |
| 502 | Razorpay, Gemini or Clerk failed | `razorpay_error`, `scan_failed`, `clerk_delete_failed` |
| 504 | Gemini took too long | `scan_timeout` |

The app also makes two codes itself in `apiFetch()` when no response arrives: `timeout` and `network_error` (status 0).

### Idempotency and retries

| Endpoint | Safe to retry? | How |
| --- | --- | --- |
| `pro/subscribe` | Yes | If the user has a `subscriptions` row with status `created` from the last 30 minutes, the server fetches that Razorpay subscription and returns its `short_url` again instead of making a new one. |
| `pro/cancel` | Yes | If `cancel_at_period_end` is already true it returns success without calling Razorpay. |
| `razorpay/webhook` | Yes | Razorpay retries on non-2xx. Each event id is stored in `webhook_events`; a repeat gets 200 with `duplicate: true`. The update itself is also idempotent (`pro_until` only moves forward). |
| `receipt/scan` | Yes, but each call counts toward the 30 a day | Nothing is saved except the `receipt_scans` count row. |
| `account/delete` | Yes | `delete_my_account()` can run twice. Clerk 404 (already deleted) counts as success. |
| `cron/reminders` | Yes | `reminder_log` stops a second push inside `remind_every_days`. |
| `hooks/message` | Mostly | A repeated delivery could send a push twice. Harmless. |

Database RPCs that create rows (`create_expense`, `record_payment`, `record_cash_received`) take `p_client_request_id`. The app makes one uuid per form (with `lib/ids.ts`) and reuses it on retry; the RPC then returns the existing id.

### Timeouts

| Call | Limit |
| --- | --- |
| `apiFetch()` default (app) | 15 s |
| `apiFetch()` for `/api/receipt/scan` (app) | 30 s |
| Gemini call inside `/api/receipt/scan` | 18 s, so the user gets an answer within about 20 s |
| Razorpay, Clerk, Expo push calls inside `/api` | 10 s each |
| Vercel `maxDuration` | 30 s for `api/receipt/scan.ts`, 60 s for `api/cron/reminders.ts`, default for the rest |
| Supabase database webhook timeout | 5000 ms |

### CORS

- No CORS headers are sent. The web app calls `/api` on the same origin, and native apps are not subject to CORS.
- If you run the web app locally (`npx expo start --web` on `http://localhost:8081`) and call the deployed `/api`, the browser blocks it. Test `/api` features on Expo Go or the APK instead, or run `vercel dev` locally so both are on one origin.

### vercel.json

```json
{
  "buildCommand": "npx expo export --platform web",
  "outputDirectory": "dist",
  "functions": {
    "api/receipt/scan.ts": { "maxDuration": 30 },
    "api/cron/reminders.ts": { "maxDuration": 60 }
  },
  "crons": [
    { "path": "/api/cron/reminders", "schedule": "30 3 * * *" }
  ],
  "rewrites": [
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

Packages used by `/api`: `@clerk/backend`, `@supabase/supabase-js`. Razorpay, Gemini and Expo push are called with plain `fetch` (no SDKs). `/api/receipt/scan.ts` and `/api/cron/reminders.ts` import `../../lib/money` (the same file the app uses; it must stay free of React Native imports).

### App side: lib/api.ts

```ts
// lib/api.ts
import { Platform } from 'react-native';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const BASE = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_WEBAPP_URL ?? '');

type Opts = { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number };

export async function apiFetch<T>(
  path: string,
  getToken: () => Promise<string | null>,
  opts: Opts = {},
): Promise<T> {
  const token = await getToken();
  if (!token) throw new ApiError(401, 'unauthorized', 'Please sign in again.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: opts.method ?? 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ApiError(res.status, data?.error?.code ?? 'server_error', data?.error?.message ?? 'Something went wrong.');
    }
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as { name?: string })?.name === 'AbortError') throw new ApiError(0, 'timeout', 'This is taking too long. Please try again.');
    throw new ApiError(0, 'network_error', 'Could not reach Hisaab. Check your internet.');
  } finally {
    clearTimeout(timer);
  }
}

// Usage in a component:
// const { getToken } = useAuth();
// const r = await apiFetch<{ short_url: string; subscription_id: string }>('/api/pro/subscribe', getToken, { body: {} });
```

### /api/\_lib/http.ts

```ts
// api/_lib/http.ts
import { createHash, timingSafeEqual } from 'node:crypto';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function sendError(status: number, code: string, message: string): Response {
  return json(status, { error: { code, message } });
}

// Wraps every handler: ApiError becomes our error shape, anything else becomes 500.
export function handle(fn: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      return await fn(request);
    } catch (e) {
      if (e instanceof ApiError) return sendError(e.status, e.code, e.message);
      console.error('[api] unhandled', e);
      return sendError(500, 'server_error', 'Something went wrong. Please try again.');
    }
  };
}

export function mustEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`[api] missing env ${name}`);
    throw new ApiError(500, 'server_misconfigured', 'Server is not set up yet.');
  }
  return v;
}

// Exact bytes of the body. Needed for the Razorpay signature. Never re-stringify parsed JSON.
export async function readRawBody(request: Request, limitBytes = 100_000): Promise<Buffer> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > limitBytes) throw new ApiError(413, 'body_too_large', 'Request is too big.');
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length > limitBytes) throw new ApiError(413, 'body_too_large', 'Request is too big.');
  return buf;
}

export async function readJson<T>(request: Request, limitBytes = 100_000): Promise<T> {
  const raw = await readRawBody(request, limitBytes);
  if (raw.length === 0) return {} as T;
  try {
    return JSON.parse(raw.toString('utf8')) as T;
  } catch {
    throw new ApiError(400, 'bad_json', 'Body must be JSON.');
  }
}

// Constant-time compare of two secrets of any length (hash first so lengths match).
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
```

**Raw body note.** The Razorpay signature is computed over the exact bytes Razorpay sent. With the Web `Request` signature used here, Vercel does not parse the body, and `readRawBody()` returns those bytes. Do not switch the webhook to the older `(req, res)` style: there `req.body` is already parsed JSON, and `JSON.stringify(req.body)` gives different bytes (spacing, key order, unicode escapes), so every signature check fails. If you ever must use `(req, res)`, disable body parsing for that file and read the stream yourself.

### /api/\_lib/auth.ts

```ts
// api/_lib/auth.ts
import { verifyToken } from '@clerk/backend';
import { ApiError, mustEnv } from './http';

export type AuthedUser = { userId: string; token: string };

export async function requireUser(request: Request): Promise<AuthedUser> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new ApiError(401, 'unauthorized', 'Please sign in again.');
  try {
    // Web tokens carry azp = the web app origin. Native tokens have no azp and pass this check.
    const webOrigin = (process.env.EXPO_PUBLIC_WEBAPP_URL ?? '').replace(/[/]$/, '');
    const result: any = await verifyToken(token, {
      secretKey: mustEnv('CLERK_SECRET_KEY'),
      authorizedParties: webOrigin ? [webOrigin] : undefined,
    });
    // Works with both return styles of @clerk/backend (payload, or { data, errors }).
    const payload = result && typeof result === 'object' && 'data' in result ? result.data : result;
    if (result?.errors?.length || !payload?.sub) throw new Error('invalid token');
    return { userId: String(payload.sub), token };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(401, 'unauthorized', 'Please sign in again.');
  }
}
```

If web calls get 401 while the APK works, check that `EXPO_PUBLIC_WEBAPP_URL` matches the web app origin exactly (scheme, host, no trailing slash, no path).

### /api/\_lib/admin.ts

```ts
// api/_lib/admin.ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { mustEnv } from './http';

let admin: SupabaseClient | null = null;

// Service role: bypasses RLS. Server only. Never send this key to the app.
export function adminDb(): SupabaseClient {
  if (!admin) {
    admin = createClient(mustEnv('SUPABASE_URL'), mustEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return admin;
}

// Acts as the signed-in user (RLS and requesting_user_id() apply). Used by /api/account/delete.
export function userDb(clerkToken: string): SupabaseClient {
  return createClient(mustEnv('SUPABASE_URL'), mustEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY'), {
    accessToken: async () => clerkToken,
  });
}
```

### /api/\_lib/push.ts

```ts
// api/_lib/push.ts
import { adminDb } from './admin';

export type PushMessage = {
  to: string;                       // ExponentPushToken[...]
  title: string;
  body: string;
  data?: Record<string, string>;
  sound?: 'default';
  priority?: 'high';
};

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

// Sends in chunks of 100. Deletes tokens Expo reports as DeviceNotRegistered.
export async function sendExpoPush(messages: PushMessage[]): Promise<{ ok: number; failed: number; removed: number }> {
  let ok = 0, failed = 0;
  const dead: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map((m) => ({ sound: 'default', priority: 'high', ...m }));
    try {
      const res = await fetch(EXPO_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(chunk),
        signal: AbortSignal.timeout(10_000),
      });
      const out: any = await res.json().catch(() => null);
      const tickets: any[] = Array.isArray(out?.data) ? out.data : [];
      tickets.forEach((t, j) => {
        if (t?.status === 'ok') ok++;
        else {
          failed++;
          if (t?.details?.error === 'DeviceNotRegistered') dead.push(chunk[j].to);
        }
      });
    } catch (e) {
      console.error('[push] send failed', e);
      failed += chunk.length;
    }
  }
  if (dead.length) await adminDb().from('push_tokens').delete().in('token', dead);
  return { ok, failed, removed: dead.length };
}
```

### /api/\_lib/razorpay.ts

A small extra helper so the Razorpay endpoints share one fetch and one signature check.

```ts
// api/_lib/razorpay.ts
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError, mustEnv } from './http';

export type RzpSubscription = {
  id: string;
  plan_id: string;
  status: string;                // created | authenticated | active | pending | halted | cancelled | completed | expired
  short_url?: string;
  current_start?: number | null; // unix seconds
  current_end?: number | null;   // unix seconds
  notes?: Record<string, string>;
};

export async function rzp<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  const auth = Buffer.from(`${mustEnv('RAZORPAY_KEY_ID')}:${mustEnv('RAZORPAY_KEY_SECRET')}`).toString('base64');
  let res: globalThis.Response;
  try {
    res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    console.error('[razorpay] network', e);
    throw new ApiError(502, 'razorpay_error', 'Payments are not responding. Please try again.');
  }
  const data: any = await res.json().catch(() => null);
  if (!res.ok) {
    console.error('[razorpay]', res.status, data?.error);
    throw new ApiError(502, 'razorpay_error', 'Payments are not responding. Please try again.');
  }
  return data as T;
}

export function verifyRazorpaySignature(raw: Buffer, header: string, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'), 'utf8');
  const got = Buffer.from(header.trim(), 'utf8');
  return expected.length === got.length && timingSafeEqual(expected, got);
}
```

## 2. Endpoints

### POST /api/pro/subscribe

- **Who calls it:** the Pro screen (`app/pro.tsx`) when the user taps Go Pro.
- **Auth:** Clerk token.
- **Request:** empty JSON `{}`.
- **Response 200:**

```json
{ "short_url": "https://rzp.io/i/AbC123x", "subscription_id": "sub_PQrs1234567890" }
```

- **Errors:** `unauthorized` 401, `no_profile` 409 (onboarding not finished or account deleted), `already_pro` 409, `razorpay_error` 502, `db_error` 500, `server_misconfigured` 500.
- **Tables:** reads `profiles`, reads and upserts `subscriptions` (service role).

Steps:

1. `requireUser()`.
2. Load the profile. Missing or `deleted_at` set: 409 `no_profile` (the `subscriptions.user_id` foreign key needs a profile).
3. Load the user's `subscriptions` row. If `pro_until` is in the future, `status` is `active`, `authenticated` or `pending`, and `cancel_at_period_end` is false: 409 `already_pro`.
4. If the row has `status = 'created'` and `updated_at` is less than 30 minutes old, `GET /v1/subscriptions/{id}` on Razorpay. If it is still `created` and has a `short_url`, return it (no new subscription).
5. If an existing `subscriptions` row is in a non-final state (`created`, `authenticated`, `active`, `pending`, `halted`), cancel it via `cancelPreviousSubscription()` (fetching Razorpay status if cancel fails, and failing cleanly unless Razorpay reports `cancelled`, `completed`, or `expired`).
6. Otherwise create a subscription: `POST /v1/subscriptions` with `plan_id = RAZORPAY_PLAN_ID`, `total_count = 120` (Razorpay needs a count; 120 months is 10 years), `quantity = 1`, `customer_notify = 1`, `notes = { clerk_user_id, app: 'hisaab' }`.
7. Upsert `subscriptions` on `user_id` with `plan = 'pro_monthly'`, `status = 'created'`, the new `razorpay_subscription_id`, `cancel_at_period_end = false`, `updated_at = now`. Do not send `pro_until`, so an existing value (someone who cancelled but is still Pro) is kept.
8. Return `{ short_url, subscription_id }`. The app opens `short_url` with `expo-web-browser` and, when the browser closes, polls `my_plan()` every 3 s for up to 60 s.

```ts
// api/pro/subscribe.ts
import { requireUser } from '../_lib/auth';
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv } from '../_lib/http';
import { rzp, type RzpSubscription } from '../_lib/razorpay';

export const POST = handle(async (request) => {
  const { userId } = await requireUser(request);
  const db = adminDb();

  const { data: profile } = await db.from('profiles').select('id, deleted_at').eq('id', userId).maybeSingle();
  if (!profile || profile.deleted_at) throw new ApiError(409, 'no_profile', 'Finish setting up your profile first.');

  const { data: sub } = await db.from('subscriptions').select('*').eq('user_id', userId).maybeSingle();
  const now = Date.now();
  const stillPro = !!sub?.pro_until && Date.parse(sub.pro_until) > now;
  if (sub && stillPro && ['active', 'authenticated', 'pending'].includes(sub.status) && !sub.cancel_at_period_end) {
    throw new ApiError(409, 'already_pro', 'You already have Pro.');
  }

  if (sub?.status === 'created' && now - Date.parse(sub.updated_at) < 30 * 60 * 1000) {
    const existing = await rzp<RzpSubscription>(`/subscriptions/${sub.razorpay_subscription_id}`);
    if (existing.status === 'created' && existing.short_url) {
      return json(200, { short_url: existing.short_url, subscription_id: existing.id });
    }
  }

  const created = await rzp<RzpSubscription>('/subscriptions', {
    method: 'POST',
    body: {
      plan_id: mustEnv('RAZORPAY_PLAN_ID'),
      total_count: 120,
      quantity: 1,
      customer_notify: 1,
      notes: { clerk_user_id: userId, app: 'hisaab' },
    },
  });

  const { error } = await db.from('subscriptions').upsert(
    {
      user_id: userId,
      plan: 'pro_monthly',
      status: 'created',
      razorpay_subscription_id: created.id,
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    console.error('[subscribe] db', error);
    throw new ApiError(500, 'db_error', 'Could not save. Please try again.');
  }
  return json(200, { short_url: created.short_url, subscription_id: created.id });
});
```

Test: `curl -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{}' https://<domain>/api/pro/subscribe` (copy a token from the app's dev log). Use Razorpay test mode keys first.

### POST /api/pro/cancel

- **Who calls it:** the Pro screen, "Cancel Pro".
- **Auth:** Clerk token.
- **Request:** `{}`.
- **Response 200:**

```json
{ "ok": true, "pro_until": "2027-01-12T05:30:00+00:00", "already": false }
```

- **Errors:** `unauthorized` 401, `no_subscription` 409, `razorpay_error` 502, `db_error` 500.
- **Tables:** reads and updates `subscriptions`.

Steps:

1. `requireUser()`, load the `subscriptions` row.
2. No row, or `status` not in `active`, `authenticated`, `pending`: 409 `no_subscription`.
3. `cancel_at_period_end` already true: return `{ ok: true, pro_until, already: true }`.
4. `POST /v1/subscriptions/{id}/cancel` with `{ "cancel_at_cycle_end": 1 }`. For status `authenticated` (mandate set up, nothing charged yet) send `0` instead, because there is no paid month to wait for.
5. Update the row: `cancel_at_period_end = true`, `updated_at = now`. Do not touch `status` or `pro_until`. Pro keeps working until `pro_until`; the webhook later gets `subscription.cancelled` and sets the status.

```ts
// api/pro/cancel.ts
import { requireUser } from '../_lib/auth';
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json } from '../_lib/http';
import { rzp } from '../_lib/razorpay';

export const POST = handle(async (request) => {
  const { userId } = await requireUser(request);
  const db = adminDb();
  const { data: sub } = await db.from('subscriptions').select('*').eq('user_id', userId).maybeSingle();
  if (!sub || !['active', 'authenticated', 'pending'].includes(sub.status)) {
    throw new ApiError(409, 'no_subscription', 'You have no Pro plan to cancel.');
  }
  if (sub.cancel_at_period_end) return json(200, { ok: true, pro_until: sub.pro_until, already: true });

  await rzp(`/subscriptions/${sub.razorpay_subscription_id}/cancel`, {
    method: 'POST',
    body: { cancel_at_cycle_end: sub.status === 'authenticated' ? 0 : 1 },
  });
  const { error } = await db.from('subscriptions')
    .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
    .eq('user_id', userId);
  if (error) throw new ApiError(500, 'db_error', 'Could not save. Please try again.');
  return json(200, { ok: true, pro_until: sub.pro_until, already: false });
});
```

### POST /api/razorpay/webhook

- **Who calls it:** Razorpay, for subscription events.
- **Auth:** `x-razorpay-signature` header = hex HMAC-SHA256 of the raw body with `RAZORPAY_WEBHOOK_SECRET`. Event id in header `x-razorpay-event-id`.
- **Request (trimmed example):**

```json
{
  "entity": "event",
  "event": "subscription.charged",
  "contains": ["subscription", "payment"],
  "payload": {
    "subscription": {
      "entity": {
        "id": "sub_PQrs1234567890",
        "plan_id": "plan_XYZ",
        "status": "active",
        "current_start": 1765517400,
        "current_end": 1768195800,
        "notes": { "clerk_user_id": "user_2abc", "app": "hisaab" }
      }
    },
    "payment": { "entity": { "id": "pay_ABC", "amount": 1000 } }
  },
  "created_at": 1765517460
}
```

- **Response 200:** `{ "ok": true }`, or `{ "ok": true, "duplicate": true }`, or `{ "ok": true, "ignored": true }`.
- **Errors:** `bad_signature` 400, `missing_event_id` 400, `bad_json` 400, `db_error` 500 (Razorpay retries non-2xx, which is what we want for a database failure).
- **Tables:** `webhook_events` (read, insert), `subscriptions` (read, update, sometimes insert). All with the service role.

Event mapping (`current_end` is unix seconds; `pro_until = new Date(current_end * 1000)`):

| Event | `subscriptions.status` | `pro_until` | `cancel_at_period_end` |
| --- | --- | --- | --- |
| `subscription.authenticated` (optional) | `authenticated` | unchanged | unchanged |
| `subscription.activated` | `active` | set to `current_end` if later than the stored value | unchanged |
| `subscription.charged` | `active` | set to `current_end` if later than the stored value | unchanged |
| `subscription.pending` | `pending` (a charge failed, Razorpay is retrying) | unchanged | unchanged |
| `subscription.halted` | `halted` (all retries failed) | unchanged, so Pro ends at the end of the last paid month | unchanged |
| `subscription.cancelled` | `cancelled` | unchanged | `false` |
| `subscription.completed` | `completed` | unchanged | `false` |
| anything else | ignored, 200 |  |  |

Rules:

- `pro_until` only ever moves forward, so a late or repeated event cannot shorten Pro.
- For `pending` and `halted`, Razorpay may already show the next (unpaid) month in `current_end`, so it is not used.
- `cancelled`, `completed` and `expired` are final. Once a row is in one of these, a later non-final event for the same subscription is ignored.
- A late `subscription.authenticated` event never downgrades a row whose `status` is already `active`.
- Ignore events whose `plan_id` is not `RAZORPAY_PLAN_ID` (another product on the same Razorpay account).
- Find the row by `razorpay_subscription_id`. If there is none, take `notes.clerk_user_id`. If that user already has a row with a different subscription id, the event is for an old subscription: ignore it. If the user has no row at all, insert one (this covers a subscribe call that created the Razorpay subscription but failed to save).

Steps:

1. `raw = readRawBody(request, 1_000_000)`.
2. Verify the signature over `raw`. Fail: 400 `bad_signature`.
3. Read `x-razorpay-event-id`. Missing: 400 `missing_event_id`.
4. Parse JSON from `raw`.
5. If `webhook_events` already has the event id: 200 `duplicate`.
6. Apply the mapping above.
7. Insert `{ event_id, event, payload }` into `webhook_events` (ignore unique violation `23505`, which means a parallel delivery won).
8. Return 200.

```ts
// api/razorpay/webhook.ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv, readRawBody } from '../_lib/http';
import { verifyRazorpaySignature, type RzpSubscription } from '../_lib/razorpay';

const STATUS_BY_EVENT: Record<string, string> = {
  'subscription.authenticated': 'authenticated',
  'subscription.activated': 'active',
  'subscription.charged': 'active',
  'subscription.pending': 'pending',
  'subscription.halted': 'halted',
  'subscription.cancelled': 'cancelled',
  'subscription.completed': 'completed',
};
const EXTENDS = new Set(['subscription.activated', 'subscription.charged']);
const FINAL = new Set(['cancelled', 'completed', 'expired']);

export const POST = handle(async (request) => {
  const raw = await readRawBody(request, 1_000_000);
  const sig = request.headers.get('x-razorpay-signature') ?? '';
  if (!verifyRazorpaySignature(raw, sig, mustEnv('RAZORPAY_WEBHOOK_SECRET'))) {
    throw new ApiError(400, 'bad_signature', 'Signature check failed.');
  }
  const eventId = request.headers.get('x-razorpay-event-id');
  if (!eventId) throw new ApiError(400, 'missing_event_id', 'No event id.');

  let body: any;
  try { body = JSON.parse(raw.toString('utf8')); } catch { throw new ApiError(400, 'bad_json', 'Body must be JSON.'); }

  const db = adminDb();
  const { data: seen } = await db.from('webhook_events').select('event_id').eq('event_id', eventId).maybeSingle();
  if (seen) return json(200, { ok: true, duplicate: true });

  const status = STATUS_BY_EVENT[body?.event];
  if (status) await applySubscriptionEvent(db, body.event, status, body?.payload?.subscription?.entity);

  const { error } = await db.from('webhook_events').insert({ event_id: eventId, event: String(body?.event ?? ''), payload: body });
  if (error && error.code !== '23505') {
    console.error('[webhook] log', error);
    throw new ApiError(500, 'db_error', 'Could not save event.');
  }
  return json(200, status ? { ok: true } : { ok: true, ignored: true });
});

async function applySubscriptionEvent(db: SupabaseClient, event: string, status: string, ent?: RzpSubscription) {
  if (!ent?.id || ent.plan_id !== mustEnv('RAZORPAY_PLAN_ID')) return;
  const periodEnd = typeof ent.current_end === 'number' && ent.current_end > 0
    ? new Date(ent.current_end * 1000).toISOString() : null;
  const nowIso = new Date().toISOString();

  const { data: row } = await db.from('subscriptions').select('*').eq('razorpay_subscription_id', ent.id).maybeSingle();

  if (!row) {
    const userId = ent.notes?.clerk_user_id;
    if (!userId) return;
    const { data: other } = await db.from('subscriptions').select('user_id').eq('user_id', userId).maybeSingle();
    if (other) return; // event for an older subscription of this user
    const { error } = await db.from('subscriptions').insert({
      user_id: userId, plan: 'pro_monthly', status, razorpay_subscription_id: ent.id,
      pro_until: EXTENDS.has(event) ? periodEnd : null, updated_at: nowIso,
    });
    if (error) { console.error('[webhook] insert', error); throw new ApiError(500, 'db_error', 'Could not save.'); }
    return;
  }

  if (FINAL.has(row.status) && !FINAL.has(status)) return;

  const update: Record<string, unknown> = { status, updated_at: nowIso };
  if (EXTENDS.has(event) && periodEnd && (!row.pro_until || Date.parse(periodEnd) > Date.parse(row.pro_until))) {
    update.pro_until = periodEnd;
  }
  if (status === 'cancelled' || status === 'completed') update.cancel_at_period_end = false;

  const { error } = await db.from('subscriptions').update(update).eq('razorpay_subscription_id', ent.id);
  if (error) { console.error('[webhook] update', error); throw new ApiError(500, 'db_error', 'Could not save.'); }
}
```

Note: someone who cancelled but is still Pro can subscribe again. The new subscription replaces the old id in their row and starts charging now; `pro_until` becomes the later of the two dates. The old subscription's final `cancelled` event is then ignored (the "older subscription" rule).

### POST /api/receipt/scan

- **Who calls it:** the new bill screen (`app/bill/new.tsx`). Before calling, the app resizes the photo to at most 1600 px on the long side and uploads it to the private bucket `receipts` at `{room_id}/{uuid}.jpg`. The storage policy `receipts_upload` allows the upload only for Pro members of that room.
- **Auth:** Clerk token.
- **Request:**

```json
{ "room_id": "6f1c2d3e-4b5a-4c6d-8e7f-1a2b3c4d5e6f", "path": "6f1c2d3e-4b5a-4c6d-8e7f-1a2b3c4d5e6f/0b9a8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d.jpg" }
```

- **Response 200:**

```json
{
  "merchant": "Sagar Ratna",
  "items": [
    { "name": "Masala Dosa", "qty": 2, "amount_paise": 36000 },
    { "name": "Filter Coffee", "qty": 3, "amount_paise": 18000 },
    { "name": "Paneer Butter Masala", "qty": 1, "amount_paise": 30000 }
  ],
  "items_total_paise": 84000,
  "tax_paise": 4200,
  "service_paise": 0,
  "discount_paise": 0,
  "extra_paise": 4200,
  "total_paise": 88200,
  "warnings": [],
  "scans_left_today": 27
}
```

- **How the app uses it:** it fills the item split screen. When saving, it calls `create_expense` with `p_split_type = 'items'`, `p_amount_paise = total_paise`, `p_items = [{ name, amount_paise, user_ids }]` (the user picks people per item; `qty` is only shown), `p_items_extra_paise = extra_paise`, `p_receipt_path = path`, and `p_shares` from `splitItems()` in `/lib/money.ts`. The database checks that items plus extra equal the amount. The scan itself saves nothing.
- **Errors:** `unauthorized` 401, `bad_json` 400, `invalid_input` 400, `bad_receipt_path` 400, `not_a_member` 403, `pro_required` 403, `room_archived` 409, `scan_limit_reached` 429, `receipt_not_found` 404, `receipt_too_large` 413, `scan_timeout` 504, `scan_failed` 502, `receipt_unreadable` 422.
- **Tables:** `room_members`, `rooms`, RPC `is_pro` (the service role can call it), `receipt_scans` (count, insert, update), Storage bucket `receipts` (download).

**`warnings` values:** `items_trimmed` (more than 60 lines; only the first 60 kept), `skipped_lines` (some lines had no name or no positive amount), `total_missing` (no total printed; total was worked out from the parts), `totals_differ` (printed total is ₹1 or more away from items + tax + service - discount; the app should ask the user to check). `extra_paise` is always `total_paise - items_total_paise`, so the bill adds up even when the model misreads a tax line or there is a round off.

Steps:

1. `requireUser()`; `readJson()`.
2. `room_id` must match `UUID_RE`; `path` must be `{room_id}/{uuid}.jpg|png|webp` (the same rule `create_expense` uses). Else 400 `invalid_input` or `bad_receipt_path`.
3. Member check in `room_members`: else 403 `not_a_member`. Room `archived_at` set: 409 `room_archived`.
4. `is_pro(user)` false: 403 `pro_required`.
5. Atomically claim a scan slot via RPC `claim_receipt_scan(userId, roomId, 30)` (takes a per-user `pg_advisory_xact_lock`, checks rolling 24 h count < 30, inserts `receipt_scans` with `ok = false`). Raises `scan_limit_reached` (429) if 30 or more.
6. Download the file with the service role. Error: 404 `receipt_not_found`. Over 5 MB: 413 `receipt_too_large`.
7. Send to Gemini (prompt and schema below) with an 18 s timeout.
8. Parse and validate (below). Nothing usable: 422 `receipt_unreadable`.
9. Update the claimed `receipt_scans` row to `ok = true`. Return the result.

**The exact Gemini prompt** (send as the text part, followed by the image part):

```text
You read photos of Indian shop and restaurant bills. Reply with JSON only, matching the given schema.

Rules:
1. All money is in Indian rupees. Write amounts as plain numbers with at most 2 decimals. No rupee sign, no commas. Example: 1250.5
2. items: one entry for each line that was charged. name is the item name as printed, cleaned up, at most 80 characters. qty is the quantity, or 1 if no quantity is printed. amount is the line total for that item (quantity times unit price), not the unit price.
3. Never put tax, GST, CGST, SGST, VAT, cess, service charge, tip, discount, round off, subtotal or total lines in items.
4. tax: the sum of all tax lines (GST, CGST, SGST, VAT, cess). 0 if none.
5. service: service charge plus tip. 0 if none.
6. discount: the sum of all discounts, as a positive number. 0 if none.
7. Ignore round off lines.
8. total: the final amount to pay as printed (Grand Total, Net Payable, Amount Due). null if you cannot read it.
9. merchant: the shop or restaurant name, or null.
10. Do not invent anything that is not printed. If the photo is not a bill or cannot be read, reply with {"merchant": null, "items": [], "tax": 0, "service": 0, "discount": 0, "total": null}.
```

**The JSON the model must return** (also sent as `responseSchema`, rupees as numbers):

```json
{
  "merchant": "Sagar Ratna",
  "items": [ { "name": "Masala Dosa", "qty": 2, "amount": 360 } ],
  "tax": 42,
  "service": 0,
  "discount": 0,
  "total": 882
}
```

`service` holds service charge and tip together. `discount` is an extra field beside the ones in the plan, so a discount can lower the extra amount (item split allows a negative extra).

Validation and conversion (all through `/lib/money.ts`):

| Field | Rule |
| --- | --- |
| `merchant` | string trimmed to 80 chars, else `null` |
| `items` | must be an array; keep at most 60 (warning `items_trimmed`) |
| item `name` | trim, collapse spaces, cut to 80 chars; skip the line if empty (warning `skipped_lines`) |
| item `qty` | finite number above 0, rounded to 2 decimals; else 1 |
| item `amount` | finite number above 0, converted with `parseRupeesToPaise(n.toFixed(2))`; skip the line if null or 0 (warning `skipped_lines`) |
| `tax`, `service`, `discount` | finite number 0 or more, converted the same way; else 0 |
| `total` | converted the same way; if missing or invalid, `items + tax + service - discount` (warning `total_missing`) |
| result | at least one item, and `total_paise` between 1 and `MAX_BILL_PAISE` (₹10,00,000); else 422 `receipt_unreadable` |

```ts
// api/receipt/scan.ts
import { requireUser } from '../_lib/auth';
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv, readJson, UUID_RE } from '../_lib/http';
import { MAX_BILL_PAISE, parseRupeesToPaise } from '../../lib/money';

const DAILY_LIMIT = 30;
const MAX_BYTES = 5 * 1024 * 1024;
const FILE_RE = /^[0-9a-f-]{36}[.](jpg|png|webp)$/;
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const PROMPT = `...paste the exact prompt text above...`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    merchant: { type: 'STRING', nullable: true },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: { type: 'STRING' }, qty: { type: 'NUMBER' }, amount: { type: 'NUMBER' } },
        required: ['name', 'qty', 'amount'],
      },
    },
    tax: { type: 'NUMBER' },
    service: { type: 'NUMBER' },
    discount: { type: 'NUMBER' },
    total: { type: 'NUMBER', nullable: true },
  },
  required: ['merchant', 'items', 'tax', 'service', 'discount', 'total'],
};

function toPaise(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
  return parseRupeesToPaise(v.toFixed(2));
}

export const POST = handle(async (request) => {
  const { userId } = await requireUser(request);
  const body = await readJson<{ room_id?: string; path?: string }>(request);
  const roomId = String(body.room_id ?? '');
  const path = String(body.path ?? '');
  if (!UUID_RE.test(roomId)) throw new ApiError(400, 'invalid_input', 'room_id is missing.');
  const [folder, file, ...rest] = path.split('/');
  if (folder !== roomId || rest.length || !file || !FILE_RE.test(file)) {
    throw new ApiError(400, 'bad_receipt_path', 'That photo path is not valid.');
  }

  const db = adminDb();
  const { data: member } = await db.from('room_members').select('user_id')
    .eq('room_id', roomId).eq('user_id', userId).maybeSingle();
  if (!member) throw new ApiError(403, 'not_a_member', 'You are not in this room.');
  const { data: room } = await db.from('rooms').select('archived_at').eq('id', roomId).single();
  if (room?.archived_at) throw new ApiError(409, 'room_archived', 'This room is archived.');

  const { data: pro } = await db.rpc('is_pro', { p_user: userId });
  if (pro !== true) throw new ApiError(403, 'pro_required', 'Receipt scan is a Pro feature.');

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from('receipt_scans').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', since);
  const used = count ?? 0;
  if (used >= DAILY_LIMIT) throw new ApiError(429, 'scan_limit_reached', "You have used today's 30 receipt scans. Try again tomorrow.");

  const { data: scanRow } = await db.from('receipt_scans')
    .insert({ user_id: userId, room_id: roomId, ok: false }).select('id').single();

  const { data: blob, error: dlErr } = await db.storage.from('receipts').download(path);
  if (dlErr || !blob) throw new ApiError(404, 'receipt_not_found', 'Could not find the photo. Please upload it again.');
  if (blob.size > MAX_BYTES) throw new ApiError(413, 'receipt_too_large', 'Photo is bigger than 5 MB.');
  const base64 = Buffer.from(await blob.arrayBuffer()).toString('base64');
  const mime = MIME[file.split('.')[1]];

  const parsed = await askGemini(base64, mime);
  const result = validate(parsed);

  if (scanRow?.id) await db.from('receipt_scans').update({ ok: true }).eq('id', scanRow.id);
  return json(200, { ...result, scans_left_today: Math.max(0, DAILY_LIMIT - used - 1) });
});

async function askGemini(base64: string, mime: string): Promise<any> {
  const model = mustEnv('GEMINI_MODEL');
  let res: globalThis.Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': mustEnv('GEMINI_API_KEY') },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: base64 } }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA },
      }),
      signal: AbortSignal.timeout(18_000),
    });
  } catch (e: any) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      throw new ApiError(504, 'scan_timeout', 'Reading the bill took too long. Try again or type it in.');
    }
    throw new ApiError(502, 'scan_failed', 'Could not read the bill right now.');
  }
  if (!res.ok) {
    console.error('[scan] gemini', res.status, await res.text().catch(() => ''));
    throw new ApiError(502, 'scan_failed', 'Could not read the bill right now.');
  }
  const out: any = await res.json();
  const text = out?.candidates?.[0]?.content?.parts?.[0]?.text;
  try { return JSON.parse(String(text)); } catch {
    throw new ApiError(422, 'receipt_unreadable', 'Could not read this bill. Try a clearer photo or type it in.');
  }
}

function validate(g: any) {
  const unreadable = () => new ApiError(422, 'receipt_unreadable', 'Could not read this bill. Try a clearer photo or type it in.');
  if (!g || !Array.isArray(g.items)) throw unreadable();
  const warnings: string[] = [];
  let lines: any[] = g.items;
  if (lines.length > 60) { lines = lines.slice(0, 60); warnings.push('items_trimmed'); }

  const items: { name: string; qty: number; amount_paise: number }[] = [];
  let skipped = false;
  for (const it of lines) {
    const name = String(it?.name ?? '').replace(/ +/g, ' ').trim().slice(0, 80);
    const amount = toPaise(it?.amount);
    if (!name || !amount) { skipped = true; continue; }
    const q = Number(it?.qty);
    items.push({ name, qty: Number.isFinite(q) && q > 0 ? Math.round(q * 100) / 100 : 1, amount_paise: amount });
  }
  if (skipped) warnings.push('skipped_lines');
  if (items.length === 0) throw unreadable();

  const itemsTotal = items.reduce((a, i) => a + i.amount_paise, 0);
  const tax = toPaise(g.tax) ?? 0;
  const service = toPaise(g.service) ?? 0;
  const discount = toPaise(g.discount) ?? 0;
  const computed = itemsTotal + tax + service - discount;
  let total = g.total == null ? null : toPaise(g.total);
  if (!total) { total = computed; warnings.push('total_missing'); }
  else if (Math.abs(total - computed) >= 100) warnings.push('totals_differ');
  if (total < 1 || total > MAX_BILL_PAISE) throw unreadable();

  return {
    merchant: typeof g.merchant === 'string' && g.merchant.trim() ? g.merchant.trim().slice(0, 80) : null,
    items,
    items_total_paise: itemsTotal,
    tax_paise: tax,
    service_paise: service,
    discount_paise: discount,
    extra_paise: total - itemsTotal,
    total_paise: total,
    warnings,
  };
}
```

App call: `apiFetch('/api/receipt/scan', getToken, { body: { room_id, path }, timeoutMs: 30000 })`. Show a "Reading the bill..." state; after a 504 or 422, offer "Type it in instead".

### POST /api/account/delete

- **Who calls it:** the account settings screen, after the user confirms "Delete my account".
- **Auth:** Clerk token.
- **Request:** `{}`.
- **Response 200:** `{ "ok": true }`. The app then signs out of Clerk, clears React Query and goes to the login screen.
- **Errors:** `unauthorized` 401, `not_settled` 409 (owes or is owed ₹1 or more in some room), `db_error` 500, `delete_not_confirmed` 500, `razorpay_error` 502, `clerk_delete_failed` 502. All are safe to retry.
- **Tables and calls:** RPC `delete_my_account()` with the user's own token (so `requesting_user_id()` is the caller), `profiles` (read with the service role to confirm), `subscriptions`, Razorpay cancel, Clerk Backend API `users.deleteUser`.

Steps:

1. `requireUser()`.
2. `userDb(token).rpc('delete_my_account')`. Refuses with `pending_payment` (409) or `not_settled` (409) if unresolved; otherwise leaves rooms, deletes push tokens, and blanks the profile to "Deleted user" with `deleted_at`.
3. Confirm with the service role that `profiles.deleted_at` is now set (or that no profile exists, for someone who never finished onboarding). If not: 500 `delete_not_confirmed`, and do not touch Clerk.
4. If the `subscriptions` row has status `created`, `authenticated`, `active`, `pending` or `halted`, cancel it safely via `cancelPreviousSubscription()` before setting `status = 'cancelled'` in Supabase.
5. Delete the Clerk user. A 404 from Clerk means it is already gone: success. Other failures: 502 `clerk_delete_failed` (a retry runs steps 2 to 5 again harmlessly).

```ts
// api/account/delete.ts
import { createClerkClient } from '@clerk/backend';
import { requireUser } from '../_lib/auth';
import { adminDb, userDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv } from '../_lib/http';
import { rzp } from '../_lib/razorpay';

export const POST = handle(async (request) => {
  const { userId, token } = await requireUser(request);

  const { error } = await userDb(token).rpc('delete_my_account');
  if (error) {
    if (error.message === 'not_settled') throw new ApiError(409, 'not_settled', 'Settle up in every room before deleting your account.');
    console.error('[delete] rpc', error);
    throw new ApiError(500, 'db_error', 'Could not delete your account. Please try again.');
  }

  const db = adminDb();
  const { data: profile } = await db.from('profiles').select('deleted_at').eq('id', userId).maybeSingle();
  if (profile && !profile.deleted_at) throw new ApiError(500, 'delete_not_confirmed', 'Could not delete your account. Please try again.');

  const { data: sub } = await db.from('subscriptions').select('*').eq('user_id', userId).maybeSingle();
  if (sub && ['active', 'authenticated', 'pending'].includes(sub.status)) {
    await rzp(`/subscriptions/${sub.razorpay_subscription_id}/cancel`, { method: 'POST', body: { cancel_at_cycle_end: 0 } });
    await db.from('subscriptions')
      .update({ status: 'cancelled', cancel_at_period_end: false, updated_at: new Date().toISOString() })
      .eq('user_id', userId);
  }

  try {
    await createClerkClient({ secretKey: mustEnv('CLERK_SECRET_KEY') }).users.deleteUser(userId);
  } catch (e: any) {
    if (e?.status !== 404) {
      console.error('[delete] clerk', e);
      throw new ApiError(502, 'clerk_delete_failed', 'Almost done. Please tap Delete again.');
    }
  }
  return json(200, { ok: true });
});
```

### GET /api/cron/reminders

- **Who calls it:** Vercel Cron, daily at `30 3 * * *` UTC (09:00 IST), on the production deployment only.
- **Auth:** `Authorization: Bearer <CRON_SECRET>`, compared with `safeEqual()`. Wrong or missing: 401 `unauthorized`.
- **Request:** none.
- **Response 200:**

```json
{ "ok": true, "creditors": 4, "rooms": 6, "reminders": 5, "pushes_ok": 7, "pushes_failed": 0, "tokens_removed": 1 }
```

- **Errors:** `unauthorized` 401, `db_error` 500.
- **Tables:** `subscriptions`, `profiles` (`auto_remind`, `remind_every_days`, `display_name`, `deleted_at`), `room_members` joined to `rooms`, view `room_balances`, `reminder_log` (read and insert), `push_tokens` (read; dead ones deleted by `sendExpoPush`). All with the service role.

What counts:

- A **creditor** is a Pro user (`subscriptions.pro_until > now`) whose profile has `auto_remind = true` and `deleted_at is null`.
- For each non-archived room a creditor is in, compute `settleUp(nets)` from `/lib/money.ts` with every `room_balances` row of that room (former members too, so the nets add up to 0).
- Each transfer `{ from: debtor, to: creditor }` with `amountPaise >= 100` is one reminder.
- Skip it if `reminder_log` has a row with the same `room_id`, `from_user = creditor` and `to_user = debtor` sent in the last `remind_every_days` (3 or 7) days. So each debtor gets at most one reminder per room from that creditor in that window.
- Skip debtors whose profile is deleted or who have no push tokens (nothing is logged for them).
- Push: title = room emoji and name (`🏠 Flat 302`); body exactly `Friendly reminder from Asha: you owe ₹300` (creditor's `display_name`, amount with `formatINR`); data `{ type: 'reminder', room_id }`. One message per token of the debtor.
- Insert one `reminder_log` row `{ room_id, from_user, to_user, amount_paise }` per reminder sent.

```ts
// api/cron/reminders.ts
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv, safeEqual } from '../_lib/http';
import { sendExpoPush, type PushMessage } from '../_lib/push';
import { formatINR, settleUp } from '../../lib/money';

const DAY = 24 * 3600 * 1000;

export const GET = handle(async (request) => {
  if (!safeEqual(request.headers.get('authorization') ?? '', `Bearer ${mustEnv('CRON_SECRET')}`)) {
    throw new ApiError(401, 'unauthorized', 'Not allowed.');
  }
  const db = adminDb();
  const now = Date.now();
  const fail = (e: unknown) => { console.error('[cron]', e); return new ApiError(500, 'db_error', 'Database error.'); };

  const { data: subs, error: e1 } = await db.from('subscriptions').select('user_id').gt('pro_until', new Date(now).toISOString());
  if (e1) throw fail(e1);
  if (!subs?.length) return json(200, { ok: true, creditors: 0, rooms: 0, reminders: 0 });

  const { data: creditors, error: e2 } = await db.from('profiles')
    .select('id, display_name, remind_every_days')
    .in('id', subs.map((s) => s.user_id)).eq('auto_remind', true).is('deleted_at', null);
  if (e2) throw fail(e2);
  if (!creditors?.length) return json(200, { ok: true, creditors: 0, rooms: 0, reminders: 0 });
  const credById = new Map(creditors.map((c) => [c.id, c]));

  const { data: mems, error: e3 } = await db.from('room_members')
    .select('room_id, user_id, rooms!inner(name, emoji, archived_at)')
    .in('user_id', creditors.map((c) => c.id)).is('rooms.archived_at', null);
  if (e3) throw fail(e3);
  const roomInfo = new Map<string, { name: string; emoji: string; creditors: string[] }>();
  for (const m of (mems ?? []) as any[]) {
    const r = roomInfo.get(m.room_id) ?? { name: m.rooms.name, emoji: m.rooms.emoji, creditors: [] };
    r.creditors.push(m.user_id);
    roomInfo.set(m.room_id, r);
  }
  const roomIds = [...roomInfo.keys()];
  if (!roomIds.length) return json(200, { ok: true, creditors: creditors.length, rooms: 0, reminders: 0 });

  const [{ data: bal, error: e4 }, { data: recent, error: e5 }] = await Promise.all([
    db.from('room_balances').select('room_id, user_id, net_paise').in('room_id', roomIds),
    db.from('reminder_log').select('room_id, from_user, to_user, sent_at').in('room_id', roomIds)
      .gte('sent_at', new Date(now - 7 * DAY).toISOString()),
  ]);
  if (e4) throw fail(e4);
  if (e5) throw fail(e5);

  type Due = { room_id: string; from_user: string; to_user: string; amount_paise: number };
  const due: Due[] = [];
  for (const roomId of roomIds) {
    const nets: Record<string, number> = {};
    for (const b of bal ?? []) if (b.room_id === roomId) nets[b.user_id] = Number(b.net_paise);
    let transfers: ReturnType<typeof settleUp> = [];
    try { transfers = settleUp(nets); } catch (e) { console.error('[cron] nets do not add up', roomId, e); continue; }
    for (const t of transfers) {
      const c = credById.get(t.to);
      if (!c || !roomInfo.get(roomId)!.creditors.includes(t.to) || t.amountPaise < 100) continue;
      const windowStart = now - c.remind_every_days * DAY;
      const sentRecently = (recent ?? []).some((r) => r.room_id === roomId && r.from_user === t.to
        && r.to_user === t.from && Date.parse(r.sent_at) > windowStart);
      if (!sentRecently) due.push({ room_id: roomId, from_user: t.to, to_user: t.from, amount_paise: t.amountPaise });
    }
  }
  if (!due.length) return json(200, { ok: true, creditors: creditors.length, rooms: roomIds.length, reminders: 0 });

  const debtorIds = [...new Set(due.map((d) => d.to_user))];
  const [{ data: liveDebtors }, { data: tokens }] = await Promise.all([
    db.from('profiles').select('id').in('id', debtorIds).is('deleted_at', null),
    db.from('push_tokens').select('token, user_id').in('user_id', debtorIds),
  ]);
  const live = new Set((liveDebtors ?? []).map((p) => p.id));

  const messages: PushMessage[] = [];
  const logRows: Due[] = [];
  for (const d of due) {
    if (!live.has(d.to_user)) continue;
    const toks = (tokens ?? []).filter((t) => t.user_id === d.to_user);
    if (!toks.length) continue;
    const room = roomInfo.get(d.room_id)!;
    const body = `Friendly reminder from ${credById.get(d.from_user)!.display_name}: you owe ${formatINR(d.amount_paise)}`;
    for (const t of toks) {
      messages.push({ to: t.token, title: `${room.emoji} ${room.name}`, body, data: { type: 'reminder', room_id: d.room_id } });
    }
    logRows.push(d);
  }

  const sent = await sendExpoPush(messages);
  if (logRows.length) {
    const { error } = await db.from('reminder_log').insert(logRows);
    if (error) throw fail(error);
  }
  return json(200, { ok: true, creditors: creditors.length, rooms: roomIds.length, reminders: logRows.length,
    pushes_ok: sent.ok, pushes_failed: sent.failed, tokens_removed: sent.removed });
});
```

The database does not stop a Free user from switching `auto_remind` on (it is a plain profile column). That is fine: the cron only looks at Pro users, and the app shows the switch only to Pro users.

### POST /api/hooks/message

- **Who calls it:** the Supabase database webhook on `INSERT` into `public.messages` (setup in section 5).
- **Auth:** header `x-hisaab-hook-secret` must equal `HOOK_SECRET` (`safeEqual()`). Else 401 `unauthorized`.
- **Request (what Supabase sends):**

```json
{
  "type": "INSERT",
  "table": "messages",
  "schema": "public",
  "record": {
    "id": 812,
    "room_id": "6f1c2d3e-4b5a-4c6d-8e7f-1a2b3c4d5e6f",
    "sender_id": "user_2abc",
    "kind": "text",
    "body": "Who has the cab receipt?",
    "expense_id": null,
    "payment_id": null,
    "created_at": "2026-12-12T08:15:00.123+00:00"
  },
  "old_record": null
}
```

- **Response 200:** `{ "ok": true, "pushes_ok": 3, "pushes_failed": 0, "tokens_removed": 0 }` or `{ "ok": true, "skipped": true }`.
- **Errors:** `unauthorized` 401, `bad_json` 400.
- **Tables:** `rooms`, `room_members`, `profiles`, `push_tokens` (service role). Dead tokens are deleted by `sendExpoPush` when Expo reports `DeviceNotRegistered`.

Steps:

1. Check the secret.
2. Skip (200) unless `type = 'INSERT'`, `table = 'messages'` and `record` is present.
3. Load the room (`name`, `emoji`), its members, and the sender's `display_name` (if `sender_id` is not null; cron messages have none).
4. Recipients = members other than the sender. Load their `push_tokens`. None: 200 with zero pushes.
5. Build the push (body cut to 140 characters):

| `kind` | Title | Body |
| --- | --- | --- |
| `text` | `🏠 Flat 302` | `Asha: Who has the cab receipt?` |
| `expense` | same | `Asha added a bill: Dinner at Toit` (the message body is the bill title) |
| `payment` | same | the message body as is (`Asha paid Ravi`, `Ravi got cash from Asha`) |
| `system` | same | the message body as is (`Ravi confirmed the payment from Asha`) |

6. Data `{ type: 'message', room_id }`, so a tap opens `room/[id]`.

```ts
// api/hooks/message.ts
import { adminDb } from '../_lib/admin';
import { ApiError, handle, json, mustEnv, readJson, safeEqual } from '../_lib/http';
import { sendExpoPush, type PushMessage } from '../_lib/push';

type MessageRow = { id: number; room_id: string; sender_id: string | null; kind: 'text' | 'expense' | 'payment' | 'system'; body: string };
type HookPayload = { type?: string; table?: string; record?: MessageRow | null };

export const POST = handle(async (request) => {
  if (!safeEqual(request.headers.get('x-hisaab-hook-secret') ?? '', mustEnv('HOOK_SECRET'))) {
    throw new ApiError(401, 'unauthorized', 'Not allowed.');
  }
  const p = await readJson<HookPayload>(request);
  const m = p.record;
  if (p.type !== 'INSERT' || p.table !== 'messages' || !m) return json(200, { ok: true, skipped: true });

  const db = adminDb();
  const [{ data: room }, { data: members }, { data: sender }] = await Promise.all([
    db.from('rooms').select('name, emoji').eq('id', m.room_id).maybeSingle(),
    db.from('room_members').select('user_id').eq('room_id', m.room_id),
    m.sender_id ? db.from('profiles').select('display_name').eq('id', m.sender_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!room) return json(200, { ok: true, skipped: true });

  const recipients = (members ?? []).map((x) => x.user_id).filter((id) => id !== m.sender_id);
  if (!recipients.length) return json(200, { ok: true, pushes_ok: 0 });
  const { data: tokens } = await db.from('push_tokens').select('token').in('user_id', recipients);
  if (!tokens?.length) return json(200, { ok: true, pushes_ok: 0 });

  const name = (sender as { display_name?: string } | null)?.display_name ?? 'Someone';
  const text = m.kind === 'text' ? `${name}: ${m.body}`
    : m.kind === 'expense' ? `${name} added a bill: ${m.body}`
    : m.body;
  const body = text.length > 140 ? `${text.slice(0, 139)}…` : text;

  const messages: PushMessage[] = tokens.map((t) => ({
    to: t.token, title: `${room.emoji} ${room.name}`, body, data: { type: 'message', room_id: m.room_id },
  }));
  const sent = await sendExpoPush(messages);
  return json(200, { ok: true, pushes_ok: sent.ok, pushes_failed: sent.failed, tokens_removed: sent.removed });
});
```

Pushes go only to the Android APK (Expo push tokens). iPhone web app users and Expo Go get none; they see new messages through Realtime while the app is open.

## 3. RPC reference

### How the app calls the database

- Use the client from `lib/supabase.ts` `useSupabase()` (Clerk token attached). Mutations live in `lib/mutations.ts`, reads in `lib/queries.ts`.
- Every RPC raises errors as `raise exception '<code>'`. In supabase-js, `error.message` is the code (`'shares_do_not_add_up'`), `error.code` is the SQLSTATE (`'P0001'`, `'P0002'`, `'42501'`, `'28000'`), and `error.details` holds extra detail (for `pro_required` it is the feature name).
- Show errors with `dbErrorText(error)` from `lib/errors.ts`, which maps the code to the wording in the schema doc.
- Parameter names must match exactly (`p_room_id`, not `room_id`). A wrong name or type gives PostgREST error `PGRST202`.
- Who may call: every RPC below runs as `security definer` (except `my_rooms`, which runs with the caller's RLS) and works out the caller from the Clerk token with `requesting_user_id()`. "Signed-in user" means anyone with a valid token; the function then checks membership or ownership itself.

```ts
// Pattern used everywhere (lib/mutations.ts)
const { data, error } = await supabase.rpc('leave_room', { p_room_id: roomId });
if (error) throw error; // the screen shows dbErrorText(error)
```

### Rooms and joining (001, replaced in 004)

#### create\_room(p\_name text, p\_emoji text default '💸') returns rooms row

- **Who:** any signed-in user with a profile.
- **Does:** makes the room with a fresh 6-character code, adds the caller as `owner`, posts "Asha created the room".
- **Returns:** the full `rooms` row: `id, name, emoji, invite_code, created_by, created_at, archived_at`.
- **Errors:** `not_signed_in`, `no_profile`, `room_limit_reached` (Free user already in 3 active rooms), check violation if the name is not 1 to 40 characters after trimming or the emoji is over 8 characters.

```ts
const { data: room, error } = await supabase.rpc('create_room', { p_name: 'Goa trip', p_emoji: '🏖️' });
// room.id, room.invite_code
```

#### room\_preview(p\_code text) returns setof (name text, emoji text, member\_count int)

- **Who:** any signed-in user. Spaces are removed and the code is upper-cased.
- **Returns:** one row for a valid code of a non-archived room, zero rows otherwise.
- **Counts toward the join limit:** every call is one attempt (20 per hour per person), found or not.
- **Errors:** `not_signed_in`, `too_many_join_attempts`.

```ts
const { data, error } = await supabase.rpc('room_preview', { p_code: 'AB12CD' });
const preview = data?.[0] ?? null; // null = code not found
```

#### join\_room(p\_code text) returns uuid or null

- **Who:** any signed-in user with a profile.
- **Returns:** the room id. Already a member: returns the id at once (not counted). Wrong or archived code: returns **null** (no error, so the counted attempt is kept).
- **Errors:** `not_signed_in`, `no_profile`, `too_many_join_attempts`, `room_limit_reached`.

```ts
const { data: roomId, error } = await supabase.rpc('join_room', { p_code: code });
if (!error && roomId === null) { /* show "No room with that code" */ }
```

### Bills (002)

Shapes used by the bill RPCs:

```ts
type ShareIn = { user_id: string; share_paise: number; percent_bp?: number }; // percent_bp only for 'percent' (12.5% = 1250)
type ItemIn = { name: string; amount_paise: number; user_ids: string[] };   // only for 'items'
```

Shares always hold the final paise per person, worked out with `/lib/money.ts`. The database checks them; it does not split.

#### create\_expense(...) returns uuid

```sql
create_expense(
  p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text, p_shares jsonb,
  p_category text default 'other', p_spent_on date default null, p_note text default null,
  p_items jsonb default null, p_items_extra_paise bigint default 0, p_receipt_path text default null,
  p_client_request_id uuid default null) returns uuid
```

- **Who:** a member of the room. `p_paid_by` must also be a member.
- **Does:** inserts the bill, shares and items, posts a chat message of kind `expense` with the title. `p_spent_on` null means today in IST.
- **Rules checked:** `p_split_type` in `equal, exact, percent, items`; shares add up to the amount; at least one share above 0; percent shares total 10000 basis points; item amounts plus `p_items_extra_paise` equal the amount; every item has people; `items` split and `p_receipt_path` need Pro; receipt path must be `{room_id}/{uuid}.jpg|png|webp`.
- **Retry safe:** the same `p_client_request_id` from the same user returns the first bill id before any check.
- **Errors:** `not_signed_in`, `not_a_member`, `room_archived`, `payer_not_member`, `pro_required` (detail `item_split` or `receipt_scan`), `bad_receipt_path`, `shares_required`, `duplicate_share_user`, `share_user_not_member`, `bad_share`, `percent_required`, `shares_do_not_add_up`, `all_shares_zero`, `percent_not_100`, `items_required`, `item_needs_people`, `items_do_not_add_up`; check violations for title (1 to 80), amount (1 to 10,00,00,000 paise), category (one of the 9), note (500).

```ts
const { data: expenseId, error } = await supabase.rpc('create_expense', {
  p_room_id: roomId,
  p_title: 'Dinner at Toit',
  p_amount_paise: 300000,
  p_paid_by: myId,
  p_split_type: 'equal',
  p_shares: Object.entries(splitEqual(300000, memberIds)).map(([user_id, share_paise]) => ({ user_id, share_paise })),
  p_category: 'food',
  p_client_request_id: requestId, // from lib/ids.ts, made once per form
});
```

#### update\_expense(...) returns uuid

```sql
update_expense(
  p_expense_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text, p_shares jsonb,
  p_category text default 'other', p_spent_on date default null, p_note text default null,
  p_items jsonb default null, p_items_extra_paise bigint default 0) returns uuid
```

- **Who:** only the person who created the bill, while still a member. Replaces all shares and items. `p_spent_on` null keeps the old date. The receipt photo and recurring link stay. Posts a `system` message "Asha edited Dinner at Toit".
- **Errors:** `not_signed_in`, `expense_not_found` (also for a deleted bill), `not_creator`, `not_a_member`, `room_archived`, `payer_not_member`, `pro_required` (`item_split`), and every share and item error listed for `create_expense`.

```ts
await supabase.rpc('update_expense', { p_expense_id: id, p_title, p_amount_paise, p_paid_by, p_split_type, p_shares, p_category, p_note });
```

#### delete\_expense(p\_expense\_id uuid) returns void

- **Who:** the creator. Soft delete (`deleted_at`), so it stops counting in balances. Already deleted: does nothing.
- **Errors:** `not_signed_in`, `expense_not_found`, `not_creator`, `room_archived`.

```ts
await supabase.rpc('delete_expense', { p_expense_id: id });
```

#### room\_people(p\_room\_id uuid) returns setof (user\_id, display\_name, is\_member, role, joined\_at, upi\_id, upi\_name)

- **Who:** a member of the room (others get zero rows).
- **Returns:** everyone who ever appears in the room. Current members have `is_member = true` and their UPI details; former members have `is_member = false` and null UPI fields. Use it for names on old bills and for the Pay screen.
- **Errors:** none.

```ts
const { data: people } = await supabase.rpc('room_people', { p_room_id: roomId });
```

#### my\_rooms() returns setof (room\_id, name, emoji, role, member\_count, last\_message\_at, my\_net\_paise, archived\_at)

- **Who:** any signed-in user. Sorted by latest message first.
- **Errors:** none.

```ts
const { data: rooms } = await supabase.rpc('my_rooms');
```

### Payments (003)

#### record\_payment(...) returns uuid

```sql
record_payment(p_room_id uuid, p_to_user text, p_amount_paise bigint, p_method text,
  p_note text default null, p_client_request_id uuid default null) returns uuid
```

- **Who:** the payer, a member, paying another member. Called after "Did your payment go through?" gets Yes.
- **Does:** inserts a `pending` payment (copies the receiver's UPI ID and name when `p_method = 'upi'`), posts a `payment` message "Asha paid Ravi". Pending does not change balances.
- **Limits (table checks):** `p_method` is `upi` or `cash`; UPI ₹1 to ₹1,00,000 (100 to 10000000 paise); cash ₹1 to ₹10,00,000; you cannot pay yourself; note up to 200 characters.
- **Errors:** `not_signed_in`, `not_a_member`, `room_archived`, and the check violations above.

```ts
const { data: paymentId } = await supabase.rpc('record_payment', {
  p_room_id: roomId, p_to_user: raviId, p_amount_paise: 30000, p_method: 'upi', p_client_request_id: requestId,
});
```

#### confirm\_payment(p\_payment\_id uuid, p\_accepted boolean) returns text

- **Who:** the receiver only. `true` confirms (counts in balances), `false` marks it `rejected`. Calling again with the same answer returns the status without error.
- **Returns:** `'confirmed'` or `'rejected'`.
- **Errors:** `not_signed_in`, `payment_not_found`, `not_receiver`, `payment_already_decided`.

```ts
const { data: status } = await supabase.rpc('confirm_payment', { p_payment_id: id, p_accepted: true });
```

#### cancel\_payment(p\_payment\_id uuid) returns void

- **Who:** the payer, while it is pending. Already cancelled: does nothing.
- **Errors:** `not_signed_in`, `payment_not_found`, `not_payer`, `payment_already_decided`.

```ts
await supabase.rpc('cancel_payment', { p_payment_id: id });
```

#### record\_cash\_received(...) returns uuid

```sql
record_cash_received(p_room_id uuid, p_from_user text, p_amount_paise bigint,
  p_note text default null, p_client_request_id uuid default null) returns uuid
```

- **Who:** the receiver. Confirmed at once (counts immediately). Posts "Ravi got cash from Asha".
- **Errors:** `not_signed_in`, `not_a_member`, `room_archived`, check violations (₹1 to ₹10,00,000, not yourself, note 200).

```ts
await supabase.rpc('record_cash_received', { p_room_id: roomId, p_from_user: ashaId, p_amount_paise: 50000, p_client_request_id: requestId });
```

### Room management, push, account (004)

#### save\_push\_token(p\_token text, p\_platform text) returns void

- **Who:** any signed-in user, on the APK after getting an Expo push token. If the phone's token belonged to another account, it moves to this one.
- **Rules:** the token must look like `ExponentPushToken[...]`; `p_platform` is `android`, `ios` or `web`.
- **Errors:** `not_signed_in`, `bad_push_token`, check violation on platform.

```ts
await supabase.rpc('save_push_token', { p_token: token, p_platform: 'android' });
```

#### update\_room(p\_room\_id uuid, p\_name text, p\_emoji text) returns void

- **Who:** the owner. An empty emoji keeps the old one. Posts "Asha renamed the room to ...".
- **Errors:** `not_signed_in`, `not_owner`, `room_archived`, check violation on name (1 to 40).

```ts
await supabase.rpc('update_room', { p_room_id: roomId, p_name: 'Goa 2027', p_emoji: '🌴' });
```

#### rotate\_invite\_code(p\_room\_id uuid) returns text

- **Who:** the owner. The old code stops working at once. Returns the new code.
- **Errors:** `not_signed_in`, `not_owner`.

```ts
const { data: newCode } = await supabase.rpc('rotate_invite_code', { p_room_id: roomId });
```

#### remove\_member(p\_room\_id uuid, p\_user text) returns void

- **Who:** the owner, removing someone else who is settled (less than ₹1 either way).
- **Errors:** `not_signed_in`, `not_owner`, `use_leave_room` (owner tried to remove themself), `not_a_member`, `member_not_settled`.

```ts
await supabase.rpc('remove_member', { p_room_id: roomId, p_user: raviId });
```

#### leave\_room(p\_room\_id uuid) returns void

- **Who:** a member who is settled. If the owner leaves, the earliest-joined member becomes owner; if nobody is left, the room is archived.
- **Errors:** `not_signed_in`, `not_a_member`, `not_settled`.

#### archive\_room(p\_room\_id uuid) returns void

- **Who:** the owner, once every member is settled. The room becomes read-only and stops counting toward the Free limit.
- **Errors:** `not_signed_in`, `not_owner`, `room_not_settled`.

```ts
await supabase.rpc('archive_room', { p_room_id: roomId });
```

#### delete\_my\_account() returns void

- **Who:** the user, but the app must not call it directly. Call `POST /api/account/delete`, which calls this with the user's token and then deletes the Clerk user.
- **Errors:** `not_signed_in`, `not_settled`.

### Pro (005)

#### my\_plan() returns setof (is\_pro, pro\_until, status, cancel\_at\_period\_end, active\_rooms, room\_limit)

- **Who:** any signed-in user. Always one row. `room_limit` is 3 for Free and null for Pro. `status` is null if the user never subscribed.
- **Used by:** the Pro badge, room limit messages, and the 3 s poll after the Razorpay page closes.
- **Errors:** none.

```ts
const { data, error } = await supabase.rpc('my_plan').single();
// data.is_pro, data.pro_until, data.active_rooms, data.room_limit
```

#### i\_am\_pro() returns boolean

```ts
const { data: isPro } = await supabase.rpc('i_am_pro');
```

#### create\_recurring\_bill(...) returns uuid

```sql
create_recurring_bill(p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text,
  p_people jsonb, p_day_of_month int, p_category text default 'rent') returns uuid
```

- **Who:** a Pro member; `p_paid_by` must be a member.
- **Shapes:** `p_split_type` is `equal` or `exact`. `p_people` is `[{ "user_id": "...", "share_paise": null }]` for equal, with `share_paise` filled for exact. `p_day_of_month` is 1 to 28. First run: this month if the day has not passed (today counts), else next month.
- **Does:** posts "Asha set up a monthly bill: Rent". `run_recurring_bills()` (pg\_cron, daily) adds each due bill once as a normal expense created by this user. It pauses a bill instead (with a chat message) when the creator's Pro has ended (`paused_reason = 'pro_ended'`), the creator, the payer or an exact-split person left (`member_left`), or the room is archived (`room_archived`). Pausing by the user sets `paused_by_user`.
- **Errors:** `not_signed_in`, `pro_required` (`recurring`), `not_a_member`, `shares_required`, `share_user_not_member`, `shares_do_not_add_up` (exact only); check violations for title, amount, split type and day.
- **Note:** `recurring_bills.category` has no check, but the expense it creates does. Always send one of the 9 categories, or the monthly run fails for that bill.

```ts
const { data: billId } = await supabase.rpc('create_recurring_bill', {
  p_room_id: roomId, p_title: 'Rent', p_amount_paise: 4500000, p_paid_by: myId, p_split_type: 'equal',
  p_people: memberIds.map((user_id) => ({ user_id, share_paise: null })), p_day_of_month: 1, p_category: 'rent',
});
```

#### set\_recurring\_bill\_active(p\_bill\_id uuid, p\_active boolean) returns void

- **Who:** the creator. Turning it back on needs Pro, and moves a past `next_run_on` to the next month.
- **Errors:** `not_found`, `not_creator`, `pro_required` (`recurring`, only when turning on).

```ts
await supabase.rpc('set_recurring_bill_active', { p_bill_id: billId, p_active: false });
```

#### delete\_recurring\_bill(p\_bill\_id uuid) returns void

- **Who:** the creator. Bills already added stay. A missing bill does nothing. Posts "Asha stopped the monthly bill: Rent".
- **Errors:** `not_creator`.

#### get\_spending\_summary(p\_from date, p\_to date, p\_room\_id uuid default null) returns setof (month date, category text, my\_share\_paise bigint, bills int)

- **Who:** a Pro user. Only the caller's own shares, only rooms they are still in. Range at most 366 days. Dates as `'YYYY-MM-DD'`.
- **Errors:** `not_signed_in`, `pro_required` (`charts`), `bad_date_range`.

```ts
const { data: rows } = await supabase.rpc('get_spending_summary', { p_from: '2026-01-01', p_to: '2026-12-31' });
```

#### get\_room\_export(p\_room\_id uuid) returns setof (kind, happened\_on, title, category, amount\_paise, paid\_by\_name, to\_name, my\_share\_paise, status, created\_at)

- **Who:** a Pro member of the room. Rows are bills (`kind = 'bill'`) and confirmed or pending payments (`kind = 'payment'`, title is the note or the method), oldest first. Used for the PDF and CSV export.
- **Errors:** `not_signed_in`, `pro_required` (`export`), `not_a_member`.

```ts
const { data: rows } = await supabase.rpc('get_room_export', { p_room_id: roomId });
```

### Helper and internal functions

- Callable but not needed by the app: `requesting_user_id()`, `is_room_member(room uuid)`, `is_room_owner(room uuid)`, `shares_room_with(other text)` (used inside RLS policies), `next_month_day(p_from date, p_day int)`.
- Not callable by the app (execute revoked from `anon` and `authenticated`; the service role and other database functions can still use them): `_create_expense_as`, `_write_expense_parts`, `gen_invite_code`, `note_join_attempt`, `net_in_room`, `is_pro`, `active_room_count`, `assert_room_slot`, `assert_feature`, `is_member_of`, `display_name_of`, `run_recurring_bills`. `/api/receipt/scan` calls `is_pro` with the service role.
- Triggers: `on_upi_change` (posts "Asha changed their UPI ID" in active rooms), `limit_message_rate` (30 text messages a minute).

### Direct table writes (the only non-RPC writes)

**1. Plain text chat message** (RLS checked):

```ts
const { error } = await supabase.from('messages').insert({
  room_id: roomId,
  sender_id: myId,      // must equal your Clerk id; there is no default
  kind: 'text',
  body: text.trim(),    // 1 to 2000 characters
});
```

Allowed only when you are a member, the room is not archived, `kind = 'text'`, and `expense_id` and `payment_id` are null. Errors: RLS failure (SQLSTATE `42501`, message starts "new row violates row-level security policy": not a member, or the room is archived), `too_many_messages` (more than 30 in a minute), check violation on body length.

**2. Profile.** The schema has no profile RPC; RLS limits you to your own row, and after 004 only these columns can be updated.

```ts
// Onboarding: id defaults to requesting_user_id()
await supabase.from('profiles').insert({ display_name: 'Asha', upi_id: 'asha@okaxis', upi_name: 'Asha Patel' });
// Settings
await supabase.from('profiles').update({ display_name, upi_id, upi_name, auto_remind, remind_every_days }).eq('id', myId);
```

Checks: display name 1 to 40, UPI name 1 to 60, UPI ID lower case and matching `^[a-z0-9._-]{2,}@[a-z]{2,64}$` with at most 256 characters before the `@` (send `normaliseUpiId()` output), `remind_every_days` 3 or 7.

**3. Push token removal** on sign-out: `supabase.from('push_tokens').delete().eq('token', token)` (own rows only).

### What the app reads

| Table or view | Rows you see | What the app selects |
| --- | --- | --- |
| `profiles` | your own row and people you share a room with | `id, display_name, upi_id, upi_name, auto_remind, remind_every_days, deleted_at` |
| `rooms` | rooms you are in | `id, name, emoji, invite_code, created_by, created_at, archived_at` (room header, invite sheet) |
| `room_members` | members of your rooms | `room_id, user_id, role, joined_at` |
| `messages` | messages of your rooms | `*` with `.eq('room_id', id).order('id', { ascending: false }).limit(50)`; older pages with `.lt('id', oldestId)` |
| `expenses` | bills of your rooms (filter `deleted_at is null`) | bill list and detail; detail with `expense_shares(*), expense_items(*, expense_item_people(user_id))` |
| `expense_shares`, `expense_items`, `expense_item_people` | same rooms | nested in the bill detail |
| `payments` | payments of your rooms | pending for me: `.eq('to_user', myId).eq('status', 'pending')`; history by room |
| `room_balances` (view, caller's RLS) | your rooms | `user_id, paid_paise, share_paise, sent_paise, received_paise, net_paise` with `.eq('room_id', id)`; feed `net_paise` to `settleUp()` |
| `push_tokens` | your own | rarely needed |
| `subscriptions` | your own | prefer `my_plan()` |
| `recurring_bills`, `recurring_bill_people` | your rooms | the `recurring/[roomId]` screen (`active`, `paused_reason`, `next_run_on`) |
| Storage bucket `receipts` | members of the room in the path | `createSignedUrl(path, 3600)` to show a receipt; upload only for Pro members |

Not readable by the app at all: `webhook_events`, `receipt_scans`, `reminder_log`, `join_attempts`.

### Realtime

`messages`, `expenses` and `payments` are in the `supabase_realtime` publication. Chat listens to inserts for one room:

```ts
const channel = supabase
  .channel(`room:${roomId}`)
  .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` },
      (payload) => addMessage(payload.new))
  .subscribe();
// cleanup: supabase.removeChannel(channel)
```

When a message of kind `expense`, `payment` or `system` arrives, invalidate the bills, payments and balances queries for that room.

### Fixes applied in 006 and 007

- `006_fixes.sql` and `007_phase1_fixes.sql` closed the auth gap in `set_recurring_bill_active` / `delete_recurring_bill`, added departed-member bill safety (`member_left_bill`), blocked leaving/removing/deleting with pending payments (`pending_payment`), allowed settling former members toward zero (`overpay_former_member`), and added `pg_advisory_xact_lock` in `assert_room_slot` and `claim_receipt_scan`.
- `join_room` in 001 raised `room_not_found`; the 004 version returns null instead. `room_not_found` is never raised after 004.
- The tested 005 file schedules `run_recurring_bills()` with `'0 1 * * *'` (06:30 IST). The plan says `'30 0 * * *'` (06:00 IST). Either works; change the `cron.schedule` line if you want 06:00.

## 4. Error code index

App wording for every code is in **Hisaab: database schema and security rules**.

### Raised by the database

| Code | SQLSTATE | Raised by |
| --- | --- | --- |
| `not_signed_in` | 28000 | almost every RPC (no or bad token) |
| `no_profile` | P0001 | `create_room`, `join_room` |
| `room_not_found` | P0002 | only the old 001 `join_room` (not after 004) |
| `too_many_join_attempts` | P0001 | `room_preview`, `join_room` (20 per hour) |
| `room_limit_reached` | P0001 | `create_room`, `join_room` (Free, 3 active rooms) |
| `too_many_messages` | P0001 | `messages` insert trigger (30 per minute) |
| `not_a_member` | 42501 | `create_expense`, `update_expense`, `record_payment`, `record_cash_received`, `create_recurring_bill`, `get_room_export` |
| `not_a_member` | P0001 | `remove_member`, `leave_room` |
| `room_archived` | P0001 | `create_expense`, `update_expense`, `delete_expense`, `record_payment`, `record_cash_received`, `update_room` |
| `payer_not_member` | P0001 | `create_expense`, `update_expense` |
| `pro_required` | P0001 (detail = feature) | `create_expense` (`item_split`, `receipt_scan`), `update_expense` (`item_split`), `create_recurring_bill` and `set_recurring_bill_active` (`recurring`), `get_spending_summary` (`charts`), `get_room_export` (`export`) |
| `bad_receipt_path` | P0001 | `create_expense` |
| `shares_required` | P0001 | bill RPCs, `create_recurring_bill` |
| `duplicate_share_user` | P0001 | bill RPCs |
| `share_user_not_member` | P0001 | bill RPCs, `create_recurring_bill` |
| `bad_share` | P0001 | bill RPCs |
| `percent_required` | P0001 | bill RPCs (percent) |
| `shares_do_not_add_up` | P0001 | bill RPCs, `create_recurring_bill` (exact) |
| `all_shares_zero` | P0001 | bill RPCs |
| `percent_not_100` | P0001 | bill RPCs (percent) |
| `items_required` | P0001 | bill RPCs (items) |
| `item_needs_people` | P0001 | bill RPCs (items) |
| `items_do_not_add_up` | P0001 | bill RPCs (items) |
| `expense_not_found` | P0002 | `update_expense`, `delete_expense` |
| `not_creator` | 42501 | `update_expense`, `delete_expense`, `set_recurring_bill_active`, `delete_recurring_bill` |
| `payment_not_found` | P0002 | `confirm_payment`, `cancel_payment` |
| `not_receiver` | 42501 | `confirm_payment` |
| `not_payer` | 42501 | `cancel_payment` |
| `payment_already_decided` | P0001 | `confirm_payment`, `cancel_payment` |
| `bad_push_token` | P0001 | `save_push_token` |
| `not_owner` | 42501 | `update_room`, `rotate_invite_code`, `remove_member`, `archive_room` |
| `use_leave_room` | P0001 | `remove_member` |
| `member_not_settled` | P0001 | `remove_member` |
| `not_settled` | P0001 | `leave_room`, `delete_my_account` (and so `/api/account/delete`) |
| `room_not_settled` | P0001 | `archive_room` |
| `not_found` | P0002 | `set_recurring_bill_active` |
| `bad_date_range` | P0001 | `get_spending_summary` |
| check violation | 23514 | any insert or update with a value outside the table limits (title, amount, category, note, platform, day) |
| RLS violation | 42501 | direct `messages` or `profiles` writes that RLS refuses |
| `PGRST202` | PostgREST | RPC name or parameter names are wrong |

### Raised by /api

| Code | HTTP | Raised by |
| --- | --- | --- |
| `unauthorized` | 401 | every endpoint (bad Clerk token, cron secret or hook secret) |
| `bad_json` | 400 | any endpoint with a body |
| `body_too_large` | 413 | any endpoint with a body |
| `invalid_input` | 400 | `receipt/scan` |
| `server_misconfigured` | 500 | any (missing env var) |
| `server_error` | 500 | any (unexpected) |
| `db_error` | 500 | `pro/subscribe`, `pro/cancel`, `razorpay/webhook`, `account/delete`, `cron/reminders` |
| `no_profile` | 409 | `pro/subscribe` |
| `already_pro` | 409 | `pro/subscribe` |
| `no_subscription` | 409 | `pro/cancel` |
| `razorpay_error` | 502 | `pro/subscribe`, `pro/cancel`, `account/delete` |
| `bad_signature` | 400 | `razorpay/webhook` |
| `missing_event_id` | 400 | `razorpay/webhook` |
| `bad_receipt_path` | 400 | `receipt/scan` |
| `not_a_member` | 403 | `receipt/scan` |
| `pro_required` | 403 | `receipt/scan` |
| `room_archived` | 409 | `receipt/scan` |
| `scan_limit_reached` | 429 | `receipt/scan` |
| `receipt_not_found` | 404 | `receipt/scan` |
| `receipt_too_large` | 413 | `receipt/scan` |
| `scan_timeout` | 504 | `receipt/scan` |
| `scan_failed` | 502 | `receipt/scan` |
| `receipt_unreadable` | 422 | `receipt/scan` |
| `not_settled` | 409 | `account/delete` |
| `delete_not_confirmed` | 500 | `account/delete` |
| `clerk_delete_failed` | 502 | `account/delete` |
| `timeout`, `network_error` | 0 (app only) | `apiFetch()` when no response arrives |

## 5. Setup steps

### Supabase database webhook (push on new message)

1. Deploy `/api/hooks/message` first and add `HOOK_SECRET` in Vercel (Production). Make one with `openssl rand -hex 32`.
2. Supabase Dashboard, your project, Database (or Integrations), **Database Webhooks**. Enable it if asked (it uses the `pg_net` extension).
3. **Create a new hook:** Name `hisaab_message_push`; Table `public.messages`; Events: **Insert** only; Type: **HTTP Request**; Method `POST`; URL `https://<your hisaab-app domain>/api/hooks/message`; Timeout `5000` ms.
4. HTTP headers: `Content-Type: application/json` and `x-hisaab-hook-secret: <the HOOK_SECRET value>`. No query parameters.
5. Save. Send a chat message from one phone; another member's APK should get a push. Check Vercel logs for `/api/hooks/message`, and in Supabase run `select * from net._http_response order by created desc limit 5;` to see delivery status codes.

The dashboard creates a trigger like this. Do not put it in a migration file, because the real secret would end up in git:

```sql
create trigger hisaab_message_push after insert on public.messages
for each row execute function supabase_functions.http_request(
  'https://YOUR-DOMAIN/api/hooks/message', 'POST',
  '{"Content-Type":"application/json","x-hisaab-hook-secret":"HOOK_SECRET_VALUE"}',
  '{}', '5000');
```

### Vercel Cron (auto reminders)

1. Keep the `crons` entry in `vercel.json`: path `/api/cron/reminders`, schedule `30 3 * * *` (03:30 UTC = 09:00 IST).
2. Add `CRON_SECRET` in Vercel, project "hisaab-app", Settings, Environment Variables, Production (`openssl rand -hex 32`). Vercel then sends `Authorization: Bearer <CRON_SECRET>` on each cron call.
3. Redeploy to production. Crons run only on the production deployment. Check Settings, **Cron Jobs**: the job is listed and can be run once by hand.
4. On the Hobby plan, a daily cron can fire any time within its hour (09:00 to 09:59 IST). That is fine for reminders.
5. Manual test: `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/reminders` and read the JSON counts. Running it twice sends nothing new the second time.

### Razorpay webhook

1. Razorpay Dashboard (test mode first), Accounts and Settings, **Webhooks**, Add New Webhook.
2. URL `https://<your hisaab-app domain>/api/razorpay/webhook`. Secret: a long random string, saved in Vercel as `RAZORPAY_WEBHOOK_SECRET`.
3. Events: `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed` (optionally `subscription.authenticated`).
4. Make the ₹10 monthly plan under Subscriptions, Plans, and save its id as `RAZORPAY_PLAN_ID`. Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Repeat with live keys when going live.
5. Test: subscribe in the app with a test card or UPI, then check `webhook_events` and `subscriptions` in Supabase, and that `my_plan()` shows `is_pro = true`.

### pg\_cron (monthly bills)

Enable the `pg_cron` extension in Supabase (Database, Extensions) before running `005_pro.sql`; the migration schedules `hisaab-recurring-bills` itself. Check it with `select * from cron.job;` and see runs with `select * from cron.job_run_details order by start_time desc limit 5;`.
