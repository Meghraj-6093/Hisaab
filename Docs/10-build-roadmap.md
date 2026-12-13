# Hisaab: build roadmap

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

This is the step-by-step build plan for Hisaab. It splits the app into 5 phases and 24 steps. Every step has a ready-to-paste prompt for your AI coding assistant and a list of checks you tick on your phone before moving on. This doc decides the order of work only. When it disagrees with another Doc, the other Doc wins: **Hisaab: database schema and security rules** wins on tables, functions and error codes, **Hisaab: money rules and settle-up algorithm** wins on maths, **Hisaab: product requirements (PRD)** wins on behaviour, **Hisaab: design and UX spec** wins on screens and wording, and **Hisaab: system architecture** wins on folders, env vars and endpoints.

## How to use this doc with an AI coding assistant

You build one step at a time. Never paste two steps together.

1. Open a fresh chat with Gemini for each phase (a long chat starts forgetting early decisions).
2. At the start of that chat, paste the **Project rules block** (below) once, then the Docs listed under "Paste with this step".
3. Paste the step's build prompt. Let the assistant write the code. Ask it for whole files, not fragments.
4. Run it: `npx expo start`, scan the QR with Expo Go on your iPhone (or open the Android APK once you have one).
5. Tick every acceptance check. If one fails, use the section **When a step breaks** at the end.
6. Commit to Git (`git add -A && git commit -m "step N: ..."`) and push. Then start the next step.

Which Docs to paste is listed in each step. As a rule: the schema doc for anything touching the database, the money doc for anything with amounts, the design doc for every screen, the architecture doc for anything in `/api` or deployment, and the PRD when behaviour is unclear. If Gemini's context is tight, paste only the named sections.

### Project rules block (paste once at the top of every new chat)

```text
You are helping me build "Hisaab", a personal bill-splitting app for me and my friends (no app stores).
Follow these rules in every answer:

STACK
- One Expo codebase: React Native, TypeScript strict, Expo Router with flat routes in app/.
- Outputs: Android APK (EAS "preview" profile) and an Expo web export used as an iPhone Home Screen web app.
- I test with Expo Go on my iPhone. Use only packages that work in Expo Go unless I say otherwise.
- Install Expo packages with `npx expo install <pkg>` (never plain npm install for Expo/React Native packages).
- Login: Clerk (@clerk/clerk-expo). Supabase trusts Clerk tokens (third-party auth).
- Data: Supabase Postgres with RLS on every table. The app writes ONLY through RPC functions, except: plain
  text chat messages (insert into messages) and the user's own profiles row, both allowed by RLS.
- Never use auth.uid(). User ids are Clerk ids (text). SQL uses public.requesting_user_id().
- Server code: Vercel Functions (Node, TypeScript) in /api of the same repo. Helpers in /api/_lib/.
- Money is integer paise everywhere. All money maths comes from /lib/money.ts. Never use floats for money.

REPO LAYOUT (create files only in these places)
app/            screens: _layout, index (login), onboarding, rooms, join, room/[id], balances/[roomId],
                bill/new, bill/[id], pay, recurring/[roomId], spending, pro, settings, +html.tsx
styles/         one style file per screen (e.g. styles/rooms.ts) + styles/theme.ts
components/     shared UI pieces
lib/            supabase.ts (useSupabase), guard.ts, money.ts, upi.ts, errors.ts (dbErrorText), api.ts (apiFetch),
                queries.ts (React Query hooks), mutations.ts, realtime.ts, push.ts, update.ts, ids.ts
types/db.ts     TypeScript types for tables and RPC results
api/            Vercel Functions; api/_lib/auth.ts, admin.ts, http.ts, push.ts
supabase/migrations/001..005, supabase/tests/test_rls.sql, site/ (download website), app.json, eas.json,
vercel.json, .env.example

CODE STYLE
- Keep styles out of screen files: StyleSheet objects live in styles/<screen>.ts and use styles/theme.ts.
- Every database error goes through lib/errors.ts dbErrorText(error) to get the friendly wording.
- Every write that can be retried sends a client_request_id made by lib/ids.ts newRequestId().
- Give me complete files with their paths. Tell me every command to run and every dashboard setting to change.
- Do not build anything from a later step. If something is needed later, leave a short TODO comment.
- Never put real keys in code. Use the env var names I give you; I fill .env myself.
```

## Before you start

### Accounts to create

| Account | When you need it | What to set up now |
| --- | --- | --- |
| GitHub | Phase 1 step 1 | New private repo `hisaab`. Releases hold the APK files later. |
| Clerk | Phase 1 step 1 | New application "Hisaab". Sign-in options: Email (verification code) and Google. Keep the Development instance for now. |
| Supabase | Phase 1 step 1 | New project in the Mumbai region. Note the Project URL and anon key. |
| Vercel | Phase 1 step 5 | Sign in with GitHub. Two projects later: `hisaab-app` (web app + /api) and `hisaab-site` (download site). |
| Expo (EAS) | Phase 1 step 5 | Free account at expo.dev. Builds the Android APK in the cloud. |
| Firebase | Phase 4 step 15 | Free project, only to give Expo push its Android FCM key. |
| Razorpay | Phase 5 step 18 only | Test mode only. Do not switch to live mode until everything in phase 5 passes. |
| Google AI Studio | Phase 5 step 20 only | Create a Gemini API key for receipt scanning. |

### Tools to install on your computer

| Tool | Why | Check it works |
| --- | --- | --- |
| Node.js LTS | Runs Expo, EAS and Vercel CLIs | `node -v` |
| Git | Version control, push to GitHub | `git --version` |
| Expo Go (iPhone, App Store) | Runs your dev build on the phone | Open it and sign in with your Expo account |
| EAS CLI | Cloud Android builds | `npm i -g eas-cli` then `eas --version` |
| Vercel CLI | Deploy and pull env vars | `npm i -g vercel` then `vercel --version` |
| Supabase CLI (optional) | Run migrations and the RLS test locally | `npx supabase --version` |
| VS Code | Editor |  |

### Questions the assistant must ask you first

Paste this right after the Project rules block in the phase 1 chat:

```text
Before you write any code, ask me these and wait for my answers:
1. Which Expo SDK version does my Expo Go app support? (I will check the SDK version shown in Expo Go.)
   Create the project on exactly that SDK.
2. What Android package id should I use? (Format com.<myname>.hisaab, lowercase, no spaces. It can never
   change after the first APK, because Android treats a new id as a different app.)
3. Is my Supabase project created, and do I have its Project URL and anon key ready?
4. Is my Clerk application created with Email code and Google turned on?
Then confirm the plan for step 1 in 5 lines before coding.
```

## Phase 1: setup, login, rooms, chat, first release

**Goal:** you and a friend can sign in, set a UPI ID, create a room, invite by code or link, and chat live. The Android APK, the iPhone web app and the download site all exist.

**In:** Clerk login (Google and email code), profiles with UPI ID, rooms, invite codes and links, join page, live chat, first APK, web app on Vercel, download site.

**Out (later phases):** bills, balances, payments, push, room settings, room limits, anything Pro.

**Migration:** run `supabase/migrations/001_phase1.sql` in step 1 (Supabase dashboard > SQL Editor > paste the file from the schema doc > Run).

### Step 1: project setup, Clerk + Supabase wiring, migration 001

Paste with this step: **Hisaab: system architecture** (repo layout, env vars, auth flow), **Hisaab: database schema and security rules** (migration 001 and the error codes table), **Hisaab: money rules and settle-up algorithm** (only to copy lib/money.ts).

```text
STEP 1 of the Hisaab build: project setup, Clerk + Supabase wiring, migration 001.
Follow the Project rules block. Use the Expo SDK version and Android package id I gave you.

1. Create the project
   - npx create-expo-app@latest hisaab --template default@sdk-<MY_SDK>  then  npm run reset-project
     (removes the example screens; keeps Expo Router).
   - git init; .gitignore must include .env, node_modules, dist, .expo, *.apk.

2. Install packages (all with npx expo install):
   @clerk/clerk-expo expo-secure-store expo-web-browser expo-auth-session expo-linking expo-crypto
   @supabase/supabase-js react-native-url-polyfill @tanstack/react-query
   react-native-safe-area-context react-native-screens expo-clipboard

3. app.json
   - name "Hisaab", slug "hisaab", scheme "hisaab" (deep links hisaab://join?code=AB12CD).
   - android.package = <MY_PACKAGE_ID>, android.versionCode = 1.
   - web: { "output": "single", "bundler": "metro" }.
   - ios.bundleIdentifier same as the package id (only for Expo Go, no iOS build).

4. .env.example (and a real .env I fill myself, never committed):
   EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=
   EXPO_PUBLIC_SUPABASE_URL=
   EXPO_PUBLIC_SUPABASE_ANON_KEY=
   EXPO_PUBLIC_WEBAPP_URL=      (Vercel URL of hisaab-app, filled in step 5; also the /api base URL)
   EXPO_PUBLIC_SITE_URL=        (Vercel URL of the download site, filled in step 5)
   EXPO_PUBLIC_APK_URL=         (GitHub release APK link, filled in step 5)
   # server only, from phase 4: CLERK_SECRET_KEY SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY HOOK_SECRET
   # server only, phase 5: RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_PLAN_ID RAZORPAY_WEBHOOK_SECRET
   #                       GEMINI_API_KEY GEMINI_MODEL CRON_SECRET

5. app/_layout.tsx
   - import 'react-native-url-polyfill/auto' at the very top.
   - <ClerkProvider publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
     using the secure-store token cache from '@clerk/clerk-expo/token-cache' on iOS/Android, and no token
     cache on web (Clerk uses its own browser storage there).
   - Inside it: <QueryClientProvider> (one QueryClient, staleTime 30 s, retry 1), SafeAreaProvider, and a
     <Stack> with headerShown false. Use a <ClerkLoaded> gate so screens never render before Clerk is ready.

6. lib/supabase.ts
   - export function useSupabase(): returns ONE memoised SupabaseClient per signed-in session, created with
     createClient(URL, ANON_KEY, { accessToken: async () => (await getToken()) ?? null })
     where getToken comes from Clerk's useAuth(). This is Supabase third-party auth: do NOT use
     supabase.auth.signIn*, do NOT use a Clerk JWT template, do NOT use auth.uid() anywhere.
   - Realtime must also get the Clerk token (the accessToken option covers it; if not, call
     supabase.realtime.setAuth(token) before subscribing).

7. lib/money.ts: copy the file from the money rules Doc exactly. Do not change it. It is shared by the app
   and /api later. Its JavaScript UPI regex is fine in JavaScript.

8. lib/ids.ts: export function newRequestId(): string using expo-crypto randomUUID().

9. lib/errors.ts
   - export function errorCode(err: unknown): string | null. Supabase RPC errors carry the code in
     error.message (e.g. 'room_not_found', 'no_profile').
   - export function dbErrorText(err: unknown): string. Map every code in the schema Doc's error codes
     table to its app wording. Unknown codes -> "Something went wrong. Try again." Network failures ->
     "You're offline. Check your internet."

10. types/db.ts: types for Profile, Room, RoomMember, Message (id number, room_id, sender_id string | null,
    kind 'text'|'expense'|'payment'|'system', body, expense_id, payment_id, created_at) matching migration 001.

11. styles/theme.ts: colours, spacing (4/8 scale), font sizes and radius from the design Doc. Nothing else yet.

12. app/index.tsx: a temporary screen that shows "Signed out" or the Clerk user id, and a button
    "Test Supabase" that runs supabase.from('profiles').select('id').limit(1) and shows the result or
    dbErrorText. (The real login screen comes in step 2.)

13. supabase/migrations/001_phase1.sql: put migration 001 from the schema Doc here EXACTLY as written.
    Do not write your own SQL and do not "improve" it. Its profiles check uses
      upi_id ~ '^[a-z0-9._-]{2,}@[a-z]{2,64}$' and char_length(split_part(upi_id,'@',1)) <= 256
    Never replace that with {2,256}: Postgres caps regex repeat counts at 255 and fails with
    "invalid repetition count".

14. Tell me the dashboard steps, in order:
    a. Clerk dashboard: open the Supabase integration setup and activate it, so session tokens carry
       role = authenticated. Copy the Clerk domain it shows.
    b. Supabase dashboard: Authentication > Sign In / Providers > Third-party auth > Add provider > Clerk,
       paste the Clerk domain.
    c. Supabase SQL Editor: paste and run 001_phase1.sql. Then Table Editor: profiles, rooms, room_members,
       messages exist with RLS enabled.
    d. Fill .env, run npx expo start, open in Expo Go on iPhone.

Do NOT build yet: login UI, onboarding, rooms, chat, /api, EAS, Vercel.
```

