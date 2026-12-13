# Hisaab: start here

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

This is the front page of the Hisaab doc set. It lists every doc and what it is for, says which doc wins when two disagree, explains the words the docs use, and lists the few open points you should know before building. Hisaab is a bill-splitting app for you and your friends: rooms with live chat, bills split in paise, payments through your own UPI app, and a ₹10 Pro plan built last.

## The docs

| Doc | What it's for | Open it when |
| --- | --- | --- |
| [Hisaab: product requirements (PRD)](https://claude.ai/artifact/XBhk4CWvXj2BWDfJ6aZLKB) | Every feature (F-01 to F-22), user stories, business rules, edge cases | You need to know what the app should do |
| [Hisaab: design and UX spec](https://claude.ai/artifact/1HcQH6uziUh4KpTgNMRGRT) | Colours, type, components, every screen, flows, copy, accessibility, download site | You build any screen |
| [Hisaab: system architecture](https://claude.ai/artifact/KG9cZEUXC5uygeF1BnCaHk) | How the parts fit, repo layout, env vars, data flows, deployment | You set up the project or wire two parts together |
| [Hisaab: database schema and security rules](https://claude.ai/artifact/4pHYhmSZtKnhk9GZBh1hms) | Tables, RLS, RPC functions, error codes, migrations 001 to 005, test script | You touch the database |
| [Hisaab: API and server functions](https://claude.ai/artifact/RDyXkHMGKUSFFb6X9do4ye) | Every `/api` endpoint and every RPC call with request and response shapes | You call the server or a database function |
| [Hisaab: money rules and settle-up algorithm](https://claude.ai/artifact/CPu95cmxNqmQoqGLLoHac1) | Paise, splits, leftover paise, settle-up, `/lib/money.ts` code | You touch any money maths |
| [Hisaab: security and privacy](https://claude.ai/artifact/TFD6sj1aTx7KqySYS6e3ex) | Threats, keys, RLS rules, webhook checks, personal data, checklists | Before each release, and when adding secrets |
| [Hisaab: testing and QA plan](https://claude.ai/artifact/WQXhVHSoEr6hUAZfGKNTfi) | Unit, database and API tests, device matrix, manual scripts per phase | After each build step |
| [Hisaab: build roadmap](https://claude.ai/artifact/72gt5oCfQxEecpi5nQ2HfD) | 5 phases, 24 steps, a ready-to-paste prompt and checks for each step | Every time you start the next step |

The older [Hisaab: research and build plan](https://claude.ai/artifact/2uFX5ewwSKXtSCrwAQiDor) is the background research. For building, use the build roadmap instead.

## How to build with these docs

1. Open the build roadmap and paste its Project rules block into a new Gemini chat once.
2. Take one step at a time. Paste the step's prompt plus the docs its "Paste with this step" list names.
3. Test on your phone with the step's acceptance checks, and the matching script in the testing plan.
4. Only move on when every check passes. If something breaks, paste the error and the step's checks back to Gemini.

## Which doc wins

When two docs disagree, go by this order:

1. **Database schema doc** for table names, columns, limits, error codes and the migration SQL. It is the tested source.
2. **Money rules doc** for any maths on money.
3. **API doc** for `/api` endpoints, their request and response shapes, and `/api` error codes.
4. **PRD** for how a feature behaves.
5. **Design doc** for screens and the exact words shown.
6. **Architecture doc** for where code lives and how parts connect.

## Rules that never change

- Money is always whole paise (integers). ₹450 is stored as `45000`.
- The app writes through RPC functions only. Two exceptions, both checked by RLS: plain text chat messages, and your own profile row.
- Every table has RLS, and the user id is `requesting_user_id()` (Clerk's id from the token), never `auth.uid()`.
- Secret keys live only in Vercel environment variables. The app only has `EXPO_PUBLIC_` values.
- Hisaab never moves money between friends. The UPI app does, and the receiver confirms it.
- Never paste a real key into Gemini or into these docs.

## Glossary

| Word | Meaning |
| --- | --- |
| Room | A group of friends with its own chat, bills and balances |
| Owner | The person who made the room, or got the role when the owner left. Can rename, make a new code, remove people and archive |
| Invite code | 6 letters and numbers (no 0, O, 1 or I) that let someone join a room |
| Invite link | `https://SITE_URL/join.html?code=AB12CD`, opens the app or the web app on the join screen |
| Active room | A room that is not archived. Free accounts can be in 3 at a time |
| Archived room | A room the owner closed. It can be read but takes no new bills or payments |
| Bill (expense) | Money one person paid for the group, split into shares |
| Share | The part of a bill one person owes |
| Split type | How a bill is shared: equal, exact amounts, percent, or items (Pro) |
| Item split | Each item on a receipt is shared by the people who had it; tax and service are spread in proportion (Pro) |
| Leftover paise | The 1 or 2 paise that don't divide evenly. They go to members in a fixed order by user id |
| Net | What you are owed (positive) or owe (negative) in a room, across all bills and confirmed payments |
| Settled | Your net is under ₹1 either way |
| Settle-up plan | The shortest list of "who pays whom" that makes everyone settled, worked out on the phone |
| Payment | A record that someone paid a friend. UPI payments start pending |
| Pending | The payer says they paid; the receiver hasn't confirmed yet. Doesn't count in balances |
| Confirmed | The receiver says the money arrived. Counts in balances |
| Cash received | A payment the receiver records themselves. Counts at once |
| UPI ID | A payment address like `riya@okaxis`, entered at onboarding |
| UPI link | `upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...`, opens the payer's UPI app with the details filled in |
| Monthly bill (recurring) | A bill that adds itself on the same day each month (Pro) |
| Auto reminder | A push to people who owe a Pro user, every 3 or 7 days (Pro) |
| Pro | The ₹10 a month plan through Razorpay |
| RPC | A Postgres function the app calls with `supabase.rpc(...)` |
| RLS | Row-level security: database rules that decide which rows each user can see or change |
| Service role | The Supabase key that skips RLS. Used only inside `/api` |
| Migration | A numbered SQL file (001 to 005) run in order to build the database |
| APK | The Android app file friends download and install |
| iPhone web app | The web build opened in Safari and added to the Home Screen |
| Expo Go | The app used to test on your phone while building |
| EAS | Expo's build service that makes the APK |
| `latest.json` | A file on the download site saying which app version is newest |
| Webhook | A web address another service calls when something happens (Razorpay payments, new chat rows) |
| `client_request_id` | A random id the app sends with a write so a retry never saves twice |

## Open points to know before building

- **The older plan doc's phase 1 prompt 1 has a database bug.** Its UPI check `{2,256}` fails in Postgres, which can't count past 255. The build roadmap's step 1 and the schema doc's migration 001 use the fixed check. Use those.
- **Monthly bills run at 06:30 India time.** Migration 005 schedules the job with `'0 1 * * *'`. The architecture doc now says the same.
- **Settings screen.** The roadmap adds `app/settings.tsx` for profile editing, auto reminder settings and delete account. The design doc shows Settings as a sheet. Either works; pick one when you reach that step.
- **Recurring bill pause and delete.** The API doc notes that `set_recurring_bill_active` and `delete_recurring_bill` should also check that the caller is signed in. Add that check in a migration 006 when you build phase 5.
- **Deleting an account with Pro.** The API and security docs cancel any live Razorpay subscription during account delete, so a deleted account is never charged again.
- **`/api` error codes.** The API doc's names are the ones to use. Add matching sentences to `/lib/errors.ts` as you build each endpoint.
- **Push notifications on Android** need a Firebase project and its key uploaded with `eas credentials`. The roadmap covers it at the push step.
