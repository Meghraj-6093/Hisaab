# Hisaab: system architecture

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

This doc explains how the parts of Hisaab fit together: which code runs where, how a sign-in reaches the database, how a chat message, a bill, a payment and a Pro subscription travel through the system, and how the repository is laid out. Read it after the PRD and before you write code. The exact tables live in "Hisaab: database schema and security rules", the server endpoints in "Hisaab: API and server functions", the screens in "Hisaab: design and UX spec" and the maths in "Hisaab: money rules and settle-up algorithm". Where this doc and one of those disagree, those win.

## How to use this doc with an AI coding assistant

- Paste the section that matches the step you are building, plus the "Rules that never change" list below, into your prompt.
- Ask the assistant to follow the repository layout in this doc exactly, so files land where later steps expect them.
- Never paste real keys. Every key in these docs is a placeholder such as `CLERK_SECRET_KEY`.

## At a glance

Hisaab is one Expo (React Native, TypeScript) codebase that produces two apps and one set of server functions, backed by Supabase and Clerk.

- **Android app:** an APK built with EAS (preview profile), uploaded to a GitHub release and linked from the download website. Friends install it directly; there is no Play Store listing.
- **iPhone web app:** the same code exported for the web with `npx expo export --platform web`, hosted on Vercel. iPhone friends open it in Safari and use Add to Home Screen.
- **Expo Go:** used only while building, to test on Meghraj's iPhone.
- **Download website:** plain HTML, CSS and JavaScript in `/site`, a second Vercel project with no build step.
- **Login:** Clerk. The app never stores passwords. Supabase trusts Clerk's session token through Supabase's third-party auth.
- **Data:** Supabase Postgres with row-level security (RLS) on every table, Supabase Realtime for live chat, Supabase Storage for receipt photos, and pg\_cron for monthly bills.
- **Server code:** Vercel Functions (Node.js, TypeScript) in `/api` of the same repository, deployed with the web app. They hold every secret key.
- **Paying friends:** money never passes through Hisaab. The Pay button opens the payer's own UPI app with a `upi://pay` link. Hisaab only records that someone says they paid, and the receiver confirms it.
- **Pro plan:** ₹10 a month through Razorpay Subscriptions. Razorpay tells the server about payments through a signed webhook.
- **Push notifications:** Expo's push service, Android APK only. The iPhone web app and Expo Go get no push.

### Rules that never change

1. Money is always an integer number of paise. Never use floating point for money. `/lib/money.ts` is the only place that splits, adds or formats money, and the server functions import the same file.
2. The app writes to the database only through RPC functions (Postgres functions called with `supabase.rpc`). There are two exceptions, both checked by RLS: sending a plain text chat message (a direct insert into `messages`), and creating or editing your own `profiles` row in onboarding and settings. Direct inserts, updates and deletes on every other table are revoked.
3. Every row the app can read is guarded by RLS using `requesting_user_id()`, which returns Clerk's user id from the token (`auth.jwt()->>'sub'`). Never use `auth.uid()`.
4. Secret keys (Clerk secret, Supabase service role, Razorpay, Gemini, cron and hook secrets) live only in Vercel environment variables. The app bundle contains only values that start with `EXPO_PUBLIC_`, and those are safe to be public.
5. Every write that the app may retry carries a `client_request_id` (a UUID made on the phone), so a double tap or a retry after a dropped connection never creates two bills or two payments.
6. The database is the judge. The app checks input to give fast, friendly errors, but the RPC functions check everything again and raise short error codes, which `/lib/errors.ts` turns into words.

## The parts and what each one does