**Acceptance checks**

- [ ] `npx expo start` runs with no red errors and the app opens in Expo Go on your iPhone.
- [ ] Supabase Table Editor shows `profiles`, `rooms`, `room_members`, `messages`, each marked RLS enabled.
- [ ] SQL Editor: `select public.requesting_user_id();` returns null and no error.
- [ ] The "Test Supabase" button (signed out) returns an empty list, not a crash.
- [ ] `.env` is not in `git status`. `.env.example` is committed.
- [ ] `lib/money.ts` is exactly the Doc's version.

### Step 2: login and onboarding with UPI ID

Paste with this step: **Hisaab: design and UX spec** (login and onboarding screens), **Hisaab: database schema and security rules** (profiles table and policies), **Hisaab: product requirements (PRD)** (sign-in and onboarding).

```text
STEP 2: login and onboarding with UPI ID. Follow the Project rules block.

1. app/index.tsx (login), styles/index.ts
   - "Continue with Google": Clerk useSSO() with strategy 'oauth_google' and
     redirectUrl Linking.createURL('/'), then setActive({ session }). Call WebBrowser.maybeCompleteSession()
     at module level and warm up the browser on Android (WebBrowser.warmUpAsync / coolDownAsync in an effect).
   - "Continue with email": email field -> send a code (useSignIn with strategy 'email_code'; if the email has
     no account, useSignUp with emailAddress and prepareEmailAddressVerification({ strategy: 'email_code' }))
     -> 6-digit code field -> verify -> setActive. One screen with two states, a Resend code link
     (30 s cooldown) and a Change email link.
   - Show Clerk errors in plain words under the field. Disable buttons while loading.
   - Wording and layout from the design Doc.

2. lib/guard.ts: export function useGuard(), used by every screen except index.
   - Signed out -> router.replace('/').
   - Signed in but no profiles row for this user -> router.replace('/onboarding').
   - Signed in with a profile -> allowed. On index and onboarding, a signed-in user with a profile goes to
     '/rooms' (for now '/rooms' can be a placeholder saying "Rooms coming in step 3").
   - Profile check uses useMyProfile() in lib/queries.ts:
     supabase.from('profiles').select('*').eq('id', userId).maybeSingle(), queryKey ['profile', userId].
   - Keep a pending deep link: if the user opened hisaab://join?code=XXXXXX while signed out, remember the
     code in memory and send them to /join?code=XXXXXX after onboarding. (/join itself is step 3.)

3. app/onboarding.tsx, styles/onboarding.ts
   - Fields: Your name (display_name, 1-40 chars, prefilled from the Clerk first name), UPI ID (upi_id),
     Name on your bank account (upi_name, 1-60 chars, helper: "Shown to friends when they pay you").
   - UPI ID: normalise with normaliseUpiId() and validate with isValidUpiId() from lib/money.ts on blur;
     error text from the design Doc. Keyboard email-address, autoCapitalize none, autoCorrect off.
   - Save: supabase.from('profiles').insert({ display_name, upi_id, upi_name }). Do not send id: it
     defaults to requesting_user_id() in SQL. On success invalidate ['profile', userId] and go to /rooms.
     On error show dbErrorText (a check constraint failure means a bad UPI ID or name).

4. A temporary "Sign out" button on the /rooms placeholder (useClerk().signOut()) so I can test.

5. Dashboard steps to tell me:
   - Clerk: Social connections > Google on (development keys are fine for now).
   - Clerk: allowlist for mobile SSO redirect URLs: add hisaab:// and the exp://... URL printed by
     Linking.createURL('/') in Expo Go.

Do NOT build yet: rooms, join, chat, the settings screen (editing the profile is phase 4).
```

**Acceptance checks**

- [ ] Google sign-in works in Expo Go on iPhone and comes back into the app.
- [ ] Email code sign-in works for a new email (sign-up) and an existing one (sign-in).
- [ ] A wrong code shows a clear message, not a crash.
- [ ] First sign-in lands on onboarding. `Asha@OkSBI` is saved as `asha@oksbi`.
- [ ] `asha@` and `asha` are rejected before saving.
- [ ] After saving, Supabase `profiles` has one row whose `id` is your Clerk user id (starts with `user_`).
- [ ] Close and reopen Expo Go: you stay signed in and land on /rooms, not onboarding.
- [ ] Sign out returns to the login screen.

### Step 3: rooms list, create room, invite link and join by code

Paste with this step: **Hisaab: design and UX spec** (rooms list, create room, invite sheet, join screen), **Hisaab: database schema and security rules** (create\_room, join\_room, room\_preview, error codes), **Hisaab: product requirements (PRD)** (rooms and invites).

```text
STEP 3: rooms list, create room, invite link and join by code. Follow the Project rules block.

1. lib/queries.ts
   - useMyRooms(): for now (phase 1) query
     supabase.from('room_members').select('role, joined_at, rooms(id, name, emoji, invite_code, created_at)')
       .eq('user_id', userId)
     newest first. queryKey ['rooms']. (Phase 2 switches this to the my_rooms() RPC.)
   - useRoomPreview(code): supabase.rpc('room_preview', { p_code: code }), enabled only for a valid code.

2. lib/mutations.ts
   - useCreateRoom(): supabase.rpc('create_room', { p_name, p_emoji }) returns the new room row.
     On success invalidate ['rooms'] and open the invite sheet for the new room.
   - useJoinRoom(): supabase.rpc('join_room', { p_code }) returns the room uuid. On success invalidate
     ['rooms'] and router.replace(`/room/${id}`). Joining a room you are already in just opens it.

3. app/rooms.tsx, styles/rooms.ts
   - useGuard(). Header "Rooms" with a profile icon (sign-out only for now).
   - List: emoji, name, role. Tap -> /room/[id] (placeholder screen until step 4).
   - Empty state from the design Doc with two buttons: Create a room, Join with a code.
   - Primary buttons: Create room, Join.

4. components/CreateRoomSheet.tsx: name (1-40 chars, counter), a small fixed grid of 12 emojis from
   the design Doc (default 💸), Create button.

5. components/InviteSheet.tsx (opened after create, and from the room header in step 4)
   - The 6-character code big and spaced (AB12CD) with Copy code (expo-clipboard).
   - Link: `${process.env.EXPO_PUBLIC_SITE_URL}/join.html?code=${code}`.
   - "Share invite": React Native Share.share with message
     "Join my room <emoji> <name> on Hisaab: <link>  Code: <code>". On web use navigator.share when
     available, else copy the message and show "Invite copied".

6. app/join.tsx, styles/join.ts
   - Reads ?code= from useLocalSearchParams (works for hisaab://join?code=AB12CD and the web URL
     /join?code=AB12CD). If signed out, the guard keeps the code and comes back here after login.
   - Code input: force uppercase, strip spaces, accept only A-H J-N P-Z 2-9 (regex ^[A-HJ-NP-Z2-9]{6}$).
     Pasting a whole invite link should extract the code.
   - When valid, show the preview (emoji, name, "4 members") from room_preview and a Join button.
     An empty preview result shows "No room with this code" (wording from the design Doc).
   - Errors via dbErrorText: room_not_found, no_profile, not_signed_in.

7. Deep links: scheme 'hisaab' is in app.json and app/join.tsx is a flat route, so hisaab://join?code=XXXXXX
   opens it. In Expo Go, test with the exp:// link printed by
   Linking.createURL('/join', { queryParams: { code } }).

Do NOT build yet: chat (step 4), room settings, leaving rooms, the 3-room limit (phases 4 and 5),
balances on the list (phase 2). Show invite_code only in the invite sheet.
```

**Acceptance checks**

- [ ] Create room "Goa trip" with 🏖️: it appears at the top of the list and the invite sheet opens.
- [ ] The code has 6 characters and never contains 0, O, 1 or I.
- [ ] Share invite opens the phone share sheet with the link and the code.
- [ ] A second account (another phone or another email) can join by typing the code in lowercase with a space.
- [ ] The preview shows the right room name and member count before joining.
- [ ] Wrong code `ZZZZZZ` shows "No room with this code" (or the design doc's wording).
- [ ] After joining, both accounts see the room in their list.
- [ ] Opening the exp:// join link while signed out goes login > onboarding (if new) > join screen with the code filled.

### Step 4: live room chat

Paste with this step: **Hisaab: design and UX spec** (room screen, chat bubbles, system messages), **Hisaab: database schema and security rules** (messages table, messages\_insert policy, realtime), **Hisaab: system architecture** (realtime section).

```text
STEP 4: live room chat. Follow the Project rules block.

1. lib/queries.ts
   - useRoom(roomId): supabase.from('rooms').select('*').eq('id', roomId).maybeSingle(). No row means the
     user is not a member (RLS) -> show "You're not in this room" with a Back button.
   - useRoomMembers(roomId): room_members joined with profiles(display_name) for that room, for names.
   - useMessages(roomId): useInfiniteQuery, 50 messages per page, newest first:
     .from('messages').select('*').eq('room_id', roomId).order('created_at', { ascending: false })
     .order('id', { ascending: false }).range(from, from + 49). Next page while the last page had 50 rows.
     queryKey ['messages', roomId].

2. lib/realtime.ts: export function useRoomChannel(roomId)
   - supabase.channel(`room:${roomId}`).on('postgres_changes',
       { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` }, handler)
   - handler puts the new message at the top of page 0 in the React Query cache, skipping it if a message
     with the same id is already there (dedupe).
   - Unsubscribe on unmount. When the app returns to the foreground (AppState 'active') and on channel status
     'CHANNEL_ERROR' or 'TIMED_OUT', refetch ['messages', roomId] and subscribe again.

3. lib/mutations.ts: useSendMessage(roomId)
   - Trim; reject empty; max 2000 chars (show a counter after 1800).
   - supabase.from('messages').insert({ room_id, sender_id: userId, kind: 'text', body }).select().single()
   - Optimistic: show the bubble at once in a "sending" style (temporary negative id); replace it with the
     server row on success; on error keep it with "Not sent. Tap to retry" and the dbErrorText.

4. app/room/[id].tsx, styles/room.ts
   - useGuard(). Header: back, emoji + room name, member count, Invite button (opens InviteSheet).
   - Inverted FlatList of messages; load older pages on end reached; date separators (Today, Yesterday,
     12 Dec) in India time.
   - Bubbles: mine on the right, others on the left with the sender's name (from useRoomMembers; if not
     found show "Former member"). kind 'system' is a small centred grey line (e.g. "Asha joined").
     kind 'expense' and 'payment' show a plain grey line for now (cards come in phases 2 and 3).
   - Composer: multiline TextInput, Send disabled when empty, KeyboardAvoidingView that works on iOS
     (behavior 'padding') and Android (no behavior), safe-area bottom padding.
   - Long-press a text bubble -> Copy text.

Do NOT build yet: bills, payments, editing or deleting messages (the database never allows it),
push notifications (phase 4), typing indicators or read receipts (not in the plan).
```

**Acceptance checks**

- [ ] Two phones in the same room: a message from one appears on the other within about 2 seconds, without pulling to refresh.
- [ ] Your own message never shows twice.
- [ ] "Asha created the room" and "Ravi joined" system lines show in the chat.
- [ ] Scroll up past 50 messages: older ones load (send 60 quick test messages, or insert test rows in SQL Editor).
- [ ] Airplane mode on, send: the bubble shows "Not sent"; tapping it after airplane mode is off sends it.
- [ ] Lock the phone for a minute and unlock: messages sent meanwhile appear.
- [ ] The keyboard never covers the composer on iPhone.
- [ ] A third account that is not in the room cannot open `/room/<id>` (shows "You're not in this room").

### Step 5: first Android APK, iPhone web app, download site

Paste with this step: **Hisaab: system architecture** (deployment, vercel.json, EAS, download site), **Hisaab: design and UX spec** (download site and join page).

```text
STEP 5: first Android APK with EAS, iPhone web app on Vercel, and the download site in /site.
Follow the Project rules block.

A. Android APK (EAS)
1. eas login, then eas init (links the project and writes extra.eas.projectId into app.json).
2. eas.json:
   { "cli": { "appVersionSource": "local" },
     "build": { "preview": { "distribution": "internal", "android": { "buildType": "apk" },
                             "environment": "preview" } } }
3. app.json: android.package fixed, android.versionCode 1, version "1.0.0", icon and adaptiveIcon from
   assets/. The custom scheme 'hisaab' is enough for deep links; no extra intent filters.
4. EAS env vars for the preview environment (eas env:create --environment preview, visibility plaintext
   for EXPO_PUBLIC_*): all six EXPO_PUBLIC_ vars.
5. Clerk: confirm hisaab:// is on the mobile SSO redirect allowlist (added in step 2).
6. Build: eas build -p android --profile preview. Download the .apk when done.
7. GitHub: create release v1.0.0 and upload hisaab-1.0.0.apk. Copy the asset's download URL into
   EXPO_PUBLIC_APK_URL (.env, EAS env, Vercel env).

B. iPhone web app (Vercel project "hisaab-app", same repo)
1. app/+html.tsx: root HTML for web with viewport-fit=cover, theme-color, apple-mobile-web-app-capable yes,
   apple-mobile-web-app-status-bar-style, apple-mobile-web-app-title "Hisaab",
   <link rel="apple-touch-icon" href="/apple-touch-icon.png">, <link rel="manifest" href="/manifest.json">.
   Put apple-touch-icon.png (180x180) and manifest.json (name, short_name, display standalone,
   start_url "/rooms", icons 192 and 512) in public/ so the export copies them into dist.
2. vercel.json:
   { "buildCommand": "npx expo export --platform web", "outputDirectory": "dist",
     "rewrites": [ { "source": "/((?!api/).*)", "destination": "/index.html" } ] }
   (crons come in phase 5, /api functions in phase 4.)
3. Vercel: New Project > import the GitHub repo > name hisaab-app > Framework "Other" > add the
   EXPO_PUBLIC_ env vars for Production and Preview > Deploy. Put the Vercel URL into
   EXPO_PUBLIC_WEBAPP_URL everywhere.
4. Web fixes: Clerk on web uses its browser session (no secure-store); Google on web uses the same useSSO
   call. Every Linking, Share and Clipboard call needs a web fallback.
5. Clerk dashboard: add the Vercel domain to allowed origins and redirect URLs if Clerk asks for it.

C. Download site in /site (plain HTML/CSS/JS, no build step, second Vercel project "hisaab-site")
1. site/index.html + site/css/site.css + site/js/site.js
   - Hero: app name, one line, two big buttons: "Download for Android" (href = apk_url from latest.json,
     set by site.js; plain fallback link to the GitHub release) and "Open on iPhone" (the web app URL as
     a constant WEBAPP_URL at the top of site.js).
   - Android install steps (allow installs from this source, open the APK). iPhone steps (open in Safari,
     tap Share, Add to Home Screen). Use navigator.userAgent to highlight the right button.
2. site/latest.json:
   { "versionCode": 1, "versionName": "1.0.0", "apk_url": "<GitHub release asset URL>",
     "notes": "First release" }
   site/vercel.json: header Cache-Control: no-store for /latest.json.
3. site/join.html + site/js/join.js
   - Read ?code=, uppercase, strip spaces, validate ^[A-HJ-NP-Z2-9]{6}$. Invalid -> "This invite link looks
     broken. Ask for the 6-character code." plus a code box.
   - Show the code big with a Copy button.
   - Android: "Open in Hisaab app" -> location.href =
     'intent://join?code=' + code + '#Intent;scheme=hisaab;package=<MY_PACKAGE_ID>;end'
     and "Don't have the app? Download it" (apk_url from latest.json).
   - iPhone and others: "Open Hisaab web app" -> WEBAPP_URL + '/join?code=' + code, with the Add to Home
     Screen tip.
4. Vercel: New Project > same repo > name hisaab-site > Root Directory "site" > Framework "Other" >
   no build command > Deploy. Put its URL into EXPO_PUBLIC_SITE_URL (.env, EAS, hisaab-app on Vercel), then
   redeploy hisaab-app. Rebuild the APK if EXPO_PUBLIC_SITE_URL was empty in the first build (invite links
   use it).

Do NOT build yet: the update banner (phase 4 reads latest.json), push notifications, any /api function.
```

**Acceptance checks**

- [ ] The EAS build finishes and the APK installs on an Android phone (allow "install unknown apps").
- [ ] Google and email login work inside the APK.
- [ ] On iPhone Safari the Vercel URL opens the app; Share > Add to Home Screen gives a Hisaab icon that opens full screen with no Safari bars.
- [ ] Refreshing on `/rooms` or `/room/<id>` in the web app does not give a 404.
- [ ] The site's Android button downloads the APK; the iPhone button opens the web app.
- [ ] `join.html?code=AB12CD` on Android with the app installed: "Open in Hisaab app" opens the join screen with the code filled.
- [ ] The same link on iPhone opens the web app join screen with the code filled.
- [ ] Chat between the APK and the iPhone web app is live both ways.
- [ ] `latest.json` opens in the browser and shows versionCode 1.

## Phase 2: bills, splits and balances

**Goal:** add bills with equal, exact and percent splits, see them as cards in the chat, edit or delete them, and see who owes whom with a settle-up plan.

**In:** bill form, bill cards, bill details, edit and delete, balances screen, settle-up plan, rooms list showing your balance.

**Out:** paying (phase 3), item splits and receipts (phase 5; the form must not show them yet), monthly bills (phase 5).

**Migration:** run `supabase/migrations/002_bills.sql` at the start of step 6.

### Step 6: bill form with equal, exact and percent splits

Paste with this step: **Hisaab: money rules and settle-up algorithm** (whole doc), **Hisaab: database schema and security rules** (migration 002, create\_expense, room\_people, my\_rooms, error codes), **Hisaab: design and UX spec** (add bill screen).

```text
STEP 6: bill form with equal / exact / percent splits. Follow the Project rules block.
First: tell me to run supabase/migrations/002_bills.sql (copied exactly from the schema Doc) in the SQL
Editor, and add its tables and RPC results to types/db.ts (Expense, ExpenseShare, RoomPerson, MyRoom).

1. lib/queries.ts
   - useRoomPeople(roomId): supabase.rpc('room_people', { p_room_id: roomId }) -> rows
     { user_id, display_name, is_member, role, joined_at, upi_id, upi_name }. Only is_member rows can be
     picked in a bill; former members appear by name only. queryKey ['people', roomId].
   - Switch useMyRooms() to supabase.rpc('my_rooms') -> { room_id, name, emoji, role, member_count,
     last_message_at, my_net_paise, archived_at }, sorted by last_message_at desc. Update rooms.tsx.

2. app/bill/new.tsx, styles/billNew.ts (param roomId; editId comes in step 8)
   - Title (1-80). Amount in ₹: parse with parseRupeesToPaise; reject null, 0 or more than
     MAX_BILL_PAISE (₹10,00,000). Paid by: member picker, default me. Category chips: food, travel, stay,
     rent, utilities, groceries, shopping, fun, other (default other). Date: default today in India time,
     sent as YYYY-MM-DD. Note: optional, max 500.
   - Split tabs: Equal | Exact | Percent. (No Items tab until phase 5.)
     * Equal: checkbox per member (default all). Live preview per person with splitEqual(amount, ids).
     * Exact: ₹ field per member; footer "₹X left" or "₹X too much" from checkExact(); Save disabled until
       it adds up exactly.
     * Percent: % field per member (2 decimals allowed, stored as basis points: 12.5% = 1250); footer shows
       the total %; Save disabled until it is exactly 100%; rupee preview with splitPercent(amount, bp).
   - Show each share with formatINR(paise). Highlight "Your share".
   - Never compute shares in the screen: always call the money.ts functions.

3. lib/mutations.ts: useCreateExpense(roomId)
   - supabase.rpc('create_expense', {
       p_room_id, p_title, p_amount_paise, p_paid_by, p_split_type: 'equal' | 'exact' | 'percent',
       p_shares: [{ user_id, share_paise, percent_bp }],   // percent_bp only for percent
       p_category, p_spent_on, p_note, p_client_request_id })
     For equal, p_shares holds only the ticked people. Every share_paise is an integer.
   - Make ONE client_request_id with newRequestId() when the form opens and reuse it on retry, so a double
     tap or retry never makes two bills.
   - On success invalidate ['messages', roomId], ['rooms'], ['balances', roomId]; router.back().
   - Errors via dbErrorText: shares_do_not_add_up, percent_not_100, percent_required, all_shares_zero,
     duplicate_share_user, share_user_not_member, payer_not_member, room_archived, not_a_member.

4. app/room/[id].tsx: add an "Add bill" button next to the composer (as in the design Doc) that opens
   /bill/new?roomId=<id>.