| Part | What it does | Runs on | Talks to |
| --- | --- | --- | --- |
| Android app (APK) | The full app, with push notifications and opening UPI apps by package name | Friends' Android phones | Clerk, Supabase, Vercel `/api`, UPI apps, Expo push |
| iPhone web app | The same app as a Home Screen web app | Safari on iPhone (and any browser) | Clerk, Supabase, Vercel `/api`, UPI apps through `upi://` links |
| Download website | Download page, join page for invite links, `latest.json` for update checks | Vercel (static) | Nothing at runtime; links to the GitHub release and the web app |
| Clerk | Sign-in with Google and email codes, sessions, user ids | Clerk's cloud | Issues tokens the app sends to Supabase and `/api` |
| Supabase Postgres | All data, RLS, RPC functions, balance view | Supabase | Reads Clerk tokens; calls `/api/hooks/message` through a database webhook |
| Supabase Realtime | Pushes new chat rows to open room screens | Supabase | The app, over a WebSocket |
| Supabase Storage | Receipt photos in the private `receipts` bucket | Supabase | The app (upload, signed view) and `/api/receipt/scan` |
| pg\_cron | Runs `run_recurring_bills()` once a day | Inside Supabase Postgres | The database itself |
| Vercel Functions | Pro subscribe and cancel, Razorpay webhook, receipt scan, account delete, reminders, push sender | Vercel | Clerk backend API, Supabase (service role), Razorpay, Gemini, Expo push |
| Vercel Cron | Calls `/api/cron/reminders` once a day | Vercel | `/api/cron/reminders` |
| Razorpay | Takes the ₹10 Pro payment each month | Razorpay | Sends webhooks to `/api/razorpay/webhook` |
| Gemini API | Reads a receipt photo and returns items and totals | Google | Called only by `/api/receipt/scan` |
| Expo push service | Delivers push notifications to Android phones | Expo | Called only by `/api` functions |
| UPI apps | GPay, PhonePe, Paytm, BHIM and others move the money | Each user's phone | Opened by the app; Hisaab never sees the bank result |

_(Diagram of the Hisaab parts: the app, Clerk, Supabase, Vercel /api and outside services. The picture is only in the online doc; the sections below describe the same parts in words.)_

The app reads and writes Supabase directly with the user's Clerk token, so RLS decides what each person sees. Anything that needs a secret key (Razorpay, Gemini, Expo push, deleting a Clerk user) goes through `/api`. Supabase and `/api` talk both ways: the functions use the service role key, and a database webhook calls `/api/hooks/message` on each new chat row.

## Repository layout

One Git repository holds the app, the server functions, the database migrations and the download website. Every screen is its own file in `/app` with its styles in a matching file in `/styles`.

```text
hisaab/
  app/                       Expo Router screens, one file per screen
    _layout.tsx              providers, route guard, update banner
    index.tsx                login
    onboarding.tsx           name and UPI ID
    rooms.tsx                room list
    join.tsx                 join by code (also opened by invite links)
    room/[id].tsx            room chat
    balances/[roomId].tsx    who owes whom, settle-up plan
    bill/new.tsx             add a bill
    bill/[id].tsx            bill details, edit, delete
    pay.tsx                  pay a friend (UPI link, QR, copy, cash)
    recurring/[roomId].tsx   monthly bills (Pro)
    spending.tsx             charts and export (Pro)
    pro.tsx                  plan page, subscribe, cancel
    +html.tsx                web only: head tags for the iPhone web app
  styles/                    one StyleSheet file per screen, plus theme.ts
  components/                shared UI: Button, MoneyField, ChatBubble, BillCard...
  lib/
    supabase.ts              useSupabase() hook (client with Clerk token)
    guard.ts                 route guard: login, onboarding, app
    money.ts                 money maths and UPI helpers (shared with /api)
    upi.ts                   re-exports UPI helpers, opens UPI apps
    errors.ts                dbErrorText(code) and apiErrorText(code)
    api.ts                   apiFetch(): calls /api with the Clerk token
    queries.ts               React Query hooks for every read
    mutations.ts             RPC calls with client_request_id
    realtime.ts              useRoomChannel(roomId)
    push.ts                  asks permission, saves the Expo push token
    update.ts                checks GitHub releases and fetches small updates
    ids.ts                   newRequestId() with expo-crypto
  types/
    db.ts                    row and RPC types (generated, then extended)
  api/                       Vercel Functions (server only, never imported by the app)
    _lib/auth.ts             requireUser(req): verifies the Clerk token
    _lib/admin.ts            Supabase client with the service role key
    _lib/http.ts             json(), sendError(), readRawBody()
    _lib/push.ts             sendExpoPush()
    pro/subscribe.ts
    pro/cancel.ts
    razorpay/webhook.ts
    receipt/scan.ts
    account/delete.ts
    cron/reminders.ts
    hooks/message.ts
  supabase/
    migrations/001_phase1.sql ... 005_pro.sql
    tests/test_rls.sql
  site/                      download website (second Vercel project)
    index.html  join.html  latest.json  css/site.css  js/site.js  js/join.js
  assets/                    icon, splash, adaptive icon
  app.json  eas.json  vercel.json  package.json  tsconfig.json
  .env.example  .gitignore  README.md
```