Do NOT build yet: bill cards (step 7), details/edit/delete (step 8), balances (step 9), item split,
receipt scan, monthly bills (phase 5).
```

**Acceptance checks**

- [ ] ₹100 split equally between 3 people previews ₹33.34, ₹33.33, ₹33.33 (the extra paisa goes as the money doc says).
- [ ] An exact split that is ₹1 short shows "₹1.00 left" and Save stays disabled.
- [ ] Percent 33.33 + 33.33 + 33.34 = 100% saves; 33 + 33 + 33 does not.
- [ ] `10,00,001` and `0` are rejected; `1,250.50` is read as ₹1,250.50.
- [ ] Double-tapping Save quickly creates only one bill (check `expenses` in Table Editor).
- [ ] The bill's `expense_shares` rows add up to its `amount_paise` exactly.
- [ ] The rooms list still loads (now from `my_rooms()`).

### Step 7: bill cards in chat

Paste with this step: **Hisaab: design and UX spec** (bill card), **Hisaab: database schema and security rules** (expenses, expense\_shares, message kinds, realtime publication).

```text
STEP 7: bill cards in chat. Follow the Project rules block.

1. lib/queries.ts: useExpenses(roomId, ids)
   - For the expense_ids in the loaded messages, fetch in one query:
     .from('expenses').select('*, expense_shares(user_id, share_paise, percent_bp)').in('id', ids)
     Also cache each one under ['expense', id].

2. components/BillCard.tsx
   - Category icon, title, total formatINR(amount_paise), "Paid by Asha" (or "Paid by you"), and my line:
     "Your share ₹250" / "You lent ₹750" (when I paid) / "Not in this bill". Wording from the design Doc.
     A deleted bill (deleted_at not null) shows struck through with "Bill deleted".
   - Tap -> /bill/[id].

3. app/room/[id].tsx
   - kind 'expense' messages render BillCard (left or right by sender, like bubbles).
   - kind 'system' lines about edits and deletes stay as grey system lines.

4. lib/realtime.ts: in the same room channel also listen to
   { event: '*', schema: 'public', table: 'expenses', filter: `room_id=eq.${roomId}` }
   and on any change invalidate ['expense', id], ['balances', roomId], ['rooms'].

5. Room header: my balance line from my_rooms (my_net_paise) with netLabel(): "You owe ₹X",
   "You get back ₹X" or "All settled". Tapping it opens /balances/[roomId] (a placeholder until step 9).

Do NOT build yet: bill details, edit, delete (step 8), payments.
```

**Acceptance checks**

- [ ] A bill added on phone A shows as a card on phone B within a few seconds.
- [ ] Each person sees their own share on the card (Asha sees "Your share ₹333.34", Ravi sees "Your share ₹333.33").
- [ ] The payer sees "You lent ..." with the amount others owe them.
- [ ] Someone left out of an equal split sees "Not in this bill".
- [ ] The room header balance changes right after a bill is added.
- [ ] Scrolling up loads older bill cards correctly (no empty cards).

### Step 8: bill details, edit and delete

Paste with this step: **Hisaab: design and UX spec** (bill details screen), **Hisaab: database schema and security rules** (update\_expense, delete\_expense, error codes), **Hisaab: product requirements (PRD)** (who can edit or delete).

```text
STEP 8: bill details, edit and delete. Follow the Project rules block.

1. app/bill/[id].tsx, styles/billDetail.ts
   - Loads ['expense', id] (with expense_shares) and room_people for names (former members by name).
   - Shows title, amount, category, date, paid by, note, split type, and a table person | share | %
     (percent only), plus who added it and when.
   - Edit and Delete only when created_by = me and the room is not archived.

2. Edit: reuse app/bill/new.tsx with ?editId=<id>&roomId=<roomId>. Prefill every field and the split.
   Save calls supabase.rpc('update_expense', { p_expense_id, p_title, p_amount_paise, p_paid_by,
   p_split_type, p_shares, p_category, p_spent_on, p_note }). Same validation as create.

3. Delete: confirm dialog ("Delete this bill? Everyone's balance changes.") then
   supabase.rpc('delete_expense', { p_expense_id }). Go back to the room.

4. After edit or delete invalidate ['expense', id], ['messages', roomId], ['balances', roomId], ['rooms'].

5. Errors via dbErrorText: not_creator, expense_not_found, room_archived, not_a_member, and all split
   errors from step 6.

Do NOT build yet: payments, item split or receipt photo on this screen (phase 5).
```

**Acceptance checks**

- [ ] Bill details show every share, and the shares add up to the total.
- [ ] The creator sees Edit and Delete; another member does not.
- [ ] Editing ₹600 to ₹900 updates the card and both people's balances.
- [ ] Deleting shows a system line like "Asha deleted Dinner" and the card shows as deleted.
- [ ] Changing a percent split to an equal split works.
- [ ] An update from a non-creator fails with the `not_creator` wording.

### Step 9: balances screen with settle-up plan

Paste with this step: **Hisaab: money rules and settle-up algorithm** (settleUp and netLabel), **Hisaab: design and UX spec** (balances screen), **Hisaab: database schema and security rules** (room\_balances view).

```text
STEP 9: balances screen with settle-up plan. Follow the Project rules block.

1. lib/queries.ts: useBalances(roomId)
   - supabase.from('room_balances').select('*').eq('room_id', roomId) -> rows
     { user_id, paid_paise, share_paise, sent_paise, received_paise, net_paise }.
   - Names from useRoomPeople. queryKey ['balances', roomId].
   - plan = settleUp(Object.fromEntries(rows.map(r => [r.user_id, r.net_paise]))) from lib/money.ts.

2. app/balances/[roomId].tsx, styles/balances.ts
   - Top: my net with netLabel() in big text.
   - "Everyone": each person with netLabel (owes / gets back / settled); tap to expand paid ₹X, share ₹Y.
   - "Settle up": plan rows "Ravi pays Asha ₹300" ("You pay Asha ₹300" for me), at most n-1 rows, rows
     involving me first. Empty plan: "Everyone is settled up".
   - A row where I pay shows a disabled "Pay" button marked "Coming soon" (phase 3 wires it).
   - Settled means |net| < 100 paise (SETTLED_THRESHOLD_PAISE); show those as "Settled".

3. rooms.tsx: each row shows my_net_paise with netLabel (green get back, red owe, grey settled).

4. Realtime: balances refresh when expenses change (already invalidated in step 7).

Do NOT build yet: Pay screen, payments, cash (phase 3).
```

**Acceptance checks**

- [ ] Asha pays ₹900 split equally with Ravi and Meera: Ravi and Meera each owe ₹300, Asha gets back ₹600.
- [ ] The plan shows two rows: Ravi pays Asha ₹300, Meera pays Asha ₹300.
- [ ] The sum of everyone's net is exactly ₹0.
- [ ] With 4 people and messy bills the plan never has more than 3 rows.
- [ ] Each person's balances screen says "You" in their own rows.
- [ ] Rooms list colours match the balances screen.

## Phase 3: payments

**Goal:** pay a friend through UPI (link, app buttons, QR, copy UPI ID), record it, let the receiver confirm, and record cash.

**In:** Pay screen, "Did your payment go through?" sheet, pending payments, confirm, reject, cancel, cash, payment cards in chat, settled states.

**Out:** reminders (phase 5), push for payments (phase 4).

**Migration:** run `supabase/migrations/003_payments.sql` at the start of step 10. Only confirmed payments count in balances.

### Step 10: Pay screen (UPI link, app buttons, QR, copy)

Paste with this step: **Hisaab: design and UX spec** (Pay screen), **Hisaab: money rules and settle-up algorithm** (buildUpiLink, toUpiAmount), **Hisaab: product requirements (PRD)** (paying), **Hisaab: system architecture** (UPI section).

```text
STEP 10: Pay screen. Follow the Project rules block.
First: tell me to run supabase/migrations/003_payments.sql exactly from the schema Doc, and add Payment to
types/db.ts (id, room_id, from_user, to_user, amount_paise, to_upi_id, to_upi_name, method 'upi' | 'cash',
status 'pending' | 'confirmed' | 'rejected' | 'cancelled', note, created_at, decided_at).

Install: npx expo install react-native-qrcode-svg react-native-svg expo-intent-launcher expo-clipboard

1. lib/upi.ts
   - export const UPI_APPS = [
       { key: 'gpay',    label: 'Google Pay', pkg: 'com.google.android.apps.nbu.paisa.user', prefill: false },
       { key: 'phonepe', label: 'PhonePe',    pkg: 'com.phonepe.app',                        prefill: false },
       { key: 'paytm',   label: 'Paytm',      pkg: 'net.one97.paytm',                        prefill: true  },
       { key: 'bhim',    label: 'BHIM',       pkg: 'in.org.npci.upiapp',                     prefill: true  } ]
   - export function payLink(to: { upiId, upiName }, amountPaise, roomName): string, using buildUpiLink()
     from lib/money.ts (upi://pay?pa=&pn=&am=&cu=INR&tn=). Note tn: "Hisaab <room name>", kept short.
     Never add mc or tr parameters.
   - export async function openInApp(app, link), Android only:
     prefill true  -> IntentLauncher.startActivityAsync('android.intent.action.VIEW',
                      { data: link, packageName: app.pkg })
     prefill false -> copy the UPI ID to the clipboard, toast "UPI ID copied. Paste it in <app> and pay ₹X",
                      then open the app plain with IntentLauncher.openApplication(app.pkg).
     If the app is not installed, catch the error and show "<app> isn't installed".
   - export async function openAnyUpi(link): Linking.openURL(link) (system chooser on Android; the only
     option on the iPhone web app).

2. app/pay.tsx, styles/pay.ts. Params: roomId, to (user id), amount (paise).
   - Load the receiver from room_people (upi_id, upi_name, display_name). If they have no UPI ID (former
     member or deleted account) show "Ravi hasn't added a UPI ID" and hide the UPI options.
   - Amount very big (formatINR). "Change amount" lets the payer edit it: parseRupeesToPaise, min ₹1,
     max ₹1,00,000 for UPI (the payments table allows 100 to 10,000,000 paise for UPI).
   - Receiver block: name, UPI name, UPI ID and a Copy UPI ID button.
   - Android APK: grid of the 4 app buttons plus "Other UPI app" (openAnyUpi).
     iPhone web app and Expo Go: one "Open UPI app" button (openAnyUpi) with a hint that GPay and PhonePe
     may refuse it, so use the QR or Copy UPI ID.
   - QR code of the same upi:// link (react-native-qrcode-svg, about 220 px, white quiet zone) with
     "Scan from any UPI app". On Android add "Save QR to gallery" only if it works without extra native
     setup; otherwise skip it and tell me.
   - All wording from the design Doc.

3. Entry point: on the balances screen, settle-up rows where I pay -> enable "Pay" -> /pay?roomId&to&amount.

Do NOT build yet: the "Did your payment go through?" sheet and record_payment (step 11), confirm and cash
(steps 12 and 13). Nothing is written to the database in this step.
```

**Acceptance checks**

- [ ] The Pay screen shows the right person, UPI ID and amount from the settle-up plan.
- [ ] In the Android APK, Paytm or BHIM opens with payee and amount filled in.
- [ ] Tapping GPay copies the UPI ID, shows the toast and opens GPay.
- [ ] Scanning the QR with another phone's UPI app shows the right payee and amount (you can stop before paying).
- [ ] Copy UPI ID puts exactly `name@bank` on the clipboard.
- [ ] In the iPhone web app, "Open UPI app" tries the link, and the QR and Copy still work.
- [ ] Changing the amount to ₹0.50 or ₹2,00,000 is refused.

### Step 11: "Did your payment go through?" sheet

Paste with this step: **Hisaab: design and UX spec** (payment check sheet), **Hisaab: database schema and security rules** (record\_payment, error codes).

```text
STEP 11: "Did your payment go through?" sheet. Follow the Project rules block.

1. components/PaymentCheckSheet.tsx (bottom sheet / modal)
   - Title "Did your payment go through?" and "₹300 to Asha".
   - Buttons: "Yes, I paid" (primary), "No, it failed", "Not yet".
   - Yes -> useRecordPayment. No / Not yet -> close and stay on the Pay screen.

2. When it shows (app/pay.tsx)
   - After any open (app button, Other UPI app, Open UPI app) set a flag awaitingReturn; when AppState
     becomes 'active' again (on web: document visibilitychange to visible) open the sheet once.
   - Always also show an "I've paid" button under the QR and Copy area (for people who paid by QR or typed
     the UPI ID). It opens the same sheet.

3. lib/mutations.ts: useRecordPayment()
   - supabase.rpc('record_payment', { p_room_id, p_to_user, p_amount_paise, p_method: 'upi', p_note: null,
     p_client_request_id }) -> payment uuid.
   - One client_request_id per Pay screen visit (newRequestId), so a retry never records twice.
   - Success: toast "Marked as paid. Waiting for Asha to confirm.", invalidate ['messages', roomId],
     ['balances', roomId], ['payments', roomId], and go back to the room.
   - Errors via dbErrorText (not_a_member, room_archived, amount check failures).

4. The payment shows in chat as a kind 'payment' message. For now render a grey line
   "Ravi marked ₹300 paid to Asha (waiting)". Cards with buttons come in step 12.

Do NOT build yet: confirm / reject / cancel buttons, cash, payment cards (steps 12 and 13).
Pending payments must NOT change balances (the view counts only confirmed ones).
```

**Acceptance checks**

- [ ] Open Paytm from the Pay screen and come back: the sheet shows once, not on every focus.
- [ ] "I've paid" opens the sheet without opening any UPI app.
- [ ] "Yes, I paid" creates one `payments` row with status `pending` and method `upi`.
- [ ] Tapping Yes twice fast still makes one row.
- [ ] Balances do not change yet.
- [ ] The receiver's phone shows the new payment line in chat live.

### Step 12: confirm, reject and cancel payments

Paste with this step: **Hisaab: design and UX spec** (payment card states), **Hisaab: database schema and security rules** (confirm\_payment, cancel\_payment, payments realtime, error codes).

```text
STEP 12: confirm, reject and cancel. Follow the Project rules block.

1. lib/queries.ts
   - usePayments(roomId, ids): .from('payments').select('*').in('id', ids), cached per ['payment', id].
   - usePending(roomId): payments in the room with status 'pending'. queryKey ['pending', roomId].

2. components/PaymentCard.tsx (renders kind 'payment' messages)
   - "Ravi paid Asha ₹300 · UPI" with a status chip: Waiting for Asha / Confirmed / Not received /
     Cancelled (design Doc wording and colours).
   - Receiver (to_user = me) and pending: "Got it" and "Not received".
     Got it -> supabase.rpc('confirm_payment', { p_payment_id, p_accepted: true })
     Not received -> confirm dialog, then p_accepted: false.
   - Payer (from_user = me) and pending: "Cancel" -> confirm dialog ->
     supabase.rpc('cancel_payment', { p_payment_id }).
   - Everyone else: read only.

3. lib/realtime.ts: in the room channel also listen to
   { event: '*', schema: 'public', table: 'payments', filter: `room_id=eq.${roomId}` }
   -> invalidate ['payment', id], ['balances', roomId], ['rooms'], ['pending', roomId].

4. Balances screen: "Waiting for you" at the top lists pending payments to me with Got it / Not received;
   "Waiting for others" lists my pending payments with Cancel. The plan uses confirmed amounts only, so
   under a plan row with a pending payment between the same two people show "₹300 waiting for confirmation".

5. Errors via dbErrorText: not_receiver, not_payer, payment_not_found, payment_already_decided.

Do NOT build yet: cash (step 13), push notifications (phase 4).
```

**Acceptance checks**

- [ ] The receiver sees Got it / Not received; the payer sees Cancel; a third member sees neither.
- [ ] Got it: the card turns Confirmed on both phones and both balances move by ₹300.
- [ ] Not received: the card shows Not received and balances do not change.
- [ ] The payer cancels a pending payment: it shows Cancelled and the receiver's buttons disappear.
- [ ] Deciding the same payment from two stale screens: the second shows the "already decided" wording, no crash.
- [ ] The balances screen lists pending payments in the right section.

### Step 13: cash payments and settled states

Paste with this step: **Hisaab: design and UX spec** (cash flow, settled states), **Hisaab: money rules and settle-up algorithm** (settled threshold), **Hisaab: database schema and security rules** (record\_cash\_received).

```text
STEP 13: cash and settled states. Follow the Project rules block.

1. Cash is recorded by the RECEIVER and counts at once (no confirm step).
   - Balances screen: on a plan row where someone pays ME, a "Got cash" button. On a person row of someone
     who owes me, "Record cash" with an amount field (default = what they owe me in the plan, editable,
     min ₹1, max ₹10,00,000).
   - Confirm dialog "Record ₹300 cash from Ravi?" then
     supabase.rpc('record_cash_received', { p_room_id, p_from_user, p_amount_paise, p_note: null,
     p_client_request_id }) with one newRequestId per dialog.
   - Invalidate ['balances', roomId], ['rooms'], ['messages', roomId]. The card reads "Asha got ₹300 cash
     from Ravi" as Confirmed.
   - Pay screen: a small text line "Paid in cash? Ask Asha to record it" (the payer cannot record cash).

2. Settled states everywhere (|net| < 100 paise):
   - Room header "All settled ✓".
   - Balances screen: big "Everyone is settled up" when the plan is empty; person rows say "Settled".
   - Rooms list: grey "Settled".
   - When MY net becomes settled after a confirm or cash in this session, show the short happy line from the
     design Doc (no confetti library).

3. All leftover-paise rules come from money.ts. No rounding in screens.

Do NOT build yet: reminders, push, room settings.
```

**Acceptance checks**

- [ ] Asha records ₹300 cash from Ravi: Ravi's balance changes at once on both phones.
- [ ] Ravi has no button to record cash for himself, only the hint text.
- [ ] After every debt is confirmed or paid in cash, the room shows "All settled" on every phone.
- [ ] A room where someone owes ₹0.50 shows as settled (below ₹1).
- [ ] Cash of ₹0.99 is refused.
- [ ] Double-tapping the cash confirm records only one payment.

## Phase 4: room management, push, account, updates

**Goal:** owners can manage rooms, everyone gets push notifications on Android, people can edit their profile and delete their account, and old APKs show an update banner.

**In:** room info sheet, push notifications with a database webhook, the first /api functions, settings screen, delete account, update banner.

**Out:** anything Pro, reminders, the Pro upsell (phase 5).

**Migration:** run `supabase/migrations/004_phase4.sql` at the start of step 14. After it the database limits free users to 3 active rooms, wrong join codes to 20 an hour, and chat to 30 messages a minute.

### Step 14: room info sheet (rename, new code, remove, leave, archive)

Paste with this step: **Hisaab: database schema and security rules** (migration 004, update\_room, rotate\_invite\_code, remove\_member, leave\_room, archive\_room, error codes), **Hisaab: design and UX spec** (room info sheet), **Hisaab: product requirements (PRD)** (room rules).

```text
STEP 14: room info sheet. Follow the Project rules block.
First: tell me to run supabase/migrations/004_phase4.sql exactly from the schema Doc. Make sure lib/errors.ts
has wording for: too_many_messages, too_many_join_attempts, member_not_settled, not_settled,
room_not_settled, use_leave_room, not_owner, bad_push_token, room_limit_reached.

1. components/RoomInfoSheet.tsx (opened by tapping the room header title)
   - Emoji + name, members (room_people where is_member) with an Owner badge and each member's net
     (netLabel).
   - Owner only:
     * Rename / change emoji -> supabase.rpc('update_room', { p_room_id, p_name, p_emoji }).
     * "New invite code" -> confirm ("The old code and links stop working") ->
       supabase.rpc('rotate_invite_code', { p_room_id }); refresh the room and the InviteSheet.
     * Remove member (on a member row) -> confirm -> supabase.rpc('remove_member', { p_room_id, p_user }).
       member_not_settled -> "Ravi still owes or is owed money in this room. Settle up first."
     * "Archive room" -> confirm -> supabase.rpc('archive_room', { p_room_id }); room_not_settled wording.
   - Everyone: "Leave room" -> confirm -> supabase.rpc('leave_room', { p_room_id }) -> go to /rooms.
     not_settled wording from the schema Doc. (If the owner leaves, the database hands ownership on; just
     refresh.)
   - Invite button (opens InviteSheet).

2. Archived rooms (archived_at not null):
   - Room screen is read only: no composer, no Add bill, no Pay; banner "This room is archived".
   - Rooms list: archived rooms move to a collapsed "Archived" section at the bottom.

3. Handle the new limits in existing screens:
   - Chat send: too_many_messages -> "Slow down a little" (keep the unsent bubble with retry).
   - Join: too_many_join_attempts -> wording from the schema Doc.
   - Create / join: room_limit_reached -> the plain wording for now ("The free plan allows 3 active
     rooms..."). The Pro upsell comes in phase 5.

4. Invalidate ['room', id], ['people', id], ['rooms'], ['messages', id] after each action.

Do NOT build yet: push (step 15), settings and delete account (step 16), Pro upsell (phase 5).
```

**Acceptance checks**

- [ ] The owner renames the room: the new name shows on both phones with a system line.
- [ ] New invite code: the old code gives "No room with this code" and the new one works.
- [ ] The owner cannot remove someone who owes money, but can remove a settled member, who then loses access.
- [ ] A member who is owed money cannot leave; after settling, leaving works and the room leaves their list.
- [ ] Archive works only when everyone is settled; archived rooms are read only and move to Archived.
- [ ] A non-owner sees no Rename, New code, Remove or Archive.
- [ ] A 4th active room on a free account is refused with the room-limit wording.

### Step 15: push notifications (DB webhook + /api/hooks/message)

Paste with this step: **Hisaab: system architecture** (/api helpers, /api/hooks/message, env vars, push), **Hisaab: database schema and security rules** (push\_tokens, save\_push\_token), **Hisaab: design and UX spec** (notification text).

```text
STEP 15: push notifications in the Android APK. Follow the Project rules block.
Push works only in the Android APK (not the iPhone web app, not Expo Go). Skip push silently elsewhere.

Install (app): npx expo install expo-notifications expo-device expo-constants
Install (server): npm i @clerk/backend ; npm i -D @vercel/node   (@supabase/supabase-js is already there)

A. Server helpers (the first /api code; Node runtime, TypeScript)
1. api/_lib/http.ts: json(res, status, body); sendError(res, status, code, message), which always returns
   { "error": { "code": "...", "message": "..." } }; readRawBody(req): Promise<Buffer>.
2. api/_lib/auth.ts: requireUser(req) -> { userId, token }. Reads "Authorization: Bearer <Clerk token>",
   verifies it with verifyToken from @clerk/backend and CLERK_SECRET_KEY; otherwise 401 unauthenticated.
3. api/_lib/admin.ts: a Supabase client with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (server only,
   persistSession false). Also userClient(token): a Supabase client that sends the user's Clerk token
   (accessToken option), so RLS applies.
4. api/_lib/push.ts: sendExpoPush(messages) posts to https://exp.host/--/api/v2/push/send in chunks of
   100 and returns the tokens whose ticket error is DeviceNotRegistered.

B. api/hooks/message.ts (POST, called by a Supabase Database Webhook on messages INSERT)
   - Header x-hisaab-hook-secret must equal HOOK_SECRET (timing-safe compare), else 401.
   - Body is Supabase's webhook payload { type: 'INSERT', table: 'messages', record, ... }.
   - Load the room (name, emoji) and the sender's display_name. Find push tokens of the room's OTHER
     members (push_tokens joined with room_members, user_id <> sender_id). Stop if there are none.
   - Title "<emoji> <room name>". Body by kind: text -> "Asha: <first 120 chars>"; expense -> "Asha added a
     bill"; payment -> "Asha marked a payment" (exact wording from the design Doc); system -> skip unless the
     design Doc lists it. data: { roomId }.
   - Delete tokens Expo reports as DeviceNotRegistered. Respond 200 { ok: true, sent: n }.

C. App
1. lib/push.ts: registerForPush(supabase), only when Platform.OS === 'android' && Device.isDevice and not in
   Expo Go (Constants.executionEnvironment !== 'storeClient'). Create the Android channel "default"
   (importance HIGH). Ask permission once, from the rooms screen, after a short explanation.
   getExpoPushTokenAsync({ projectId: Constants.expoConfig.extra.eas.projectId }), then
   supabase.rpc('save_push_token', { p_token, p_platform: 'android' }).
2. Tapping a notification: addNotificationResponseReceivedListener -> router.push(`/room/${roomId}`); also
   handle the last response on a cold start. While the user is inside that same room, setNotificationHandler
   hides the banner for that roomId.
3. lib/api.ts: apiFetch(path, init) -> fetch(EXPO_PUBLIC_WEBAPP_URL + path) with
   Authorization: Bearer <await getToken()> and a JSON body; throws an Error carrying error.code from the
   response. (Used from step 16 on.)

D. Dashboard steps to tell me
   - Firebase: create a project, add an Android app with my package id, download google-services.json to
     the repo root, set app.json android.googleServicesFile "./google-services.json". Create a service
     account key for FCM V1 and upload it with `eas credentials` (Android > push notifications, FCM V1).
   - Vercel hisaab-app env: CLERK_SECRET_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, HOOK_SECRET (a long
     random string). Redeploy.
   - Supabase: Database > Webhooks > Create: table public.messages, event INSERT, HTTP POST to
     https://<WEBAPP_URL>/api/hooks/message, header x-hisaab-hook-secret: <HOOK_SECRET>.
   - Raise android.versionCode to 2 and build a new APK (follow the Release routine in this Doc).

Do NOT build yet: the reminders cron, Razorpay, any /api endpoint other than hooks/message.
```

**Acceptance checks**

- [ ] The new APK asks for notification permission once, after a short explanation.
- [ ] `push_tokens` has a row for your user with platform `android`.
- [ ] A message from the iPhone web app shows a notification on the Android phone within a few seconds.
- [ ] The sender never gets a notification for their own message.
- [ ] Tapping the notification opens that room, also when the app was fully closed.
- [ ] Calling `/api/hooks/message` without the secret header returns 401 in the `{ error: { code, message } }` shape.
- [ ] Expo Go and the iPhone web app run with no push errors.

### Step 16: settings and delete account

Paste with this step: **Hisaab: system architecture** (/api/account/delete), **Hisaab: database schema and security rules** (delete\_my\_account, profiles column grants), **Hisaab: design and UX spec** (settings screen), **Hisaab: product requirements (PRD)** (account deletion).

```text
STEP 16: settings and delete account. Follow the Project rules block.

1. app/settings.tsx, styles/settings.ts (opened from the avatar in the rooms header)
   - Edit display name, UPI ID, UPI name: supabase.from('profiles').update({...}).eq('id', userId)
     (the database allows only these columns). Same validation as onboarding.
   - Notifications row (Android APK only): on/off from the permission; a button opens system settings.
   - "Get the Android app" (EXPO_PUBLIC_SITE_URL) and the app version (expo-application).
   - Sign out.
   - Danger zone: "Delete my account".

2. Delete account flow
   - Explain: "You must be settled up in every room. Your old bills stay but show 'Deleted user'."
   - Type DELETE to confirm, then apiFetch('/api/account/delete', { method: 'POST' }).
   - Success: signOut(), go to the login screen, toast "Account deleted".
   - not_settled -> "Settle up in every room first" and list the rooms where my_net_paise is not settled
     (from my_rooms).

3. api/account/delete.ts (POST)
   - requireUser(req) -> { userId, token }.
   - Call delete_my_account() with the USER's token (userClient(token).rpc('delete_my_account')), never
     the service role, so the database checks the real user.
   - DB error not_settled -> sendError(res, 409, 'not_settled', ...); other errors -> 500.
   - ONLY after the DB call succeeds, delete the Clerk user:
     createClerkClient({ secretKey: CLERK_SECRET_KEY }).users.deleteUser(userId). If Clerk fails, return
     502 { error: { code: 'clerk_delete_failed', ... } } (the DB part is done; the app still signs out).
   - Respond 200 { ok: true }.

Do NOT build yet: Pro settings (the auto reminders switch comes in phase 5).
```

**Acceptance checks**

- [ ] Changing the UPI ID in settings shows the new ID on a friend's Pay screen.
- [ ] An invalid UPI ID is refused in settings too.
- [ ] Delete account while owing money is refused and lists the unsettled rooms.
- [ ] Delete account when settled: you are signed out, old bills show "Deleted user", and signing in again with the same Google account starts fresh with onboarding.
- [ ] The Clerk dashboard no longer lists the deleted user.
- [ ] `POST /api/account/delete` without a token returns 401.

### Step 17: update banner via latest.json

Paste with this step: **Hisaab: system architecture** (download site, latest.json), **Hisaab: design and UX spec** (update banner).

```text
STEP 17: update banner. Follow the Project rules block.

Install: npx expo install expo-application

1. lib/update.ts: useUpdateCheck()
   - Android APK only (Platform.OS === 'android' and not Expo Go). Elsewhere it returns null.
   - fetch(`${EXPO_PUBLIC_SITE_URL}/latest.json`, { cache: 'no-store' }) on app start and when the app returns
     to the foreground, at most once every 6 hours.
   - Compare latest.versionCode with Number(Application.nativeBuildVersion) (the APK's versionCode).
   - Returns { versionName, apkUrl, notes } when newer, else null. Fails silently when offline.

2. components/UpdateBanner.tsx at the top of the rooms screen: "A new version (1.1.0) is ready", the notes in
   one line, "Download" -> Linking.openURL(apkUrl) (fallback EXPO_PUBLIC_APK_URL), and "Later" (hides it
   until the next app start).

3. Check that the site sends latest.json with Cache-Control: no-store (site/vercel.json from step 5).

Do NOT build yet: anything Pro.
```

**Acceptance checks**

- [ ] With latest.json at the installed versionCode, no banner shows.
- [ ] Raise versionCode in latest.json by one and redeploy the site: reopening the APK shows the banner.
- [ ] Download opens the APK link; after installing the newer APK the banner is gone.
- [ ] Starting offline shows no banner and no error.
- [ ] Expo Go and the iPhone web app never show the banner.

## Phase 5: Pro (build last)

**Goal:** a ₹10/month Pro plan through Razorpay Subscriptions that unlocks unlimited rooms, receipt scan, item splits, monthly bills, auto reminders, spending charts and export.

**In:** plan page, Razorpay subscribe, cancel and webhook, room limit upsell, receipt scan with Gemini, item split, monthly bills with pg\_cron, auto reminders with Vercel Cron, charts and PDF/CSV export.

**Out:** Razorpay live mode, until every check in this phase passes in test mode.

**Migration:** before step 18, turn on pg\_cron (Supabase > Database > Extensions > search pg\_cron > Enable), then run `supabase/migrations/005_pro.sql`. It adds subscriptions, the private receipts bucket, reminders, monthly bills, charts and export functions, and schedules the job `hisaab-recurring-bills`.

### Step 18: plan page and Razorpay subscribe, cancel and webhook

Paste with this step: **Hisaab: system architecture** (Razorpay endpoints, webhook, env vars), **Hisaab: database schema and security rules** (migration 005, subscriptions, webhook\_events, my\_plan), **Hisaab: design and UX spec** (plan page), **Hisaab: product requirements (PRD)** (Free vs Pro).

```text
STEP 18: plan page + Razorpay (TEST MODE ONLY). Follow the Project rules block.
First: tell me to enable pg_cron (Supabase > Database > Extensions), then run supabase/migrations/005_pro.sql
exactly from the schema Doc. Add types for my_plan() and Subscription. Make sure lib/errors.ts has wording for
pro_required, room_limit_reached, bad_date_range, scan_limit_reached, scan_failed, already_pro.

Install (server): npm i razorpay

A. Razorpay dashboard (test mode) steps to tell me
   - Subscriptions > Plans > Create: ₹10, monthly, interval 1. Plan id -> RAZORPAY_PLAN_ID.
   - Test API keys -> RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET.
   - Webhooks > Add: URL https://<WEBAPP_URL>/api/razorpay/webhook, a secret -> RAZORPAY_WEBHOOK_SECRET,
     events subscription.activated, subscription.charged, subscription.pending, subscription.halted,
     subscription.cancelled, subscription.completed.
   - Add all four to the hisaab-app Vercel env and redeploy.

B. api/pro/subscribe.ts (POST)
   - requireUser. If the user is already Pro and not cancelling, return 409 already_pro.
   - razorpay.subscriptions.create({ plan_id: RAZORPAY_PLAN_ID, total_count: 120, customer_notify: 1,
     notes: { clerk_user_id: userId } }).
   - Upsert subscriptions (service role): { user_id, status: 'created', razorpay_subscription_id }.
   - Return { short_url, subscription_id }.

C. api/pro/cancel.ts (POST)
   - requireUser; load the user's subscription; razorpay.subscriptions.cancel(id, true) (at cycle end);
     set cancel_at_period_end = true. Pro stays until pro_until. Return { ok: true, pro_until }.

D. api/razorpay/webhook.ts (POST)
   - export const config = { api: { bodyParser: false } }; raw = await readRawBody(req).
   - expected = HMAC-SHA256 hex of the RAW body with RAZORPAY_WEBHOOK_SECRET; compare with header
     x-razorpay-signature using crypto.timingSafeEqual (check equal lengths first). Bad -> 400 bad_signature.
   - Idempotent: insert into webhook_events (event_id = header x-razorpay-event-id, event, payload); on a
     unique violation return 200 { ok: true, duplicate: true }.
   - Find the user from payload.subscription.entity.notes.clerk_user_id (fallback: razorpay_subscription_id).
   - Events: activated / charged -> status 'active', pro_until = to_timestamp(current_end);
     pending -> 'pending' (keep pro_until); halted -> 'halted'; cancelled -> 'cancelled' (keep pro_until, so
     Pro lasts to the end of the paid month); completed -> 'completed'. Set updated_at.
   - Always 200 after a valid signature, so Razorpay stops retrying.

E. App: app/pro.tsx, styles/pro.ts
   - useMyPlan(): supabase.rpc('my_plan') -> { is_pro, pro_until, status, cancel_at_period_end, active_rooms,
     room_limit }.
   - Free: Free vs Pro table (from the PRD), ₹10/month, "Get Pro".
   - Get Pro: apiFetch('/api/pro/subscribe') -> WebBrowser.openBrowserAsync(short_url). When the browser
     closes, show "Checking your payment..." and poll my_plan every 3 s for up to 60 s; stop when is_pro.
     Then a success screen. On timeout: "We haven't heard from Razorpay yet. Pull to refresh in a minute."
   - Pro: "Pro until 12 Jan 2027" and "Cancel Pro" (confirm) -> apiFetch('/api/pro/cancel'). After cancel
     show "Pro ends on <date>".
   - Entry points: a "Hisaab Pro" item in the rooms header menu and a row in settings.

Do NOT build yet: the Pro features themselves (steps 19 to 24). Never switch Razorpay to live mode.
```

**Acceptance checks**

- [ ] Get Pro opens the Razorpay page; paying with a Razorpay test card or test UPI shows Pro in the app within 60 seconds.
- [ ] The `subscriptions` row has status `active` and `pro_until` about a month ahead.
- [ ] `webhook_events` has one row per event; resending a webhook from Razorpay creates no duplicate and no error.
- [ ] A webhook call with a wrong signature returns 400 and changes nothing.
- [ ] Cancel Pro keeps Pro working and shows the end date.
- [ ] Closing the Razorpay page without paying leaves you on Free with the timeout message.

### Step 19: room limit removal and upsell

Paste with this step: **Hisaab: design and UX spec** (upsell sheet), **Hisaab: product requirements (PRD)** (Free limits).

```text
STEP 19: room limit removal. Follow the Project rules block.
The database already lifts the 3-room limit for Pro (assert_room_slot in 005). This step is app UI only.

1. components/ProUpsellSheet.tsx: a reusable sheet with a feature prop ('rooms', 'receipt_scan',
   'item_split', 'recurring', 'charts', 'export', 'auto_remind'), one line on what it does, ₹10/month,
   "Get Pro" -> /pro, "Not now".
2. Create room and join room: on room_limit_reached open ProUpsellSheet('rooms') instead of the plain error.
3. Rooms list (Free only): a small line "2 of 3 active rooms" from my_plan (active_rooms, room_limit).
   Archived rooms don't count (the database counts only active ones). Pro: nothing shown.
4. Shared handler: any pro_required error from any RPC opens ProUpsellSheet with the feature from the error
   detail when present.

Do NOT build yet: receipt scan, item split, monthly bills, reminders, charts.
```

**Acceptance checks**

- [ ] A Free account with 3 active rooms gets the upsell, not a raw error, when creating or joining a 4th.
- [ ] Archiving one room frees a slot.
- [ ] With Pro active, a 4th, 5th and 6th room work and the "of 3" line is gone.

### Step 20: receipt scan with Gemini (/api/receipt/scan)

Paste with this step: **Hisaab: system architecture** (/api/receipt/scan, storage, env vars), **Hisaab: database schema and security rules** (receipts bucket, receipt\_scans), **Hisaab: money rules and settle-up algorithm** (parseRupeesToPaise), **Hisaab: design and UX spec** (scan flow).

```text
STEP 20: receipt scan. Follow the Project rules block.

Install (app): npx expo install expo-image-picker expo-image-manipulator
Install (server): npm i @google/genai

A. App, inside app/bill/new.tsx (Pro only; Free users see the button with a lock that opens the upsell)
1. "Scan receipt" -> Camera or Gallery (expo-image-picker).
2. Resize with expo-image-manipulator so the longer side is at most 1600 px, JPEG compress 0.8. Refuse a file
   over 5 MB after resizing.
3. Upload to Storage bucket 'receipts' at path `${roomId}/${newRequestId()}.jpg`, contentType image/jpeg
   (supabase.storage.from('receipts').upload(path, arrayBuffer)). The bucket is private.
4. apiFetch('/api/receipt/scan', { method: 'POST', body: { room_id, path } }) with a 25 s timeout and a
   "Reading your receipt..." state.
5. Result: fill the title (merchant), amount, items and extra. Until step 21 just show the item list and total;
   step 21 moves it into the Items tab. Keep `path` to send later as p_receipt_path.
6. Errors: scan_limit_reached ("You've used today's 30 scans"), pro_required (upsell), scan_failed
   ("Couldn't read this receipt. Add items by hand.").

B. api/receipt/scan.ts (POST, maxDuration 30)
   - requireUser. Validate the body: room_id is a uuid; path starts with `${room_id}/` and ends in .jpg,
     .png or .webp.
   - Pro check (is_pro via the service role) and membership (room_members) -> 403 pro_required / not_a_member.
   - Limit: count receipt_scans for this user since 00:00 India time today; 30 or more -> 429
     scan_limit_reached.
   - Download the image with the service-role client (storage.from('receipts').download(path)).
   - Gemini: new GoogleGenAI({ apiKey: GEMINI_API_KEY }), model process.env.GEMINI_MODEL, the image inline as
     base64, config { responseMimeType: 'application/json', responseSchema } for
     { merchant: string, items: [{ name: string, amount: string }], extra: string, total: string },
     amounts as rupee strings like "249.00", extra = tax + service - discount (may be negative).
     Prompt: read only what is printed, never guess, skip lines that are not items.
   - Validate: parse every amount with parseRupeesToPaise from /lib/money.ts (import the shared file;
     handle a leading minus for extra); names 1-80 chars; at most 50 items. If sum(items) + extra differs
     from the printed total by 100 paise or more, still return the items with warning
     "Totals don't match. Check the items."
   - Insert receipt_scans { user_id, room_id, ok }.
   - Return 200 { merchant, items: [{ name, amount_paise }], extra_paise, total_paise, warning? }.
   - The scan saves nothing else. A timeout or bad JSON -> 422 scan_failed.

C. Dashboard: create a Google AI Studio API key -> Vercel env GEMINI_API_KEY and GEMINI_MODEL (the current
   Flash model name shown in AI Studio). Redeploy.

Do NOT build yet: saving an items bill (step 21).
```

**Acceptance checks**

- [ ] A clear restaurant bill returns items and a total within about 20 seconds.
- [ ] The photo is in Storage under `receipts/<roomId>/` and cannot be opened by a public URL.
- [ ] A Free account cannot scan (upsell), and a direct API call returns 403 `pro_required`.
- [ ] The 31st scan in a day returns the limit message (test by inserting 30 rows in `receipt_scans`).
- [ ] A blurry photo gives "Couldn't read this receipt", not a crash.
- [ ] A user from another room cannot scan a path in your room (403).

### Step 21: item split

Paste with this step: **Hisaab: money rules and settle-up algorithm** (splitItems), **Hisaab: database schema and security rules** (expense\_items, expense\_item\_people, create\_expense item fields), **Hisaab: design and UX spec** (items split).

```text
STEP 21: item split. Follow the Project rules block.

1. app/bill/new.tsx: add the 4th split tab "Items" (Pro only; lock + upsell for Free).
   - Item rows: name (1-80), amount ₹, people chips (members; at least one per item). Add and remove rows.
   - "Tax, service or discount" field, can be negative (e.g. -50 for a discount) = items_extra_paise.
   - Live result from splitItems(items, extraPaise) in lib/money.ts -> { total, shares }. Show each person's
     share. The amount field becomes read only and equals total.
   - A receipt scan (step 20) fills this tab.
2. Save: create_expense with p_split_type 'items', p_shares from splitItems (every person with a share),
   p_items: [{ name, amount_paise, user_ids: [...] }], p_items_extra_paise, and p_receipt_path when scanned.
   Errors: items_do_not_add_up, item_needs_people, items_required, pro_required.
3. Edit: update_expense with the same item fields (the receipt path stays).
4. app/bill/[id].tsx: for an items bill, list each item with its people; if receipt_path is set, show the
   photo via supabase.storage.from('receipts').createSignedUrl(path, 600), tap to view full size.

Do NOT build yet: monthly bills, reminders, charts.
```

**Acceptance checks**

- [ ] Pizza ₹600 (Asha, Ravi), Coke ₹100 (Ravi), tax ₹70: shares follow the money doc's splitItems rules and add up to ₹770.
- [ ] Save is blocked while any item has no people.
- [ ] A scanned receipt fills the items, and bill details show the receipt photo.
- [ ] A Free account cannot open the Items tab; a forced RPC call fails with `pro_required`.
- [ ] Editing an items bill keeps its items and receipt.

### Step 22: monthly bills (pg\_cron)

Paste with this step: **Hisaab: database schema and security rules** (recurring\_bills, create\_recurring\_bill, set\_recurring\_bill\_active, delete\_recurring\_bill, run\_recurring\_bills, the cron job), **Hisaab: design and UX spec** (monthly bills screen), **Hisaab: product requirements (PRD)** (monthly bills).

```text
STEP 22: monthly bills. Follow the Project rules block.
The database job is already scheduled by migration 005 (job hisaab-recurring-bills, runs
run_recurring_bills() daily). This step builds the app screens.

1. app/recurring/[roomId].tsx, styles/recurring.ts (opened from RoomInfoSheet "Monthly bills", Pro only)
   - List: .from('recurring_bills').select('*, recurring_bill_people(user_id, share_paise)')
     .eq('room_id', roomId). Each row: title, amount, "Every month on the 5th", next date (next_run_on),
     an Active switch, and the paused_reason text (pro_ended / member_left / room_archived wording from the
     design Doc).
   - Create form: title, amount, paid by, split Equal (pick people) or Exact (₹ per person, must add up via
     checkExact), day of month 1-28 (explain: "29-31 aren't allowed so every month works"), category
     (default rent).
     supabase.rpc('create_recurring_bill', { p_room_id, p_title, p_amount_paise, p_paid_by, p_split_type,
       p_people: [{ user_id, share_paise }], p_day_of_month, p_category })   // share_paise only for exact
   - Pause / resume: supabase.rpc('set_recurring_bill_active', { p_bill_id, p_active }).
   - Delete: confirm -> supabase.rpc('delete_recurring_bill', { p_bill_id }) (past bills stay).
   - Only the creator sees the switch and Delete (not_creator).
2. Bills made by the job show in chat as normal bill cards; BillCard adds a small "Monthly" tag when
   recurring_bill_id is set.
3. Tell me how to test the job by hand in the SQL Editor: set a bill's next_run_on to today, then run
   select public.run_recurring_bills();  twice, to see it makes no duplicate. Then
   select jobname, schedule from cron.job;  and compare the schedule with the schema Doc.

Do NOT build yet: reminders, charts.
```

**Acceptance checks**

- [ ] Create "Rent ₹24,000 on the 1st" split equally by 3; it shows the next date.
- [ ] Running `run_recurring_bills()` by hand makes one bill card in chat; running it again makes nothing new.
- [ ] Pausing stops the next run; resuming works only while Pro.
- [ ] `select jobname, schedule from cron.job` shows `hisaab-recurring-bills` with the schedule the schema doc gives.
- [ ] When someone in an exact-split monthly bill leaves the room, the next run pauses the bill with a system message.

### Step 23: auto reminders (Vercel Cron)

Paste with this step: **Hisaab: system architecture** (/api/cron/reminders, vercel.json crons, CRON\_SECRET), **Hisaab: money rules and settle-up algorithm** (settleUp), **Hisaab: database schema and security rules** (reminder\_log, profiles auto\_remind and remind\_every\_days).

```text
STEP 23: auto reminders. Follow the Project rules block.

1. vercel.json: add  "crons": [ { "path": "/api/cron/reminders", "schedule": "30 3 * * *" } ]
   (03:30 UTC = 09:00 IST). When the CRON_SECRET env var is set, Vercel sends
   Authorization: Bearer <CRON_SECRET> automatically. Add CRON_SECRET (a long random string) to Vercel env.

2. api/cron/reminders.ts (GET)
   - Reject unless Authorization === `Bearer ${process.env.CRON_SECRET}` (timing-safe) -> 401.
   - Service-role client. Pro users (is_pro) whose profiles.auto_remind = true.
   - For each such user, for each room they are in that is not archived:
     * read room_balances for the room; plan = settleUp(nets) from /lib/money.ts.
     * for each transfer where to = this Pro user and amountPaise >= 100 (₹1):
       skip if reminder_log has a row for (room_id, from_user = the Pro user, to_user = the debtor) within the
       Pro user's remind_every_days (3 or 7);
       otherwise send ONE Expo push to the debtor's tokens: title "<emoji> <room name>", body
       "Friendly reminder from Asha: you owe ₹300" (formatINR), data { roomId, screen: 'balances' },
       and insert reminder_log { room_id, from_user, to_user, amount_paise }.
   - Delete DeviceNotRegistered tokens. Return 200 { ok: true, sent: n }. Keep the run under 60 s.

3. app/settings.tsx, Pro section: "Auto reminders" switch (profiles.auto_remind) and "Remind every" 3 or 7
   days (profiles.remind_every_days). Free users see it locked (upsell 'auto_remind').

4. A notification with screen 'balances' opens /balances/[roomId] when tapped.

Do NOT build yet: charts and export.
```

**Acceptance checks**

- [ ] `/api/cron/reminders` without the secret returns 401.
- [ ] With the secret (curl with `Authorization: Bearer <CRON_SECRET>`), the debtor's Android phone gets "Friendly reminder from Asha: you owe ₹300".
- [ ] Calling it again the same day sends nothing new.
- [ ] Debts under ₹1 never get a reminder.
- [ ] Turning Auto reminders off stops them; Free users never send them.
- [ ] Vercel > hisaab-app > Settings > Cron Jobs lists the job at 03:30 UTC.

### Step 24: spending charts and PDF/CSV export

Paste with this step: **Hisaab: database schema and security rules** (get\_spending\_summary, get\_room\_export), **Hisaab: design and UX spec** (spending screen, export), **Hisaab: money rules and settle-up algorithm** (formatINR).

```text
STEP 24: spending charts and export. Follow the Project rules block.

Install: npx expo install react-native-svg expo-print expo-sharing expo-file-system

1. app/spending.tsx, styles/spending.ts (Pro only; Free -> upsell 'charts')
   - Range: This month, Last 3 months, Last 12 months (at most 366 days), and a room filter (All rooms or
     one room).
   - supabase.rpc('get_spending_summary', { p_from, p_to, p_room_id }) -> rows
     { month, category, my_share_paise, bills }.
   - Chart 1: bars by month (my share), drawn with react-native-svg (no chart library), labels like "Dec".
   - Chart 2: categories as horizontal bars with the category colour and the ₹ amount, largest first.
   - Totals: "You spent ₹12,450 across 38 bills". Empty state from the design Doc.
   - Amounts via formatINR. bad_date_range wording.

2. Export (RoomInfoSheet "Export", and a button on the spending screen when one room is picked; Pro only)
   - supabase.rpc('get_room_export', { p_room_id }) -> rows { kind, happened_on, title, category,
     amount_paise, paid_by_name, to_name, my_share_paise, status, created_at }.
   - CSV: a header row, one row per line, amounts in rupees with 2 decimals made from paise with integer
     maths (no floats), fields with commas or quotes quoted. Native: write hisaab-<room>-<date>.csv to the
     cache folder with expo-file-system and share with expo-sharing. Web: Blob + a temporary <a download>.
   - PDF: simple HTML (room name, date range, table, totals, settle-up plan at the end) ->
     Print.printToFileAsync({ html }) then share. Web: Print.printAsync({ html }) opens the print dialog.

Do NOT add any new tables or RPCs. This is the last step.
```

**Acceptance checks**

- [ ] December's total on the spending screen equals the sum of your shares in December's bills.
- [ ] Category bars add up to the total.
- [ ] The CSV opens in Google Sheets with correct ₹ amounts, and titles with commas don't break rows.
- [ ] The PDF shares from the Android APK and prints from the iPhone web app.
- [ ] Free accounts get the upsell; a forced RPC call fails with `pro_required`.
- [ ] Exporting a room you are not in fails with `not_a_member`.

## All steps at a glance

| Phase | Step | What you get | Migration | Size |
| --- | --- | --- | --- | --- |
| 1 | 1 Project setup, Clerk + Supabase wiring | App runs in Expo Go, database ready | 001 | Medium |
| 1 | 2 Login and onboarding | Google and email login, UPI ID saved |  | Medium |
| 1 | 3 Rooms, create, invite, join | Rooms list, invite code and link, join screen |  | Medium |
| 1 | 4 Live room chat | Real-time chat in each room |  | Medium |
| 1 | 5 First APK, iPhone web app, download site | Installable app on both phones, join.html |  | Large |
| 2 | 6 Bill form (equal, exact, percent) | Add bills with three split types | 002 | Large |
| 2 | 7 Bill cards in chat | Bills show live in chat with your share |  | Small |
| 2 | 8 Bill details, edit, delete | Full split view; the creator can edit or delete |  | Medium |
| 2 | 9 Balances and settle-up plan | Who owes whom, fewest transfers |  | Medium |
| 3 | 10 Pay screen | UPI link, app buttons, QR, Copy UPI ID | 003 | Large |
| 3 | 11 Payment check sheet | "Did your payment go through?" records a pending payment |  | Small |
| 3 | 12 Confirm, reject, cancel | Receiver confirms, payer cancels, balances update |  | Medium |
| 3 | 13 Cash and settled states | Cash recorded by the receiver, "All settled" everywhere |  | Small |
| 4 | 14 Room info sheet | Rename, new code, remove, leave, archive | 004 | Medium |
| 4 | 15 Push notifications | Android push for new messages, first /api code |  | Large |
| 4 | 16 Settings and delete account | Edit profile, delete account via /api |  | Medium |
| 4 | 17 Update banner | Old APKs see "new version ready" |  | Small |
| 5 | 18 Plan page + Razorpay | ₹10/month Pro: subscribe, cancel, webhook | 005 (pg\_cron first) | Large |
| 5 | 19 Room limit removal | Upsell at 3 rooms, unlimited for Pro |  | Small |
| 5 | 20 Receipt scan | Photo to items with Gemini |  | Large |
| 5 | 21 Item split | Split by items with tax or discount |  | Medium |
| 5 | 22 Monthly bills | Rent and other bills added each month by themselves |  | Medium |
| 5 | 23 Auto reminders | Daily push reminders to people who owe a Pro user |  | Medium |
| 5 | 24 Charts and export | Spending charts, CSV and PDF |  | Medium |

## Release routine for each new APK

Do this every time friends should get a new Android build (for example after step 15, after step 17, and at the end of each phase).

1. In `app.json`, raise `android.versionCode` by 1 (it must always go up, or Android refuses the update) and set `version` (for example `1.1.0`).
2. Commit the change.
3. Run `eas build -p android --profile preview` and wait. Download the `.apk`.
4. Install it on your own Android phone first and rerun the acceptance checks of the steps it includes.
5. On GitHub, create a release named after the version (for example `v1.1.0`) and upload the file as `hisaab-1.1.0.apk`.
6. Update `site/latest.json`: `versionCode`, `versionName`, `apk_url` (the new release asset link) and one line of `notes`. Commit and push; Vercel redeploys `hisaab-site`.
7. If the APK link the app falls back to has changed, update `EXPO_PUBLIC_APK_URL` in `.env`, the EAS preview environment and the `hisaab-app` Vercel env, then redeploy `hisaab-app`. The site and the update banner read `latest.json`, so most releases need only step 6.
8. Open the old APK on a friend's phone: the update banner (from step 17) should show the new version.

The iPhone web app updates itself: every push to GitHub redeploys `hisaab-app`. Ask iPhone friends to close and reopen the Home Screen app.

## When a step breaks

1. Don't move to the next step. Fix the current one first.
2. Copy the exact error: the red screen text in Expo Go, the Metro terminal output, the EAS build log, or the Vercel function log (Vercel > hisaab-app > Logs).
3. Paste it back to the assistant in the same chat, with the step number and the step's acceptance checks, the failing ones marked. Use this:

```text
Step <N> is broken. Do not start new features.
Failing acceptance checks:
- [ ] <copy the failing check>
What I did: <tap by tap>
What I expected / what happened: <...>
Error (exact text):
<paste>
Files involved: <paths>
Fix only what is needed, give me complete changed files, and tell me how to re-test.
```

4. Database errors: Supabase returns the code in the error message (for example `shares_do_not_add_up` or `not_owner`). Look it up in the error codes table in **Hisaab: database schema and security rules**. If the code is there, the database is doing its job and the app is sending the wrong thing or showing the wrong wording. Never "fix" it by loosening the SQL.
5. RLS errors (`new row violates row-level security policy`, `permission denied`, or a query that comes back empty when it shouldn't): check, in order, that you are signed in; that the Clerk Supabase integration and Supabase third-party auth are both on; that `requesting_user_id()` returns your Clerk id (starts with `user_`) for the signed-in app; that the user is a member of the room; and that the write uses the RPC the schema doc names (only chat text and your own profile are direct writes).
6. A migration fails: make sure the earlier ones ran in order (001 before 002 and so on) and that you pasted the file exactly from the schema doc. If Postgres says `invalid repetition count`, the UPI regex was changed to `{2,256}`; use the schema doc's version. For 005, pg\_cron must be enabled first.
7. Realtime not updating: check the table is in the `supabase_realtime` publication (Database > Publications), the filter is `room_id=eq.<id>`, and the client sends the Clerk token to realtime.
8. `/api` errors: every response uses `{ "error": { "code": "...", "message": "..." } }`. A 401 means a missing or expired Clerk token or a wrong secret header; a 500 means read the Vercel function log.
9. To check the database rules end to end, run the test script from the schema doc (`supabase/tests/test_rls.sql`, 51 checks) on a throwaway local database after all five migrations, never on the live project.
10. If the assistant goes in circles after two tries, start a new chat: paste the Project rules block, the step's Docs, the step prompt, and then the error.