Notes on the layout:

- Files and folders in `/api` whose names start with `_` are helpers. Vercel does not turn them into endpoints.
- `/lib/money.ts` must import nothing from React Native or Expo, because the server functions import it too.
- `/api` code must never be imported from `/app`, `/components` or `/lib`, because it reads secret keys.
- `types/db.ts` starts from `npx supabase gen types typescript` and adds hand-written types for RPC inputs and results.

## Environments

| Environment | App | Database | Login | Payments | Server functions |
| --- | --- | --- | --- | --- | --- |
| Building | Expo Go on iPhone, web in a desktop browser | Supabase project `hisaab` | Clerk development instance | Razorpay test mode | `vercel dev` on the computer |
| Database tests | None | Throwaway project or branch `hisaab-test`, or local Postgres 16 with the stub | None | None | None |
| Real use | APK and iPhone web app | Supabase project `hisaab` | Clerk production instance | Razorpay live mode | Vercel production |

Because Hisaab is for Meghraj and his friends, one real Supabase project is enough. Run `test_rls.sql` only against the throwaway test database, never against the real one, because it creates and deletes test users and rooms.

Clerk's production instance needs a domain of Meghraj's own. Until he has one, the development instance works for a small group, with Clerk's development banner and limits.

## Configuration and environment variables

Every value below is a placeholder name. Real values go in `.env` on the computer (public ones only) and in the Vercel project settings (all of them). `.env` is in `.gitignore`; `.env.example` lists the names with empty values.

| Name | Public? | Set in | Used by |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | `.env`, Vercel, EAS | App: ClerkProvider |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes | `.env`, Vercel, EAS | App: Supabase client |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Yes | `.env`, Vercel, EAS | App: Supabase client (RLS still applies) |
| `EXPO_PUBLIC_WEBAPP_URL` | Yes | `.env`, Vercel, EAS | App: base URL for `/api` calls and the iPhone link |
| `EXPO_PUBLIC_SITE_URL` | Yes | `.env`, Vercel, EAS | App: invite links, `latest.json` |
| `EXPO_PUBLIC_APK_URL` | Yes | `.env`, Vercel, EAS | App: update banner download button |
| `CLERK_SECRET_KEY` | No | Vercel only | `/api/_lib/auth.ts`, `/api/account/delete` |
| `SUPABASE_URL` | No | Vercel only | `/api/_lib/admin.ts` |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Vercel only | `/api/_lib/admin.ts` (bypasses RLS, so use with care) |
| `RAZORPAY_KEY_ID` | No | Vercel only | `/api/pro/*` |
| `RAZORPAY_KEY_SECRET` | No | Vercel only | `/api/pro/*` |
| `RAZORPAY_PLAN_ID` | No | Vercel only | `/api/pro/subscribe` |
| `RAZORPAY_WEBHOOK_SECRET` | No | Vercel only | `/api/razorpay/webhook` |
| `GEMINI_API_KEY` | No | Vercel only | `/api/receipt/scan` |
| `GEMINI_MODEL` | No | Vercel only | `/api/receipt/scan` (model name, so it can change without code) |
| `CRON_SECRET` | No | Vercel only | `/api/cron/reminders` (Vercel Cron sends it as a Bearer token) |
| `HOOK_SECRET` | No | Vercel and the Supabase webhook header | `/api/hooks/message` |

EAS builds read the `EXPO_PUBLIC_` values from EAS environment variables (or `eas.json`), not from `.env` on the computer, so set them there before building the APK.

## Inside the app

### Providers and start-up

`app/_layout.tsx` wraps the screens in this order, outermost first:

1. `ClerkProvider` with the publishable key and, on phones, the secure-store token cache.
2. `ClerkLoaded`, which shows the splash screen until Clerk knows whether someone is signed in.
3. `QueryClientProvider` from `@tanstack/react-query`.
4. `SafeAreaProvider`, `GestureHandlerRootView` and `BottomSheetModalProvider`.
5. The Expo Router `Stack`, with the guard from `/lib/guard.ts`.

The guard decides where you land: signed out goes to `/` (login); signed in with no profile row goes to `/onboarding`; otherwise the app. A deep link such as `hisaab://join?code=AB12CD` is kept while you sign in and opened afterwards.

### Reading data

All reads go through React Query hooks in `/lib/queries.ts`, so every screen gets loading, error and cache handling the same way.

| Query key | Source | Used on |
| --- | --- | --- |
| `['me']` | `profiles` row for `requesting_user_id()` | Guard, Settings |
| `['plan']` | `my_plan()` | Rooms, Pro page, Pro gates |
| `['rooms']` | `my_rooms()` | Rooms list |
| `['room', id]` | `rooms` row | Room header, Room info |
| `['room', id, 'people']` | `room_people(id)` | Bill form, Balances, Pay |
| `['room', id, 'messages']` | `messages` rows, newest 50, then older pages | Room chat |
| `['room', id, 'balances']` | `room_balances` view rows for the room | Balances, Pay |
| `['bill', id]` | `expenses` with shares and items | Bill details, edit |
| `['room', id, 'recurring']` | `recurring_bills` with people | Monthly bills |
| `['spending', from, to, roomId]` | `get_spending_summary(...)` | Spending |

The balances screen reads each member's net amount from the `room_balances` view and runs `settleUp()` from `/lib/money.ts` on the phone to draw the "who pays whom" plan. The database stores no settle-up plan, because it changes with every bill.

### Writing data

Every write lives in `/lib/mutations.ts` as a function that calls one RPC. Functions that create something make a fresh `client_request_id` with `newRequestId()` when the form opens and reuse it on retries. After a write succeeds, the mutation invalidates the query keys it affects (for example, adding a bill invalidates the room's messages, balances and `['rooms']`). Errors come back as a Postgres error whose message is a short code such as `shares_do_not_add_up`; `dbErrorText(code)` turns it into the sentence the design doc lists.

### Live chat

`useRoomChannel(roomId)` in `/lib/realtime.ts` opens one Realtime channel per open room screen, listening for `INSERT` on `messages` with the filter `room_id=eq.<id>`. Realtime applies RLS with the same Clerk token, so you only receive rooms you are in. When a row arrives the hook adds it to the messages cache, and if its `kind` is `expense` or `payment` it also invalidates that room's balances and the `['rooms']` list. The channel closes when you leave the screen. When the app returns to the foreground or the connection comes back, the hook refetches the newest page to fill any gap.

### Offline and slow connections

- `@react-native-community/netinfo` drives the offline banner.
- Reads show the last cached data while offline.
- Writes are not queued while offline. Buttons that write are disabled with the reason shown, so nobody thinks a bill was saved when it was not.
- Because writes carry a `client_request_id`, retrying after a timeout is always safe.

## How the main flows travel through the system

### Sign-in and the token

1. The user signs in with Clerk (Google through `useSSO`, or an email code).
2. Clerk stores the session in secure storage on the phone, or in the browser on the web.
3. Every Supabase request calls the client's `accessToken` callback, which returns `session.getToken()`. Supabase checks the token against Clerk (set up in Supabase under third-party auth) and runs RLS with `auth.jwt()->>'sub'` as the user id.
4. Every `/api` call sends the same token as `Authorization: Bearer <token>`. `requireUser(req)` verifies it with `@clerk/backend` and returns the Clerk user id.
5. Tokens are short-lived; Clerk refreshes them, so the app never stores them itself.

### Creating and joining a room

1. Create: the app calls `create_room(name, emoji)`. The database checks the free-plan limit of 3 active rooms, makes a 6-character invite code, adds the caller as owner and posts a system message.
2. Invite: the app shares `https://SITE_URL/join.html?code=AB12CD` through the phone's share sheet (usually WhatsApp).
3. The join page on the download website tries to open the Android app with an intent link, and offers the iPhone web app and the APK download as fallbacks.
4. The app opens `/join?code=AB12CD`, calls `room_preview(code)` to show the room's name and size, and on Join calls `join_room(code)`. Wrong codes are counted in `join_attempts`, at most 20 tries an hour per person.

### Adding a bill

1. The bill form uses `/lib/money.ts` to turn the typed rupees into paise and to work out each share (equal, exact, percent, or items for Pro).
2. The app calls `create_expense(...)` with the shares and a `client_request_id`.
3. The database checks that the payer and every person are members, that shares add up exactly to the total, that the room is not archived, and that Pro-only options are used only by Pro users. It saves the bill, its shares and any items, and posts an `expense` message in the chat in the same transaction.
4. Realtime delivers the message to everyone with the room open; their balances refresh.
5. The database webhook on `messages` calls `/api/hooks/message`, which sends a push notification to the room's other members who have the Android app.

### Paying a friend

1. The Pay screen builds `upi://pay?pa=<upi id>&pn=<name>&am=<amount>&cu=INR&tn=<note>` with `buildUpiLink()`.
2. On Android the app can open a chosen UPI app by package name with `expo-intent-launcher`, or let the phone choose. On the iPhone web app the link opens whatever UPI app iOS offers. Copy UPI ID and a QR code are always shown, because some UPI apps refuse links that pay a person.
3. When the app comes back to the foreground it asks "Did your payment go through?". A yes calls `record_payment(...)`, which saves a `pending` payment and posts a `payment` message.
4. The receiver confirms or rejects it with `confirm_payment(id, accepted)`. Only confirmed payments count in balances. The payer can cancel a pending payment with `cancel_payment(id)`.
5. Cash works the other way round: the receiver records it with `record_cash_received(...)`, and it counts at once.

Hisaab never learns whether the bank transfer worked. The receiver's confirmation is the only proof, which is why it exists.

### Push notifications

1. On the Android app, after sign-in, `/lib/push.ts` asks for permission, gets an Expo push token and saves it with `save_push_token(token, 'android')`.
2. A Supabase database webhook fires on every insert into `messages` and sends the row to `https://WEBAPP_URL/api/hooks/message` with the header `x-hisaab-hook-secret: HOOK_SECRET`.
3. `/api/hooks/message` checks the secret, looks up the room's other members and their tokens with the service role, builds the text from the design doc's push table, and sends it through Expo's push service.
4. Tokens Expo reports as no longer valid are deleted.

### Monthly bills (Pro)

1. A Pro user sets up a monthly bill with `create_recurring_bill(...)`.
2. pg\_cron runs `run_recurring_bills()` once a day. For each active bill whose `next_run_on` is today or earlier, it creates the bill through the same checks as `create_expense`, posts it in the chat and moves `next_run_on` to the next month.
3. If the creator is no longer Pro, or someone in the bill has left the room, the bill pauses and a system message says why.

### Auto reminders (Pro)

1. Vercel Cron calls `GET /api/cron/reminders` once a day with `Authorization: Bearer CRON_SECRET`.
2. The function loads every Pro user with reminders on, works out each of their rooms' settle-up plans with `settleUp()`, and for each person who owes them at least ₹1 sends one push, at most once per room every `remind_every_days` days, recorded in `reminder_log`.

### Pro subscription

1. On the Pro page the app calls `POST /api/pro/subscribe`. The function creates a Razorpay subscription for `RAZORPAY_PLAN_ID` with the Clerk user id in its notes, saves it in `subscriptions`, and returns Razorpay's `short_url`.
2. The app opens that page with `expo-web-browser`. The user pays in Razorpay's own page; Hisaab never sees card or UPI details.
3. Razorpay sends webhooks to `/api/razorpay/webhook`. The function checks the HMAC-SHA256 signature over the raw body with `RAZORPAY_WEBHOOK_SECRET`, ignores event ids it has already seen (`webhook_events`), and updates the subscription's status and `pro_until` from the subscription's `current_end`.
4. Meanwhile the app polls `my_plan()` every 3 seconds for up to 60 seconds after the browser closes, then shows the result.
5. Cancel calls `POST /api/pro/cancel`, which cancels at the end of the paid month. Pro stays on until `pro_until`.

### Receipt scan (Pro)

1. The app picks or takes a photo, shrinks it to at most 1600 pixels on the long side with `expo-image-manipulator`, and uploads it to `receipts/{room_id}/{uuid}.jpg`. Storage RLS allows uploads only for Pro members of that room.
2. The app calls `POST /api/receipt/scan` with the room id and path.
3. The function checks the user is Pro and a member, checks the daily limit of 30 scans, downloads the photo with the service role, sends it to Gemini with a fixed prompt asking for JSON, validates the answer, converts amounts to paise and returns items, tax and total.
4. The app fills the item-split form with the result. The user checks and edits it before saving; nothing is saved by the scan itself.

### Deleting an account

1. Settings calls `POST /api/account/delete`.
2. The function calls `delete_my_account()` with the user's own token. The database refuses if the user still owes or is owed money in any room, removes them from rooms, hands owner roles on, and replaces their name with "Deleted user" on old bills so other people's history stays correct.
3. Only after the database confirms, the function deletes the Clerk user with the Clerk backend API.

### App updates

1. **Small changes** (screens, text, fixes in JavaScript) are sent with `eas update`. The Android app downloads them in the background and uses them the next time it starts.
2. **New releases** (anything that needs a new APK) are GitHub releases. On start, and when the app comes back to the front, the Android app compares the newest release tag with its own version. If the release is newer and has an APK, Home shows a banner that opens the download. Android asks the user to tap Install; no app outside the Play Store can skip that.
3. The iPhone web app updates itself, because each visit loads the newest web build.

See `11-releasing.md` for the steps.

## Deployment

| What | How | Where |
| --- | --- | --- |
| Web app and `/api` | Vercel project `hisaab-app`, framework preset Other, build command `npx expo export --platform web`, output directory `dist` | Vercel |
| Download website | Vercel project `hisaab-site`, root directory `site`, no build command | Vercel |
| Android APK | `eas build --platform android --profile preview` (APK, not AAB), then attach the file to a GitHub release as `hisaab.apk` (see `11-releasing.md`) | EAS, GitHub |
| Database | Run the migration files in order in the Supabase SQL editor (or `supabase db push`) | Supabase |
| Push webhook | Supabase Dashboard, Database webhooks, on `messages` insert, POST to `/api/hooks/message` with the secret header | Supabase |
| Monthly bills job | Already in migration 005: `cron.schedule(..., '0 1 * * *', 'select public.run_recurring_bills()')` (06:30 India time). Check it with `select * from cron.job;` | Supabase |
| Reminders job | `crons` entry in `vercel.json` with schedule `30 3 * * *` (09:00 India time) | Vercel |

The web app uses `"web": { "output": "single" }` in `app.json`, so `vercel.json` must send every path that is not `/api/...` or a real file to `/index.html`:

```json
{
  "rewrites": [
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ],
  "crons": [
    { "path": "/api/cron/reminders", "schedule": "30 3 * * *" }
  ]
}
```

Vercel serves real files from `dist` before applying rewrites, so the app's JavaScript, fonts and icons still load.

## Limits and performance

| Thing | Limit | Enforced by |
| --- | --- | --- |
| Active rooms, free plan | 3 | `create_room`, `join_room` |
| Chat message length | 2000 characters | Table check |
| Chat sending rate | Database trigger `limit_message_rate()` | Database |
| Wrong join codes | 20 an hour per person | `join_room` with `join_attempts` |
| Bill amount | ₹0.01 to ₹10,00,000 | `create_expense`, `/lib/money.ts` |
| Receipt photo | 5 MB, JPEG, PNG or WebP | Storage bucket settings |
| Receipt scans | 30 a day per person | `/api/receipt/scan` with `receipt_scans` |
| Reminders | One per room every 3 or 7 days | `/api/cron/reminders` with `reminder_log` |
| Chat page size | 50 messages | `/lib/queries.ts` |

The app keeps screens fast by loading only the newest 50 messages, drawing chat with a `FlatList` (inverted, with fixed item keys), and keeping balances to one view query per room.

## Decisions and why

| Decision | Why | What it rules out |
| --- | --- | --- |
| One Expo codebase for Android and iPhone web | One set of code to build and fix; iPhone apps can't be installed from a website | Native iPhone features such as push on iPhone |
| Clerk for login | Ready-made Google and email sign-in for Expo, works with Supabase third-party auth | Supabase Auth; `auth.uid()` |
| Writes through RPC functions | Money rules and membership checks run in one place the app can't skip | Direct table writes from the app |
| Money as integer paise | No rounding drift; totals always add up exactly | Decimal or float money columns |
| Settle-up computed on the phone | The plan changes with every bill and needs no storage | A stored "who pays whom" table |
| UPI link, QR and copy | Some UPI apps refuse links that pay a person; the fallbacks always work | Collecting money through Hisaab |
| Receiver confirms payments | Hisaab can't see bank results | Auto-marking payments as done |
| Server functions in the same repo | One deploy, shared `/lib/money.ts` | A separate backend service |
| Pro built last | The free app is useful on its own; payments add the most risk | Pro checks in phase 1 to 4 code paths beyond the room limit |

## Open questions

- Clerk production needs a domain. Until Meghraj buys one, the Clerk development instance is used for real use too.
- Push on the iPhone web app is possible with web push but is not planned; iPhone friends see new activity when they open the app.
- If GitHub release download links ever stop working for friends, the APK can move to Vercel Blob or Supabase Storage with only `latest.json` changing.
