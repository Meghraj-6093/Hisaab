# Hisaab: database schema and security rules

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

Hisaab's whole database is five SQL migrations for Supabase Postgres, run in order as each build phase starts. Every rule that protects money or privacy lives here, so the app can be buggy without letting anyone see another room or save a bill that doesn't add up. All five migrations and the 51-check test script below were run on Postgres 16 and pass.

## How to apply the migrations

Run each migration once, in this order, in the Supabase dashboard under SQL Editor (or save them as files in `/supabase/migrations` and run `supabase db push`). Never edit a migration that has already run; fix things in a new file such as `006_fix_x.sql`.

| File | Run it when | What it adds |
| --- | --- | --- |
| `001_phase1.sql` | Phase 1, step 1 | Profiles, rooms, members, chat, invite codes, `create_room`, `join_room`, `room_preview` |
| `002_bills.sql` | Phase 2, first step | Bills, shares, bill items, `create_expense`, `update_expense`, `delete_expense`, `room_balances`, `my_rooms`, `room_people` |
| `003_payments.sql` | Phase 3, first step | Payments, `record_payment`, `confirm_payment`, `cancel_payment`, `record_cash_received`, balances that count payments |
| `004_phase4.sql` | Phase 4, first step | Rename room, new invite code, remove member, leave, archive, delete account, push tokens, join and chat limits |
| `005_pro.sql` | Phase 5, first step | Pro plan, 3-room Free limit, receipts storage, recurring bills, auto-reminder settings, charts, export |

### One-time Supabase setup

1. **Clerk login:** in Supabase go to Authentication, then Sign In / Providers, then Third-Party Auth, and add Clerk with your Clerk domain. In the Clerk dashboard turn on the Supabase integration. Supabase then accepts Clerk session tokens, and `auth.jwt()->>'sub'` is the Clerk user id (for example `user_2abc...`).
2. **pgcrypto:** it is already on in Supabase, inside the `extensions` schema. That is why invite codes call `extensions.gen_random_bytes(...)`; the functions use an empty `search_path`, so the schema name must be written out.
3. **Realtime:** the migrations add `messages`, `expenses` and `payments` to the `supabase_realtime` publication. Nothing else to switch on.
4. **pg\_cron (phase 5):** in Database, then Extensions, turn on `pg_cron` before running `005_pro.sql`. It schedules the daily recurring-bill job at 01:00 UTC (06:30 India time).
5. **Storage (phase 5):** `005_pro.sql` creates the private `receipts` bucket (images up to 5 MB) and its access rules. Nothing to click.
6. **Push webhook (phase 4):** in Database, then Webhooks, create a webhook on `public.messages` for Insert that sends a POST to `https://WEBAPP_URL/api/hooks/message` with the header `x-hisaab-hook-secret: HOOK_SECRET_PLACEHOLDER`. Put the real secret only in Vercel's environment variables and in this webhook form, never in code or chat.

### A fix to the plan's phase 1 prompt

The phase 1 prompt in "Hisaab: research and build plan" asks for the UPI check `^[a-z0-9.\-_]{2,256}@[a-z]{2,64}$`. Postgres refuses that pattern with "invalid repetition count" because its regex can't count past 255. Migration 001 below keeps the same rule a different way: `{2,}` in the pattern plus a length check on the part before the @. If 001 already failed for you on that line, run the version below instead. The app's TypeScript check in `/lib/money.ts` can keep `{2,256}`; JavaScript allows it.

## Rules every table follows

- **User ids are text.** Clerk ids look like `user_2abc...`, so every user column is `text`, never `uuid`. The current user is always `public.requesting_user_id()`, which reads `auth.jwt()->>'sub'`. Never use `auth.uid()`; it doesn't work with Clerk ids.
- **Money is whole paise in `bigint`.** ₹420.50 is stored as `42050`. No `numeric`, no `float`, no rupee columns. The app converts with `/lib/money.ts` (see "Hisaab: money rules and settle-up algorithm").
- **Row Level Security (RLS) is on for every table.** With no matching policy, a query sees nothing. A person only sees rooms they are in, and only sees profiles of people who share a room with them.
- **The app reads tables directly but writes through functions.** Apart from your own profile and sending a chat text, every change goes through a database function (an RPC, called with `supabase.rpc('name', {...})`). Direct inserts, updates and deletes on rooms, members, bills and payments are revoked. Each function checks membership, totals and limits, writes the rows and posts the chat message in one transaction, so a half-saved bill can't happen.
- **How the functions are written.** Every function uses `set search_path = ''` and writes every name in full (`public.rooms`, `extensions.gen_random_bytes`). Functions that must see past RLS use `security definer`. Helpers the app must never call directly have `execute` revoked from `anon` and `authenticated`.
- **Safe retries.** `create_expense`, `record_payment` and `record_cash_received` take an optional `p_client_request_id` (a UUID the app makes once per tap with `crypto.randomUUID()`). Calling again with the same id returns the first result, so a slow network can't create two bills.
- **Dates.** Timestamps are `timestamptz` in UTC. A bill's `spent_on` date and every "today" rule use India time, `now() at time zone 'Asia/Kolkata'`.
- **Soft delete.** Deleting a bill sets `deleted_at`; it stays for history and drops out of balances. Deleting an account blanks the name and UPI ID and sets `profiles.deleted_at`, so old bills still read "Deleted user".
- **Settled means under ₹1.** Leaving a room, removing a member, archiving and deleting an account are blocked while anyone involved has a net of 100 paise or more either way.
- **Errors.** Functions raise short snake\_case messages such as `room_limit_reached`. The app matches on the message text and shows the words in the error table below.

## Tables

Sixteen tables in `public`, plus the `receipts` bucket in Storage. "Members" means current members of that room. Exact columns and checks are in the migration SQL further down.

| Table | From | Holds | Main columns | Who can read | How rows change |
| --- | --- | --- | --- | --- | --- |
| `profiles` | 001 | One row per person | `id` (Clerk id), `display_name` (1–40), `upi_id` (lower-case name@handle), `upi_name` (1–60), `deleted_at`; from 005 `auto_remind`, `remind_every_days` (3 or 7) | You, and people who share a room with you | You insert your own row at onboarding and may update only the name, UPI and reminder columns |
| `rooms` | 001 | A group, like "Goa trip" | `name` (1–40), `emoji`, `invite_code` (6 characters, no 0, O, 1 or I), `created_by`, `archived_at` (002) | Members | `create_room`, `update_room`, `rotate_invite_code`, `archive_room` |
| `room_members` | 001 | Who is in which room | `room_id`, `user_id`, `role` (owner or member), `joined_at` | Members | `create_room`, `join_room`, `leave_room`, `remove_member` |
| `messages` | 001 | The room chat, including bill, payment and system lines | `id` (number), `room_id`, `sender_id` (empty for messages Hisaab posts), `kind` (text, expense, payment, system), `body` (1–2,000), `expense_id`, `payment_id` | Members | Members insert `text` messages directly (30 a minute at most); functions add the rest |
| `expenses` | 002 | A bill | `paid_by`, `title` (1–80), `amount_paise` (₹0.01 to ₹10,00,000), `split_type` (equal, exact, percent, items), `category`, `spent_on`, `note`, `items_extra_paise`, `receipt_path`, `recurring_bill_id`, `client_request_id`, `created_by`, `deleted_at` | Members | `create_expense`, `update_expense`, `delete_expense` (creator only) |
| `expense_shares` | 002 | Each person's part of a bill | `expense_id`, `user_id`, `share_paise`, `percent_bp` (percent × 100, only for percent split) | Members | Written with the bill |
| `expense_items` | 002 | Lines on an item-split bill (Pro) | `expense_id`, `position`, `name`, `amount_paise` | Members | Written with the bill |
| `expense_item_people` | 002 | Who had each item | `item_id`, `user_id` | Members | Written with the bill |
| `payments` | 003 | Money sent to settle up | `from_user`, `to_user`, `amount_paise` (UPI ₹1 to ₹1,00,000; cash ₹1 to ₹10,00,000), `to_upi_id` and `to_upi_name` (copied when paying), `method` (upi or cash), `status` (pending, confirmed, rejected, cancelled), `note`, `decided_at` | Members | `record_payment`, `confirm_payment`, `cancel_payment`, `record_cash_received` |
| `push_tokens` | 004 | Expo push token for each phone | `token`, `user_id`, `platform`, `updated_at` | You | `save_push_token`; you may delete your own |
| `join_attempts` | 004 | Room-code tries, for the 20-an-hour limit | `user_id`, `created_at` | Nobody | Written inside `room_preview` and `join_room` |
| `subscriptions` | 005 | Pro status from Razorpay | `user_id`, `status`, `razorpay_subscription_id`, `pro_until`, `cancel_at_period_end` | You | Only the Razorpay webhook, with the service role key |
| `webhook_events` | 005 | Razorpay events already handled | `event_id`, `event`, `payload` | Nobody | Only the webhook |
| `receipt_scans` | 005 | Receipt scans, for the 30-a-day limit | `user_id`, `room_id`, `ok` | Nobody | Only `/api/receipt/scan` |
| `reminder_log` | 005 | Auto reminders sent, for the once-in-3-days limit | `room_id`, `from_user`, `to_user`, `amount_paise`, `sent_at` | Nobody | Only `/api/cron/reminders` |
| `recurring_bills` | 005 | Monthly bills such as rent or Wi-Fi (Pro) | `title`, `amount_paise`, `paid_by`, `split_type` (equal or exact), `category`, `day_of_month` (1–28), `next_run_on`, `active`, `paused_reason`, `created_by` | Members | `create_recurring_bill`, `set_recurring_bill_active`, `delete_recurring_bill`; the daily job adds the bills |
| `recurring_bill_people` | 005 | Who shares a monthly bill | `bill_id`, `user_id`, `share_paise` (empty for equal) | Members | Written with the monthly bill |

**View `room_balances`** (002, extended in 003) gives one row per person per room: `paid_paise`, `share_paise`, `sent_paise`, `received_paise` and `net_paise`. Net = paid − share + sent − received, so a positive net means the room owes you. It counts bills that aren't deleted and payments that are `confirmed`, and it uses the caller's own read rules (`security_invoker`), so you only see rooms you're in. The rows of one room always add up to 0.

**Bucket `receipts`** (005) is private. Files go at `{room_id}/{uuid}.jpg` (or `.png`, `.webp`). Members of that room can read them; only a Pro member of that room can upload. The app shows them with a signed link that lasts 10 minutes (`createSignedUrl(path, 600)`).

**Categories** (`expenses.category`): food, travel, stay, rent, utilities, groceries, shopping, fun, other. The default is other.

## Database functions the app calls

Call each with `supabase.rpc('name', { p_x: ... })`. Every one needs a signed-in user and raises `not_signed_in` without one. Amounts are paise; ids are Clerk user ids or UUIDs.

| Function | From | Inputs | Returns | Rules and errors |
| --- | --- | --- | --- | --- |
| `create_room` | 001, 004 | `p_name`, `p_emoji` (default 💸) | the new `rooms` row | Needs a profile (`no_profile`). From 005, Free users with 3 active rooms get `room_limit_reached`. Posts "Asha created the room". |
| `room_preview` | 001, 004 | `p_code` | `name`, `emoji`, `member_count`, or no row | Spaces and lower case are fine. From 004 each call counts toward 20 tries an hour (`too_many_join_attempts`). |
| `join_room` | 001, 004 | `p_code` | room id | Joining twice returns the same id. Unknown code: 001 raises `room_not_found`; from 004 it returns null (so the try is still counted), and the app shows the same "no room" words for both. Room limit as `create_room`. |
| `my_rooms` | 002 | none | `room_id`, `name`, `emoji`, `role`, `member_count`, `last_message_at`, `my_net_paise`, `archived_at` | Your rooms, newest chat first. Feeds the Rooms screen. |
| `room_people` | 002 | `p_room_id` | `user_id`, `display_name`, `is_member`, `role`, `joined_at`, `upi_id`, `upi_name` | Everyone who ever took part, so old bills show names. UPI details only for current members. |
| `create_expense` | 002 | `p_room_id`, `p_title`, `p_amount_paise`, `p_paid_by`, `p_split_type`, `p_shares`, optional `p_category`, `p_spent_on`, `p_note`, `p_items`, `p_items_extra_paise`, `p_receipt_path`, `p_client_request_id` | expense id | The app works out the shares; the database checks them. `p_shares` = `[{"user_id":"user_a","share_paise":33334,"percent_bp":3333}]`. Errors: `shares_do_not_add_up`, `share_user_not_member`, `bad_share`, `all_shares_zero`, `duplicate_share_user`, `percent_not_100`, `payer_not_member`, `room_archived`, and for items `items_required`, `item_needs_people`, `items_do_not_add_up`. Item split and receipts need Pro from 005 (`pro_required`). Posts an expense message. |
| `update_expense` | 002 | `p_expense_id` plus the same fields (no receipt, no request id) | expense id | Only the person who added the bill (`not_creator`). Rewrites shares and items. Posts "Asha edited Villa". |
| `delete_expense` | 002 | `p_expense_id` | nothing | Creator only. Soft delete. Posts "Asha deleted Villa". |
| `record_payment` | 003 | `p_room_id`, `p_to_user`, `p_amount_paise`, `p_method` (upi or cash), optional `p_note`, `p_client_request_id` | payment id | Payer calls it after the UPI app returns or after handing cash. Starts as pending and doesn't change balances until confirmed. Copies the receiver's UPI ID and name. |
| `confirm_payment` | 003 | `p_payment_id`, `p_accepted` (true = got it, false = didn't) | new status | Receiver only (`not_receiver`). Calling again with the same answer is fine; changing a decided payment gives `payment_already_decided`. |
| `cancel_payment` | 003 | `p_payment_id` | nothing | Payer only (`not_payer`), while pending. |
| `record_cash_received` | 003 | `p_room_id`, `p_from_user`, `p_amount_paise`, optional `p_note`, `p_client_request_id` | payment id | Receiver records cash; confirmed at once. |
| `update_room` | 004 | `p_room_id`, `p_name`, `p_emoji` | nothing | Owner only (`not_owner`). |
| `rotate_invite_code` | 004 | `p_room_id` | new code | Owner only. The old code stops working. |
| `remove_member` | 004 | `p_room_id`, `p_user` | nothing | Owner only. Blocked if that person isn't settled (`member_not_settled`). Use `leave_room` for yourself (`use_leave_room`). |
| `leave_room` | 004 | `p_room_id` | nothing | Blocked while you're not settled (`not_settled`). An owner who leaves passes ownership to the earliest-joined member; the last person out archives the room. |
| `archive_room` | 004 | `p_room_id` | nothing | Owner only, everyone settled (`room_not_settled`). The room becomes read-only and stops counting toward the Free limit. |
| `delete_my_account` | 004 | none | nothing | Blocked while any room isn't settled. Leaves every room, deletes push tokens, blanks name and UPI. Then the app calls `/api/account/delete` to remove the Clerk login. |
| `save_push_token` | 004 | `p_token` (`ExponentPushToken[...]`), `p_platform` | nothing | One token per phone; a new sign-in on the same phone takes it over. |
| `my_plan` | 005 | none | `is_pro`, `pro_until`, `status`, `cancel_at_period_end`, `active_rooms`, `room_limit` (3, or null for Pro) | Drives the Pro badge and the room limit text. |
| `create_recurring_bill` | 005 | `p_room_id`, `p_title`, `p_amount_paise`, `p_paid_by`, `p_split_type` (equal or exact), `p_people`, `p_day_of_month` (1–28), `p_category` (default rent) | bill id | Pro only. `p_people` = `[{"user_id":"user_a"}]` for equal, with `share_paise` for exact. |
| `set_recurring_bill_active` | 005 | `p_bill_id`, `p_active` | nothing | Creator only; turning back on needs Pro. |
| `delete_recurring_bill` | 005 | `p_bill_id` | nothing | Creator only. Bills already added stay. |
| `get_spending_summary` | 005 | `p_from`, `p_to` (at most 366 days), optional `p_room_id` | `month`, `category`, `my_share_paise`, `bills` | Pro only. Your share, not the bill total. Feeds the charts. |
| `get_room_export` | 005 | `p_room_id` | one row per bill and payment | Pro only. Feeds the PDF and CSV export. |

**Not callable from the app:** `_create_expense_as`, `_write_expense_parts`, `is_pro`, `is_member_of`, `active_room_count`, `assert_room_slot`, `assert_feature`, `net_in_room`, `note_join_attempt`, `run_recurring_bills`, `gen_invite_code`, `display_name_of`. The helpers used inside read rules (`is_room_member`, `is_room_owner`, `shares_room_with`, `i_am_pro`, `requesting_user_id`) stay callable because Postgres checks rights on functions used in policies; they only answer about the caller.

**Run by the server, not the app:** pg\_cron runs `run_recurring_bills()` daily at 01:00 UTC. It adds each due bill once (a rerun the same day adds nothing), splits equal bills with the same leftover-paise rule as `splitEqual` in `/lib/money.ts`, and pauses a bill with a chat message when the creator's Pro has ended, someone in it left, or the room is archived.

## Error codes and what the app shows

The database error's `message` is the code in the first column. Keep the mapping in `/lib/errors.ts` as `dbErrorText(code)`. Any code not listed, a check-constraint error or a network error shows "Something went wrong. Please try again." and logs the code to the console.

| Code | When | What the app shows |
| --- | --- | --- |
| `not_signed_in` | No Clerk session | Sends the person to the login screen |
| `no_profile` | Onboarding not finished | Sends the person to onboarding |
| `room_not_found` (or null from `join_room`) | Wrong or old invite code | No room has that code. Check it with whoever invited you. |
| `too_many_join_attempts` | 20 code tries in an hour | Too many tries. Please wait an hour and try again. |
| `room_limit_reached` | Free user with 3 active rooms | You're in 3 rooms, the most on Free. Archive a settled room or get Pro for ₹10 a month. |
| `room_archived` | Writing in an archived room | This room is archived, so it's read-only. |
| `not_a_member` | Room you aren't in, or someone not in it | You're not in this room any more. |
| `not_owner` | Owner-only action | Only the room owner can do this. |
| `not_creator` | Editing someone else's bill or monthly bill | Only the person who added this can change it. |
| `payer_not_member` | "Paid by" person has left | That person isn't in the room any more. Pick someone else. |
| `shares_do_not_add_up` | Shares total differs from the bill | The shares don't add up to the bill amount. |
| `items_do_not_add_up` | Items plus tax or discount differ from the bill | The items and tax don't add up to the bill amount. |
| `percent_not_100` | Percentages don't total 100 | The percentages need to add up to 100%. |
| `all_shares_zero` | Every share is ₹0 | At least one person needs a share. |
| `bad_share`, `duplicate_share_user`, `share_user_not_member`, `shares_required`, `percent_required`, `items_required`, `item_needs_people` | App bug or stale screen | Something changed in this room. Please check the bill and save again. |
| `bad_receipt_path` | Receipt saved to the wrong folder | The receipt didn't upload properly. Please scan it again. |
| `member_left_bill` | Editing or deleting a bill changes a departed member's net | Someone on this bill left the room, so their share cannot change. |
| `pending_payment` | Leaving, removing a member, or deleting account with pending payment | Wait until pending payments in this room are confirmed or cancelled. |
| `overpay_former_member` | Payment to/from a former member exceeds what settles them to ₹0 | You can only pay enough to settle their balance to zero. |
| `scan_limit_reached` | Pro user hits 30 receipt scans in 24 hours | You have used today's 30 receipt scans. Try again tomorrow. |
| `pro_required` (detail names the feature) | Free user hits a Pro feature | That's a Pro feature. Get Pro for ₹10 a month. |
| `expense_not_found`, `payment_not_found`, `not_found` | Deleted meanwhile | This was deleted. |
| `not_receiver`, `not_payer` | Wrong person confirms or cancels | Only the person who got the money can confirm it. / Only the person who paid can cancel it. |
| `payment_already_decided` | Payment already confirmed or rejected | This payment was already marked. |
| `not_settled` | Leaving or deleting the account with money open | Settle up first. You owe or are owed ₹X in this room. (Read ₹X from `room_balances`.) |
| `member_not_settled` | Removing someone with money open | They still owe or are owed money here. Settle up first. |
| `room_not_settled` | Archiving with money open | Everyone needs to be settled before you archive. |
| `use_leave_room` | Owner tries to remove themself | Use Leave room instead. |
| `too_many_messages` | 30 texts in a minute | You're sending messages very fast. Please wait a moment. |
| `bad_push_token` | Bad token from Expo | Not shown; logged only. |
| `bad_date_range` | Chart range over a year | Pick a range of a year or less. |

Postgres also returns an `errcode`: `28000` for not signed in, `42501` for not allowed, `P0002` for not found and `P0001` for everything else. The app only needs the message.

## Migration 001: profiles, rooms, members, chat

Run at phase 1, step 1. This matches the phase 1 prompt, with the UPI check fixed so Postgres accepts it. The two direct-write policies marked "dropped in 004" let phase 1 work before the room-management functions exist.

```sql
-- 001_phase1.sql: profiles, rooms, members, chat. Matches phase 1 step 1.
-- Login is Clerk (Supabase third-party auth). auth.uid() does not work with Clerk ids; use requesting_user_id().

create or replace function public.requesting_user_id()
returns text language sql stable
set search_path = ''
as $$ select nullif(auth.jwt() ->> 'sub', '') $$;

-- PROFILES -------------------------------------------------------------
create table public.profiles (
  id           text primary key default public.requesting_user_id(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  upi_id       text not null check (upi_id = lower(upi_id) and upi_id ~ '^[a-z0-9._-]{2,}@[a-z]{2,64}$'
                    and char_length(split_part(upi_id, '@', 1)) <= 256),   -- Postgres regex can't count past 255
  upi_name     text not null check (char_length(btrim(upi_name)) between 1 and 60),
  created_at   timestamptz not null default now()
);

-- ROOMS ----------------------------------------------------------------
create table public.rooms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  emoji       text not null default '💸' check (char_length(emoji) between 1 and 8),
  invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_by  text not null references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table public.room_members (
  room_id   uuid not null references public.rooms(id) on delete cascade,
  user_id   text not null references public.profiles(id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user_idx on public.room_members (user_id);

-- MESSAGES -------------------------------------------------------------
create table public.messages (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.rooms(id) on delete cascade,
  sender_id  text references public.profiles(id),      -- null only for messages Hisaab itself posts by cron
  kind       text not null default 'text' check (kind in ('text', 'expense', 'payment', 'system')),
  body       text not null check (char_length(body) between 1 and 2000),
  expense_id uuid,                                      -- FK added in 002
  payment_id uuid,                                      -- FK added in 003
  created_at timestamptz not null default now()
);
create index messages_room_created_idx on public.messages (room_id, created_at desc);

-- HELPERS (security definer so policies don't recurse) -----------------
create or replace function public.is_room_member(room uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.room_members m
                 where m.room_id = room and m.user_id = public.requesting_user_id())
$$;

create or replace function public.is_room_owner(room uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.room_members m
                 where m.room_id = room and m.user_id = public.requesting_user_id() and m.role = 'owner')
$$;

create or replace function public.shares_room_with(other text)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.room_members a
                 join public.room_members b on b.room_id = a.room_id
                 where a.user_id = public.requesting_user_id() and b.user_id = other)
$$;

-- RLS ------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.rooms        enable row level security;
alter table public.room_members enable row level security;
alter table public.messages     enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = public.requesting_user_id() or public.shares_room_with(id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = public.requesting_user_id());
create policy profiles_update on public.profiles for update to authenticated
  using (id = public.requesting_user_id()) with check (id = public.requesting_user_id());

create policy rooms_select on public.rooms for select to authenticated
  using (public.is_room_member(id));
create policy rooms_update_owner on public.rooms for update to authenticated
  using (public.is_room_owner(id)) with check (public.is_room_owner(id));   -- dropped in 004 (RPC only)

create policy members_select on public.room_members for select to authenticated
  using (public.is_room_member(room_id));
create policy members_delete on public.room_members for delete to authenticated
  using (user_id = public.requesting_user_id() or public.is_room_owner(room_id));  -- dropped in 004 (RPC only)

create policy messages_select on public.messages for select to authenticated
  using (public.is_room_member(room_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_room_member(room_id)
              and sender_id = public.requesting_user_id()
              and kind = 'text' and expense_id is null and payment_id is null);

-- RPCs -----------------------------------------------------------------
create or replace function public.gen_invite_code()
returns text language plpgsql volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 chars, no 0 O 1 I
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.rooms where invite_code = code);
  end loop;
  return code;
end $$;

create or replace function public.create_room(p_name text, p_emoji text default '💸')
returns public.rooms language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  r public.rooms;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  insert into public.rooms (name, emoji, invite_code, created_by)
  values (btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💸'), public.gen_invite_code(), me)
  returning * into r;
  insert into public.room_members (room_id, user_id, role) values (r.id, me, 'owner');
  insert into public.messages (room_id, sender_id, kind, body)
  select r.id, me, 'system', p.display_name || ' created the room' from public.profiles p where p.id = me;
  return r;
end $$;

create or replace function public.join_room(p_code text)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  rid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  select id into rid from public.rooms where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if rid is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.room_members where room_id = rid and user_id = me) then
    return rid;
  end if;
  insert into public.room_members (room_id, user_id, role) values (rid, me, 'member');
  insert into public.messages (room_id, sender_id, kind, body)
  select rid, me, 'system', p.display_name || ' joined' from public.profiles p where p.id = me;
  return rid;
end $$;

create or replace function public.room_preview(p_code text)
returns table (name text, emoji text, member_count int)
language sql stable security definer
set search_path = ''
as $$
  select r.name, r.emoji, (select count(*)::int from public.room_members m where m.room_id = r.id)
  from public.rooms r
  where public.requesting_user_id() is not null
    and r.invite_code = upper(regexp_replace(p_code, '\s', '', 'g'))
$$;

alter publication supabase_realtime add table public.messages;
```

## Migration 002: bills, shares, items, balances

Run at the start of phase 2. It creates every bill table now, including the item tables the Pro item split uses later, so phase 5 needs no table changes for bills. `assert_feature` is an empty stand-in here; 005 replaces it with the real Pro check.

```sql
-- 002_bills.sql: bills, shares, bill items (the item-split screen is a Pro feature), balances, room people.

alter table public.rooms add column archived_at timestamptz;

create table public.expenses (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references public.rooms(id) on delete cascade,
  paid_by           text not null references public.profiles(id),
  title             text not null check (char_length(btrim(title)) between 1 and 80),
  amount_paise      bigint not null check (amount_paise between 1 and 100000000),
  split_type        text not null check (split_type in ('equal', 'exact', 'percent', 'items')),
  category          text not null default 'other'
                    check (category in ('food', 'travel', 'stay', 'rent', 'utilities', 'groceries', 'shopping', 'fun', 'other')),
  spent_on          date not null default ((now() at time zone 'Asia/Kolkata')::date),
  note              text check (note is null or char_length(note) <= 500),
  items_extra_paise bigint not null default 0,        -- tax/service (+) or discount (-) for split_type = 'items'
  receipt_path      text,                              -- storage path in bucket 'receipts' (phase 5)
  recurring_bill_id uuid,                              -- FK added in 005
  client_request_id uuid unique,                       -- set by the app to make retries safe
  created_by        text not null references public.profiles(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index expenses_room_idx on public.expenses (room_id, created_at desc) where deleted_at is null;

create table public.expense_shares (
  expense_id  uuid not null references public.expenses(id) on delete cascade,
  user_id     text not null references public.profiles(id),
  share_paise bigint not null check (share_paise >= 0),
  percent_bp  int check (percent_bp between 0 and 10000),  -- only for split_type = 'percent'
  primary key (expense_id, user_id)
);
create index expense_shares_user_idx on public.expense_shares (user_id);

create table public.expense_items (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.expenses(id) on delete cascade,
  position     int not null,
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  amount_paise bigint not null check (amount_paise between 1 and 100000000),
  unique (expense_id, position)
);

create table public.expense_item_people (
  item_id uuid not null references public.expense_items(id) on delete cascade,
  user_id text not null references public.profiles(id),
  primary key (item_id, user_id)
);

alter table public.messages
  add constraint messages_expense_fk foreign key (expense_id) references public.expenses(id) on delete set null;

alter table public.expenses            enable row level security;
alter table public.expense_shares      enable row level security;
alter table public.expense_items       enable row level security;
alter table public.expense_item_people enable row level security;

-- Read-only for members. All writes go through the RPCs below.
revoke insert, update, delete on public.expenses, public.expense_shares, public.expense_items, public.expense_item_people from anon, authenticated;
create policy expenses_select on public.expenses for select to authenticated
  using (public.is_room_member(room_id));
create policy expense_shares_select on public.expense_shares for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_room_member(e.room_id)));
create policy expense_items_select on public.expense_items for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_room_member(e.room_id)));
create policy expense_item_people_select on public.expense_item_people for select to authenticated
  using (exists (select 1 from public.expense_items i join public.expenses e on e.id = i.expense_id
                 where i.id = item_id and public.is_room_member(e.room_id)));

-- Feature gate. A no-op until 005 replaces it with the Pro check.
create or replace function public.assert_feature(p_user text, p_feature text)
returns void language plpgsql stable
set search_path = ''
as $$ begin return; end $$;

create or replace function public.is_member_of(p_room uuid, p_user text)
returns boolean language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.room_members where room_id = p_room and user_id = p_user) $$;

create or replace function public.display_name_of(p_user text)
returns text language sql stable security definer
set search_path = ''
as $$ select coalesce((select display_name from public.profiles where id = p_user), 'Someone') $$;

-- Validates input and writes shares and items for an expense. Raises on any problem.
create or replace function public._write_expense_parts(
  p_expense_id uuid, p_room_id uuid, p_amount_paise bigint, p_split_type text,
  p_shares jsonb, p_items jsonb, p_items_extra_paise bigint)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s jsonb; it jsonb; uid text; pos int := 0; item_id uuid;
  total bigint := 0; any_positive boolean := false; bp_total int := 0; items_total bigint := 0;
begin
  if p_shares is null or jsonb_typeof(p_shares) <> 'array' or jsonb_array_length(p_shares) = 0 then
    raise exception 'shares_required' using errcode = 'P0001';
  end if;
  if (select count(distinct x->>'user_id') from jsonb_array_elements(p_shares) x) <> jsonb_array_length(p_shares) then
    raise exception 'duplicate_share_user' using errcode = 'P0001';
  end if;

  for s in select * from jsonb_array_elements(p_shares) loop
    uid := s->>'user_id';
    if uid is null or not public.is_member_of(p_room_id, uid) then
      raise exception 'share_user_not_member' using errcode = 'P0001';
    end if;
    if (s->>'share_paise') is null or (s->>'share_paise')::bigint < 0 then
      raise exception 'bad_share' using errcode = 'P0001';
    end if;
    total := total + (s->>'share_paise')::bigint;
    any_positive := any_positive or (s->>'share_paise')::bigint > 0;
    if p_split_type = 'percent' then
      if (s->>'percent_bp') is null then raise exception 'percent_required' using errcode = 'P0001'; end if;
      bp_total := bp_total + (s->>'percent_bp')::int;
    end if;
    insert into public.expense_shares (expense_id, user_id, share_paise, percent_bp)
    values (p_expense_id, uid, (s->>'share_paise')::bigint,
            case when p_split_type = 'percent' then (s->>'percent_bp')::int end);
  end loop;

  if total <> p_amount_paise then raise exception 'shares_do_not_add_up' using errcode = 'P0001'; end if;
  if not any_positive then raise exception 'all_shares_zero' using errcode = 'P0001'; end if;
  if p_split_type = 'percent' and bp_total <> 10000 then
    raise exception 'percent_not_100' using errcode = 'P0001';
  end if;

  if p_split_type = 'items' then
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'items_required' using errcode = 'P0001';
    end if;
    for it in select * from jsonb_array_elements(p_items) loop
      pos := pos + 1;
      insert into public.expense_items (expense_id, position, name, amount_paise)
      values (p_expense_id, pos, btrim(it->>'name'), (it->>'amount_paise')::bigint)
      returning id into item_id;
      items_total := items_total + (it->>'amount_paise')::bigint;
      if jsonb_array_length(coalesce(it->'user_ids', '[]'::jsonb)) = 0 then
        raise exception 'item_needs_people' using errcode = 'P0001';
      end if;
      for uid in select jsonb_array_elements_text(it->'user_ids') loop
        if not public.is_member_of(p_room_id, uid) then
          raise exception 'share_user_not_member' using errcode = 'P0001';
        end if;
        insert into public.expense_item_people (item_id, user_id) values (item_id, uid);
      end loop;
    end loop;
    if items_total + coalesce(p_items_extra_paise, 0) <> p_amount_paise then
      raise exception 'items_do_not_add_up' using errcode = 'P0001';
    end if;
  end if;
end $$;

-- Shared by create_expense (signed-in user) and run_recurring_bills (cron, in 005).
create or replace function public._create_expense_as(
  p_actor text, p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text,
  p_shares jsonb, p_category text, p_spent_on date, p_note text,
  p_items jsonb, p_items_extra_paise bigint, p_receipt_path text, p_client_request_id uuid,
  p_recurring_bill_id uuid)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  eid uuid;
begin
  if p_client_request_id is not null then
    select id into eid from public.expenses where client_request_id = p_client_request_id and created_by = p_actor;
    if eid is not null then return eid; end if;
  end if;
  if not public.is_member_of(p_room_id, p_actor) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  if not public.is_member_of(p_room_id, p_paid_by) then raise exception 'payer_not_member' using errcode = 'P0001'; end if;
  if p_split_type = 'items' then perform public.assert_feature(p_actor, 'item_split'); end if;
  if p_receipt_path is not null then perform public.assert_feature(p_actor, 'receipt_scan'); end if;
  if p_receipt_path is not null and p_receipt_path !~ ('^' || p_room_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'bad_receipt_path' using errcode = 'P0001';
  end if;

  insert into public.expenses (room_id, paid_by, title, amount_paise, split_type, category, spent_on, note,
                               items_extra_paise, receipt_path, recurring_bill_id, client_request_id, created_by)
  values (p_room_id, p_paid_by, btrim(p_title), p_amount_paise, p_split_type, coalesce(p_category, 'other'),
          coalesce(p_spent_on, (now() at time zone 'Asia/Kolkata')::date), nullif(btrim(p_note), ''),
          case when p_split_type = 'items' then coalesce(p_items_extra_paise, 0) else 0 end,
          p_receipt_path, p_recurring_bill_id, p_client_request_id, p_actor)
  returning id into eid;

  perform public._write_expense_parts(eid, p_room_id, p_amount_paise, p_split_type, p_shares, p_items, p_items_extra_paise);

  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (p_room_id, p_actor, 'expense', btrim(p_title), eid);
  return eid;
end $$;
revoke execute on function public._create_expense_as(text, uuid, text, bigint, text, text, jsonb, text, date, text, jsonb, bigint, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public._write_expense_parts(uuid, uuid, bigint, text, jsonb, jsonb, bigint) from public, anon, authenticated;

create or replace function public.create_expense(
  p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text, p_shares jsonb,
  p_category text default 'other', p_spent_on date default null, p_note text default null,
  p_items jsonb default null, p_items_extra_paise bigint default 0, p_receipt_path text default null,
  p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  return public._create_expense_as(me, p_room_id, p_title, p_amount_paise, p_paid_by, p_split_type, p_shares,
    p_category, p_spent_on, p_note, p_items, p_items_extra_paise, p_receipt_path, p_client_request_id, null);
end $$;

create or replace function public.update_expense(
  p_expense_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text, p_shares jsonb,
  p_category text default 'other', p_spent_on date default null, p_note text default null,
  p_items jsonb default null, p_items_extra_paise bigint default 0)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  e public.expenses;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into e from public.expenses where id = p_expense_id for update;
  if e.id is null or e.deleted_at is not null then raise exception 'expense_not_found' using errcode = 'P0002'; end if;
  if e.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if not public.is_member_of(e.room_id, me) then raise exception 'not_a_member' using errcode = '42501'; end if;
  if exists (select 1 from public.rooms where id = e.room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  if not public.is_member_of(e.room_id, p_paid_by) then raise exception 'payer_not_member' using errcode = 'P0001'; end if;
  if p_split_type = 'items' then perform public.assert_feature(me, 'item_split'); end if;

  update public.expenses set
    title = btrim(p_title), amount_paise = p_amount_paise, paid_by = p_paid_by, split_type = p_split_type,
    category = coalesce(p_category, 'other'), spent_on = coalesce(p_spent_on, e.spent_on),
    note = nullif(btrim(p_note), ''),
    items_extra_paise = case when p_split_type = 'items' then coalesce(p_items_extra_paise, 0) else 0 end,
    updated_at = now()
  where id = e.id;
  delete from public.expense_shares where expense_id = e.id;
  delete from public.expense_items where expense_id = e.id;
  perform public._write_expense_parts(e.id, e.room_id, p_amount_paise, p_split_type, p_shares, p_items, p_items_extra_paise);

  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' edited ' || btrim(p_title), e.id);
  return e.id;
end $$;

create or replace function public.delete_expense(p_expense_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  e public.expenses;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into e from public.expenses where id = p_expense_id for update;
  if e.id is null then raise exception 'expense_not_found' using errcode = 'P0002'; end if;
  if e.deleted_at is not null then return; end if;
  if e.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if exists (select 1 from public.rooms where id = e.room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  update public.expenses set deleted_at = now(), updated_at = now() where id = e.id;
  insert into public.messages (room_id, sender_id, kind, body, expense_id)
  values (e.room_id, me, 'system', public.display_name_of(me) || ' deleted ' || e.title, e.id);
end $$;

-- BALANCES (security_invoker: the caller's RLS applies, so you only see rooms you're in).
-- 003 replaces this view to add payments; the columns stay the same.
create or replace view public.room_balances with (security_invoker = true) as
with ledger as (
  select e.room_id, e.paid_by as user_id, e.amount_paise as paid, 0::bigint as used, 0::bigint as sent, 0::bigint as received
  from public.expenses e where e.deleted_at is null
  union all
  select e.room_id, s.user_id, 0, s.share_paise, 0, 0
  from public.expense_shares s join public.expenses e on e.id = s.expense_id where e.deleted_at is null
  union all
  select m.room_id, m.user_id, 0, 0, 0, 0 from public.room_members m
)
select room_id, user_id,
       sum(paid)::bigint as paid_paise, sum(used)::bigint as share_paise,
       sum(sent)::bigint as sent_paise, sum(received)::bigint as received_paise,
       (sum(paid) - sum(used) + sum(sent) - sum(received))::bigint as net_paise
from ledger group by room_id, user_id;

-- Everyone who appears in a room: current members (with UPI details) and former members (name only).
create or replace function public.room_people(p_room_id uuid)
returns table (user_id text, display_name text, is_member boolean, role text, joined_at timestamptz,
               upi_id text, upi_name text)
language sql stable security definer
set search_path = ''
as $$
  with ids as (
    select m.user_id from public.room_members m where m.room_id = p_room_id
    union select e.paid_by from public.expenses e where e.room_id = p_room_id
    union select s.user_id from public.expense_shares s join public.expenses e on e.id = s.expense_id where e.room_id = p_room_id
    union select msg.sender_id from public.messages msg where msg.room_id = p_room_id and msg.sender_id is not null
  )
  select p.id, p.display_name, m.user_id is not null, m.role, m.joined_at,
         case when m.user_id is not null then p.upi_id end,
         case when m.user_id is not null then p.upi_name end
  from ids join public.profiles p on p.id = ids.user_id
  left join public.room_members m on m.room_id = p_room_id and m.user_id = p.id
  where public.is_room_member(p_room_id)
$$;

-- Rooms list in one call.
create or replace function public.my_rooms()
returns table (room_id uuid, name text, emoji text, role text, member_count int,
               last_message_at timestamptz, my_net_paise bigint, archived_at timestamptz)
language sql stable
set search_path = ''
as $$
  select r.id, r.name, r.emoji, m.role,
         (select count(*)::int from public.room_members x where x.room_id = r.id),
         (select max(msg.created_at) from public.messages msg where msg.room_id = r.id),
         coalesce((select b.net_paise from public.room_balances b where b.room_id = r.id and b.user_id = m.user_id), 0),
         r.archived_at
  from public.room_members m join public.rooms r on r.id = m.room_id
  where m.user_id = public.requesting_user_id()
  order by 6 desc nulls last
$$;

-- Tell everyone when a member changes their UPI ID.
create or replace function public.on_upi_change()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if new.upi_id is distinct from old.upi_id and new.upi_id is not null then
    insert into public.messages (room_id, sender_id, kind, body)
    select m.room_id, new.id, 'system', new.display_name || ' changed their UPI ID'
    from public.room_members m join public.rooms r on r.id = m.room_id
    where m.user_id = new.id and r.archived_at is null;
  end if;
  return new;
end $$;
create trigger profiles_upi_change after update of upi_id on public.profiles
  for each row execute function public.on_upi_change();

alter publication supabase_realtime add table public.expenses;
```

## Migration 003: payments and confirmations

Run at the start of phase 3. A UPI payment starts as pending when the payer says they paid, and only counts in balances once the receiver confirms. Cash that the receiver records is confirmed at once, because the receiver is the one saying it arrived.

```sql
-- 003_payments.sql: payments (UPI and cash), confirm flow, balances with payments.

create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references public.rooms(id) on delete cascade,
  from_user         text not null references public.profiles(id),
  to_user           text not null references public.profiles(id),
  amount_paise      bigint not null,
  to_upi_id         text,          -- copied at the moment of paying, so later UPI changes don't rewrite history
  to_upi_name       text,
  method            text not null check (method in ('upi', 'cash')),
  status            text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
  note              text check (note is null or char_length(note) <= 200),
  client_request_id uuid unique,
  created_by        text not null references public.profiles(id),
  created_at        timestamptz not null default now(),
  decided_at        timestamptz,
  check (from_user <> to_user),
  check ((method = 'upi'  and amount_paise between 100 and 10000000)
      or (method = 'cash' and amount_paise between 100 and 100000000))
);
create index payments_room_idx on public.payments (room_id, created_at desc);
create index payments_to_pending_idx on public.payments (to_user) where status = 'pending';

alter table public.payments enable row level security;
revoke insert, update, delete on public.payments from anon, authenticated;
create policy payments_select on public.payments for select to authenticated
  using (public.is_room_member(room_id));

alter table public.messages
  add constraint messages_payment_fk foreign key (payment_id) references public.payments(id) on delete set null;

-- Payer records a payment they made (UPI app or cash). Starts as pending until the receiver confirms.
create or replace function public.record_payment(
  p_room_id uuid, p_to_user text, p_amount_paise bigint, p_method text,
  p_note text default null, p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  pid uuid; prof public.profiles;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_client_request_id is not null then
    select id into pid from public.payments where client_request_id = p_client_request_id and created_by = me;
    if pid is not null then return pid; end if;
  end if;
  if not public.is_member_of(p_room_id, me) or not public.is_member_of(p_room_id, p_to_user) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  select * into prof from public.profiles where id = p_to_user;
  insert into public.payments (room_id, from_user, to_user, amount_paise, to_upi_id, to_upi_name, method,
                               note, client_request_id, created_by)
  values (p_room_id, me, p_to_user, p_amount_paise,
          case when p_method = 'upi' then prof.upi_id end,
          case when p_method = 'upi' then prof.upi_name end,
          p_method, nullif(btrim(p_note), ''), p_client_request_id, me)
  returning id into pid;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p_room_id, me, 'payment', public.display_name_of(me) || ' paid ' || public.display_name_of(p_to_user), pid);
  return pid;
end $$;

-- Receiver confirms (true) or says they did not get it (false). Calling twice is harmless.
create or replace function public.confirm_payment(p_payment_id uuid, p_accepted boolean)
returns text language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  p public.payments; new_status text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if p.to_user <> me then raise exception 'not_receiver' using errcode = '42501'; end if;
  new_status := case when p_accepted then 'confirmed' else 'rejected' end;
  if p.status = new_status then return p.status; end if;
  if p.status <> 'pending' then raise exception 'payment_already_decided' using errcode = 'P0001'; end if;
  update public.payments set status = new_status, decided_at = now() where id = p.id;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p.room_id, me, 'system',
          public.display_name_of(me) ||
          case when p_accepted then ' confirmed the payment from ' else ' did not receive the payment from ' end ||
          public.display_name_of(p.from_user), p.id);
  return new_status;
end $$;

-- Payer takes back a pending payment (for example, the UPI app failed).
create or replace function public.cancel_payment(p_payment_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  p public.payments;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if p.from_user <> me then raise exception 'not_payer' using errcode = '42501'; end if;
  if p.status = 'cancelled' then return; end if;
  if p.status <> 'pending' then raise exception 'payment_already_decided' using errcode = 'P0001'; end if;
  update public.payments set status = 'cancelled', decided_at = now() where id = p.id;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p.room_id, me, 'system', public.display_name_of(me) || ' cancelled a payment', p.id);
end $$;

-- Receiver records cash they got. Confirmed at once because the receiver is the one saying so.
create or replace function public.record_cash_received(
  p_room_id uuid, p_from_user text, p_amount_paise bigint, p_note text default null, p_client_request_id uuid default null)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  pid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_client_request_id is not null then
    select id into pid from public.payments where client_request_id = p_client_request_id and created_by = me;
    if pid is not null then return pid; end if;
  end if;
  if not public.is_member_of(p_room_id, me) or not public.is_member_of(p_room_id, p_from_user) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  insert into public.payments (room_id, from_user, to_user, amount_paise, method, status, note,
                               client_request_id, created_by, decided_at)
  values (p_room_id, p_from_user, me, p_amount_paise, 'cash', 'confirmed', nullif(btrim(p_note), ''),
          p_client_request_id, me, now())
  returning id into pid;
  insert into public.messages (room_id, sender_id, kind, body, payment_id)
  values (p_room_id, me, 'payment', public.display_name_of(me) || ' got cash from ' || public.display_name_of(p_from_user), pid);
  return pid;
end $$;

-- Balances now count confirmed payments. Same columns as in 002.
create or replace view public.room_balances with (security_invoker = true) as
with ledger as (
  select e.room_id, e.paid_by as user_id, e.amount_paise as paid, 0::bigint as used, 0::bigint as sent, 0::bigint as received
  from public.expenses e where e.deleted_at is null
  union all
  select e.room_id, s.user_id, 0, s.share_paise, 0, 0
  from public.expense_shares s join public.expenses e on e.id = s.expense_id where e.deleted_at is null
  union all
  select p.room_id, p.from_user, 0, 0, p.amount_paise, 0 from public.payments p where p.status = 'confirmed'
  union all
  select p.room_id, p.to_user, 0, 0, 0, p.amount_paise from public.payments p where p.status = 'confirmed'
  union all
  select m.room_id, m.user_id, 0, 0, 0, 0 from public.room_members m
)
select room_id, user_id,
       sum(paid)::bigint as paid_paise, sum(used)::bigint as share_paise,
       sum(sent)::bigint as sent_paise, sum(received)::bigint as received_paise,
       (sum(paid) - sum(used) + sum(sent) - sum(received))::bigint as net_paise
from ledger group by room_id, user_id;

alter publication supabase_realtime add table public.payments;
```

## Migration 004: rooms, leaving, push tokens and limits

Run at the start of phase 4. It locks every room and member change behind database functions, adds leaving, removing, archiving and deleting an account (each blocked until the person is settled), stores Expo push tokens, and adds the chat and join rate limits.

```sql
-- 004_phase4.sql: room management, leaving, deleting an account, push tokens, rate limits.

-- PROFILES: soft delete and column-level write rights -----------------
alter table public.profiles add column deleted_at timestamptz;
alter table public.profiles alter column upi_id drop not null, alter column upi_name drop not null;
alter table public.profiles add constraint profiles_upi_required
  check (deleted_at is not null or (upi_id is not null and upi_name is not null));

-- Users may only change these columns on their own row (RLS still limits the row).
revoke update on public.profiles from anon, authenticated;
grant update (display_name, upi_id, upi_name) on public.profiles to authenticated;

-- ROOMS and MEMBERS: changes go through RPCs only ----------------------
drop policy rooms_update_owner on public.rooms;
drop policy members_delete on public.room_members;
revoke insert, update, delete on public.rooms, public.room_members from anon, authenticated;
revoke update, delete on public.messages from anon, authenticated;

-- Chat: no new text in archived rooms, and the sender's account must exist.
drop policy messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_room_member(room_id)
              and sender_id = public.requesting_user_id()
              and kind = 'text' and expense_id is null and payment_id is null
              and not exists (select 1 from public.rooms r where r.id = room_id and r.archived_at is not null));

-- At most 30 chat messages a minute per person (stops a stuck loop or spam).
create or replace function public.limit_message_rate()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kind = 'text' and new.sender_id is not null and
     (select count(*) from public.messages
      where sender_id = new.sender_id and kind = 'text' and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too_many_messages' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger messages_rate_limit before insert on public.messages
  for each row execute function public.limit_message_rate();

-- PUSH TOKENS (Expo push, Android APK only) ----------------------------
create table public.push_tokens (
  token      text primary key,
  user_id    text not null references public.profiles(id) on delete cascade,
  platform   text not null check (platform in ('android', 'ios', 'web')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
create policy push_tokens_select on public.push_tokens for select to authenticated
  using (user_id = public.requesting_user_id());
create policy push_tokens_delete on public.push_tokens for delete to authenticated
  using (user_id = public.requesting_user_id());

-- Save this phone's token. If another account used the same phone before, the token moves to this account.
create or replace function public.save_push_token(p_token text, p_platform text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]+\]$' then raise exception 'bad_push_token' using errcode = 'P0001'; end if;
  insert into public.push_tokens (token, user_id, platform) values (p_token, me, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end $$;

-- JOIN RATE LIMIT ------------------------------------------------------
create table public.join_attempts (
  id         bigint generated always as identity primary key,
  user_id    text not null,
  created_at timestamptz not null default now()
);
create index join_attempts_user_idx on public.join_attempts (user_id, created_at desc);
alter table public.join_attempts enable row level security;   -- no policies: only security definer code touches it

create or replace function public.note_join_attempt(p_user text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.join_attempts
      where user_id = p_user and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_join_attempts' using errcode = 'P0001';
  end if;
  insert into public.join_attempts (user_id) values (p_user);
end $$;
revoke execute on function public.note_join_attempt(text) from public, anon, authenticated;

-- Free room limit hook. A no-op until 005 replaces it.
create or replace function public.assert_room_slot(p_user text)
returns void language plpgsql stable
set search_path = ''
as $$ begin return; end $$;

create or replace function public.create_room(p_name text, p_emoji text default '💸')
returns public.rooms language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  r public.rooms;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = me and deleted_at is null) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  perform public.assert_room_slot(me);
  insert into public.rooms (name, emoji, invite_code, created_by)
  values (btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💸'), public.gen_invite_code(), me)
  returning * into r;
  insert into public.room_members (room_id, user_id, role) values (r.id, me, 'owner');
  insert into public.messages (room_id, sender_id, kind, body)
  values (r.id, me, 'system', public.display_name_of(me) || ' created the room');
  return r;
end $$;

-- Preview before joining. Counts toward the join limit so codes can't be guessed quickly.
create or replace function public.room_preview(p_code text)
returns table (name text, emoji text, member_count int)
language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.note_join_attempt(me);
  return query
    select r.name, r.emoji, (select count(*)::int from public.room_members m where m.room_id = r.id)
    from public.rooms r
    where r.invite_code = upper(regexp_replace(p_code, '\s', '', 'g')) and r.archived_at is null;
end $$;

create or replace function public.join_room(p_code text)
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  rid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = me and deleted_at is null) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  select id into rid from public.rooms
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g')) and archived_at is null;
  if rid is not null and exists (select 1 from public.room_members where room_id = rid and user_id = me) then
    return rid;
  end if;
  perform public.note_join_attempt(me);
  -- Not found returns null instead of raising, so the attempt above is kept (a raise would undo it).
  if rid is null then return null; end if;
  perform public.assert_room_slot(me);
  insert into public.room_members (room_id, user_id, role) values (rid, me, 'member');
  insert into public.messages (room_id, sender_id, kind, body)
  values (rid, me, 'system', public.display_name_of(me) || ' joined');
  return rid;
end $$;

-- ROOM MANAGEMENT -----------------------------------------------------
create or replace function public.net_in_room(p_room uuid, p_user text)
returns bigint language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select sum(e.amount_paise) from public.expenses e where e.room_id = p_room and e.paid_by = p_user and e.deleted_at is null), 0)
  - coalesce(
    (select sum(s.share_paise) from public.expense_shares s join public.expenses e on e.id = s.expense_id
     where e.room_id = p_room and s.user_id = p_user and e.deleted_at is null), 0)
  + coalesce(
    (select sum(p.amount_paise) from public.payments p where p.room_id = p_room and p.from_user = p_user and p.status = 'confirmed'), 0)
  - coalesce(
    (select sum(p.amount_paise) from public.payments p where p.room_id = p_room and p.to_user = p_user and p.status = 'confirmed'), 0)
$$;
revoke execute on function public.net_in_room(uuid, text) from public, anon, authenticated;

create or replace function public.update_room(p_room_id uuid, p_name text, p_emoji text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if exists (select 1 from public.rooms where id = p_room_id and archived_at is not null) then
    raise exception 'room_archived' using errcode = 'P0001';
  end if;
  update public.rooms set name = btrim(p_name), emoji = coalesce(nullif(btrim(p_emoji), ''), emoji) where id = p_room_id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' renamed the room to ' || btrim(p_name));
end $$;

create or replace function public.rotate_invite_code(p_room_id uuid)
returns text language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); new_code text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  new_code := public.gen_invite_code();
  update public.rooms set invite_code = new_code where id = p_room_id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' made a new invite code. The old one no longer works.');
  return new_code;
end $$;

-- Owner removes someone. Allowed only when that person is settled (less than ₹1 either way).
create or replace function public.remove_member(p_room_id uuid, p_user text)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if p_user = me then raise exception 'use_leave_room' using errcode = 'P0001'; end if;
  if not public.is_member_of(p_room_id, p_user) then raise exception 'not_a_member' using errcode = 'P0001'; end if;
  if abs(public.net_in_room(p_room_id, p_user)) >= 100 then raise exception 'member_not_settled' using errcode = 'P0001'; end if;
  delete from public.room_members where room_id = p_room_id and user_id = p_user;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' removed ' || public.display_name_of(p_user));
end $$;

-- Leave a room. Blocked while you owe or are owed ₹1 or more.
-- If the owner leaves, the earliest-joined member becomes owner. If nobody is left, the room is archived.
create or replace function public.leave_room(p_room_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  was_owner boolean; heir text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select role = 'owner' into was_owner from public.room_members where room_id = p_room_id and user_id = me;
  if was_owner is null then raise exception 'not_a_member' using errcode = 'P0001'; end if;
  if abs(public.net_in_room(p_room_id, me)) >= 100 then raise exception 'not_settled' using errcode = 'P0001'; end if;
  delete from public.room_members where room_id = p_room_id and user_id = me;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' left');
  if was_owner then
    select user_id into heir from public.room_members where room_id = p_room_id order by joined_at, user_id limit 1;
    if heir is null then
      update public.rooms set archived_at = now() where id = p_room_id;
    else
      update public.room_members set role = 'owner' where room_id = p_room_id and user_id = heir;
      insert into public.messages (room_id, sender_id, kind, body)
      values (p_room_id, null, 'system', public.display_name_of(heir) || ' is now the room owner');
    end if;
  end if;
end $$;

-- Owner archives a room once everyone is settled. Archived rooms are read-only and don't count toward the Free limit.
create or replace function public.archive_room(p_room_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = me and role = 'owner') then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if exists (select 1 from public.room_members m where m.room_id = p_room_id
             and abs(public.net_in_room(p_room_id, m.user_id)) >= 100) then
    raise exception 'room_not_settled' using errcode = 'P0001';
  end if;
  update public.rooms set archived_at = coalesce(archived_at, now()) where id = p_room_id;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' archived the room');
end $$;

-- Delete my account (step 1 of 2; /api/account/delete then deletes the Clerk user).
-- Blocked while any room is unsettled. Keeps old bills readable as "Deleted user".
create or replace function public.delete_my_account()
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); rid uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if exists (select 1 from public.room_members m where m.user_id = me
             and abs(public.net_in_room(m.room_id, me)) >= 100) then
    raise exception 'not_settled' using errcode = 'P0001';
  end if;
  for rid in select room_id from public.room_members where user_id = me loop
    perform public.leave_room(rid);
  end loop;
  delete from public.push_tokens where user_id = me;
  update public.profiles set display_name = 'Deleted user', upi_id = null, upi_name = null, deleted_at = now()
  where id = me;
end $$;
```

## Migration 005: Pro plan and Pro features

Run at the start of phase 5. It adds the Razorpay subscription record (written only by the webhook with the service role key), turns on the 3-room Free limit and the Pro feature checks, and adds receipt storage, recurring bills with a daily pg\_cron job, reminder settings, charts and export. Enable the pg\_cron extension in the Supabase dashboard (Database, Extensions) before running it.

```sql
-- 005_pro.sql: Pro plan (Razorpay), room limit, receipts, recurring bills, reminders, charts, export.

-- SUBSCRIPTIONS (written only by the Razorpay webhook with the service role key) -------
create table public.subscriptions (
  user_id                  text primary key references public.profiles(id) on delete cascade,
  plan                     text not null default 'pro_monthly',
  status                   text not null check (status in ('created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired')),
  razorpay_subscription_id text not null unique,
  pro_until                timestamptz,          -- Pro features work until this time
  cancel_at_period_end     boolean not null default false,
  updated_at               timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
create policy subscriptions_select_own on public.subscriptions for select to authenticated
  using (user_id = public.requesting_user_id());
revoke insert, update, delete on public.subscriptions from anon, authenticated;

create table public.webhook_events (
  event_id    text primary key,                 -- Razorpay's x-razorpay-event-id header
  event       text not null,
  received_at timestamptz not null default now(),
  payload     jsonb not null
);
alter table public.webhook_events enable row level security;   -- no policies: service role only
revoke all on public.webhook_events from anon, authenticated;

create or replace function public.is_pro(p_user text)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.subscriptions s
                 where s.user_id = p_user and s.pro_until is not null and s.pro_until > now())
$$;

create or replace function public.active_room_count(p_user text)
returns int language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.room_members m join public.rooms r on r.id = m.room_id
  where m.user_id = p_user and r.archived_at is null
$$;

-- What the app calls to show the Pro badge and unlock screens.
create or replace function public.my_plan()
returns table (is_pro boolean, pro_until timestamptz, status text, cancel_at_period_end boolean, active_rooms int, room_limit int)
language sql stable security definer
set search_path = ''
as $$
  select public.is_pro(public.requesting_user_id()), s.pro_until, s.status, coalesce(s.cancel_at_period_end, false),
         public.active_room_count(public.requesting_user_id()),
         case when public.is_pro(public.requesting_user_id()) then null else 3 end
  from (select 1) one
  left join public.subscriptions s on s.user_id = public.requesting_user_id()
$$;

create or replace function public.i_am_pro()
returns boolean language sql stable security definer
set search_path = ''
as $$ select public.is_pro(public.requesting_user_id()) $$;

-- Free plan: at most 3 active rooms (created or joined). Archived rooms don't count.
create or replace function public.assert_room_slot(p_user text)
returns void language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_pro(p_user) and public.active_room_count(p_user) >= 3 then
    raise exception 'room_limit_reached' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.assert_feature(p_user text, p_feature text)
returns void language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_feature in ('item_split', 'receipt_scan', 'recurring', 'charts', 'export', 'auto_remind')
     and not public.is_pro(p_user) then
    raise exception 'pro_required' using errcode = 'P0001', detail = p_feature;
  end if;
end $$;

-- RECEIPT SCANS (counted by /api/receipt/scan, 30 a day per user) -----
create table public.receipt_scans (
  id         bigint generated always as identity primary key,
  user_id    text not null references public.profiles(id) on delete cascade,
  room_id    uuid references public.rooms(id) on delete set null,
  ok         boolean not null,
  created_at timestamptz not null default now()
);
create index receipt_scans_user_idx on public.receipt_scans (user_id, created_at desc);
alter table public.receipt_scans enable row level security;
revoke all on public.receipt_scans from anon, authenticated;

-- Receipts bucket: private, images only, 5 MB. Path is {room_id}/{uuid}.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_room_member(((storage.foldername(name))[1])::uuid));
create policy receipts_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts'
              and public.is_room_member(((storage.foldername(name))[1])::uuid)
              and public.i_am_pro());

-- AUTO REMINDERS settings and log -------------------------------------
alter table public.profiles add column auto_remind boolean not null default true,
                            add column remind_every_days int not null default 3 check (remind_every_days in (3, 7));
grant update (auto_remind, remind_every_days) on public.profiles to authenticated;

create table public.reminder_log (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.rooms(id) on delete cascade,
  from_user  text not null references public.profiles(id),   -- the Pro user who is owed
  to_user    text not null references public.profiles(id),
  amount_paise bigint not null,
  sent_at    timestamptz not null default now()
);
create index reminder_log_room_idx on public.reminder_log (room_id, sent_at desc);
alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from anon, authenticated;

-- RECURRING BILLS -----------------------------------------------------
create table public.recurring_bills (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references public.rooms(id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 80),
  amount_paise  bigint not null check (amount_paise between 1 and 100000000),
  paid_by       text not null references public.profiles(id),
  split_type    text not null check (split_type in ('equal', 'exact')),
  category      text not null default 'rent',
  day_of_month  int not null check (day_of_month between 1 and 28),
  next_run_on   date not null,
  active        boolean not null default true,
  paused_reason text,
  created_by    text not null references public.profiles(id),
  created_at    timestamptz not null default now()
);
create index recurring_bills_due_idx on public.recurring_bills (next_run_on) where active;

create table public.recurring_bill_people (
  bill_id     uuid not null references public.recurring_bills(id) on delete cascade,
  user_id     text not null references public.profiles(id),
  share_paise bigint check (share_paise >= 0),        -- null for equal split
  primary key (bill_id, user_id)
);

alter table public.expenses
  add constraint expenses_recurring_fk foreign key (recurring_bill_id) references public.recurring_bills(id) on delete set null;

alter table public.recurring_bills       enable row level security;
alter table public.recurring_bill_people enable row level security;
revoke insert, update, delete on public.recurring_bills, public.recurring_bill_people from anon, authenticated;
create policy recurring_bills_select on public.recurring_bills for select to authenticated
  using (public.is_room_member(room_id));
create policy recurring_bill_people_select on public.recurring_bill_people for select to authenticated
  using (exists (select 1 from public.recurring_bills b where b.id = bill_id and public.is_room_member(b.room_id)));

create or replace function public.next_month_day(p_from date, p_day int)
returns date language sql immutable
set search_path = ''
as $$
  select case when extract(day from p_from)::int < p_day
              then (date_trunc('month', p_from) + make_interval(days => p_day - 1))::date
              else (date_trunc('month', p_from) + interval '1 month' + make_interval(days => p_day - 1))::date end
$$;

-- p_people: [{"user_id":"..","share_paise":null}] for equal, share_paise filled for exact.
create or replace function public.create_recurring_bill(
  p_room_id uuid, p_title text, p_amount_paise bigint, p_paid_by text, p_split_type text,
  p_people jsonb, p_day_of_month int, p_category text default 'rent')
returns uuid language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me text := public.requesting_user_id();
  bid uuid; x jsonb; total bigint := 0;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.assert_feature(me, 'recurring');
  if not public.is_member_of(p_room_id, me) or not public.is_member_of(p_room_id, p_paid_by) then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if p_people is null or jsonb_array_length(p_people) = 0 then raise exception 'shares_required' using errcode = 'P0001'; end if;
  insert into public.recurring_bills (room_id, title, amount_paise, paid_by, split_type, category, day_of_month, next_run_on, created_by)
  values (p_room_id, btrim(p_title), p_amount_paise, p_paid_by, p_split_type, coalesce(p_category, 'rent'), p_day_of_month,
          case when extract(day from today)::int <= p_day_of_month
               then (date_trunc('month', today) + make_interval(days => p_day_of_month - 1))::date
               else public.next_month_day(today, p_day_of_month) end, me)
  returning id into bid;
  for x in select * from jsonb_array_elements(p_people) loop
    if not public.is_member_of(p_room_id, x->>'user_id') then raise exception 'share_user_not_member' using errcode = 'P0001'; end if;
    insert into public.recurring_bill_people (bill_id, user_id, share_paise)
    values (bid, x->>'user_id', case when p_split_type = 'exact' then (x->>'share_paise')::bigint end);
    total := total + coalesce((x->>'share_paise')::bigint, 0);
  end loop;
  if p_split_type = 'exact' and total <> p_amount_paise then raise exception 'shares_do_not_add_up' using errcode = 'P0001'; end if;
  insert into public.messages (room_id, sender_id, kind, body)
  values (p_room_id, me, 'system', public.display_name_of(me) || ' set up a monthly bill: ' || btrim(p_title));
  return bid;
end $$;

create or replace function public.set_recurring_bill_active(p_bill_id uuid, p_active boolean)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); b public.recurring_bills;
begin
  select * into b from public.recurring_bills where id = p_bill_id for update;
  if b.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if b.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  if p_active then perform public.assert_feature(me, 'recurring'); end if;
  update public.recurring_bills set active = p_active, paused_reason = case when p_active then null else 'paused_by_user' end,
         next_run_on = case when p_active and next_run_on < (now() at time zone 'Asia/Kolkata')::date
                            then public.next_month_day((now() at time zone 'Asia/Kolkata')::date, day_of_month) else next_run_on end
  where id = b.id;
end $$;

create or replace function public.delete_recurring_bill(p_bill_id uuid)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id(); b public.recurring_bills;
begin
  select * into b from public.recurring_bills where id = p_bill_id;
  if b.id is null then return; end if;
  if b.created_by <> me then raise exception 'not_creator' using errcode = '42501'; end if;
  delete from public.recurring_bills where id = b.id;    -- bills already added stay
  insert into public.messages (room_id, sender_id, kind, body)
  values (b.room_id, me, 'system', public.display_name_of(me) || ' stopped the monthly bill: ' || b.title);
end $$;

-- Runs daily from pg_cron at 01:00 UTC (06:30 IST). Adds each due bill once (safe to rerun).
create or replace function public.run_recurring_bills()
returns int language plpgsql volatile security definer
set search_path = ''
as $$
declare
  b public.recurring_bills; ids text[]; n int; base bigint; extra bigint; shares jsonb;
  today date := (now() at time zone 'Asia/Kolkata')::date; made int := 0; why text;
begin
  for b in select * from public.recurring_bills where active and next_run_on <= today order by next_run_on for update skip locked loop
    why := null;
    if not public.is_pro(b.created_by) then why := 'pro_ended';
    elsif not public.is_member_of(b.room_id, b.created_by) or not public.is_member_of(b.room_id, b.paid_by) then why := 'member_left';
    elsif exists (select 1 from public.rooms where id = b.room_id and archived_at is not null) then why := 'room_archived';
    elsif b.split_type = 'exact' and exists (select 1 from public.recurring_bill_people p where p.bill_id = b.id
                                              and not public.is_member_of(b.room_id, p.user_id)) then why := 'member_left';
    end if;

    if why is not null then
      update public.recurring_bills set active = false, paused_reason = why where id = b.id;
      insert into public.messages (room_id, sender_id, kind, body)
      values (b.room_id, null, 'system', 'The monthly bill "' || b.title || '" is paused'
              || case why when 'pro_ended' then ' because Pro has ended for ' || public.display_name_of(b.created_by)
                          when 'member_left' then ' because someone in it left the room'
                          else '' end);
      continue;
    end if;

    if b.split_type = 'equal' then
      -- Same rule as /lib/money.ts splitEqual: sort ids by plain string order, first ones get the extra paise.
      select array_agg(p.user_id order by p.user_id collate "C") into ids
      from public.recurring_bill_people p where p.bill_id = b.id and public.is_member_of(b.room_id, p.user_id);
      n := coalesce(array_length(ids, 1), 0);
      if n = 0 then
        update public.recurring_bills set active = false, paused_reason = 'member_left' where id = b.id;
        continue;
      end if;
      base := b.amount_paise / n; extra := b.amount_paise % n;
      select jsonb_agg(jsonb_build_object('user_id', ids[i], 'share_paise', base + case when i <= extra then 1 else 0 end))
      into shares from generate_series(1, n) i;
    else
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'share_paise', p.share_paise)) into shares
      from public.recurring_bill_people p where p.bill_id = b.id;
    end if;

    perform public._create_expense_as(b.created_by, b.room_id, b.title, b.amount_paise, b.paid_by,
      b.split_type, shares, b.category, b.next_run_on, null, null, 0, null,
      md5(b.id::text || b.next_run_on::text)::uuid, b.id);
    update public.recurring_bills set next_run_on = public.next_month_day(b.next_run_on, b.day_of_month) where id = b.id;
    made := made + 1;
  end loop;
  return made;
end $$;
revoke execute on function public.run_recurring_bills() from public, anon, authenticated;

select cron.schedule('hisaab-recurring-bills', '0 1 * * *', 'select public.run_recurring_bills()');

-- CHARTS and EXPORT (Pro) ---------------------------------------------
-- My share of spending by month and category, across all my rooms (or one room).
create or replace function public.get_spending_summary(p_from date, p_to date, p_room_id uuid default null)
returns table (month date, category text, my_share_paise bigint, bills int)
language plpgsql stable security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.assert_feature(me, 'charts');
  if p_to < p_from or p_to - p_from > 366 then raise exception 'bad_date_range' using errcode = 'P0001'; end if;
  return query
    select date_trunc('month', e.spent_on)::date, e.category, sum(s.share_paise)::bigint, count(*)::int
    from public.expense_shares s join public.expenses e on e.id = s.expense_id
    where s.user_id = me and e.deleted_at is null and e.spent_on between p_from and p_to
      and (p_room_id is null or e.room_id = p_room_id)
      and public.is_member_of(e.room_id, me)
    group by 1, 2 order by 1, 2;
end $$;

-- Every bill and payment in a room, for the PDF and CSV export.
create or replace function public.get_room_export(p_room_id uuid)
returns table (kind text, happened_on date, title text, category text, amount_paise bigint,
               paid_by_name text, to_name text, my_share_paise bigint, status text, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare me text := public.requesting_user_id();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  perform public.assert_feature(me, 'export');
  if not public.is_member_of(p_room_id, me) then raise exception 'not_a_member' using errcode = '42501'; end if;
  return query
    select 'bill'::text, e.spent_on, e.title, e.category, e.amount_paise, public.display_name_of(e.paid_by), null::text,
           coalesce((select s.share_paise from public.expense_shares s where s.expense_id = e.id and s.user_id = me), 0),
           null::text, e.created_at
    from public.expenses e where e.room_id = p_room_id and e.deleted_at is null
    union all
    select 'payment', (p.created_at at time zone 'Asia/Kolkata')::date, coalesce(p.note, p.method), null, p.amount_paise,
           public.display_name_of(p.from_user), public.display_name_of(p.to_user), null, p.status, p.created_at
    from public.payments p where p.room_id = p_room_id and p.status in ('confirmed', 'pending')
    order by 10;
end $$;

-- Internal helpers are not callable from the app.
revoke execute on function public.is_pro(text) from public, anon, authenticated;
revoke execute on function public.active_room_count(text) from public, anon, authenticated;
revoke execute on function public.assert_room_slot(text) from public, anon, authenticated;
revoke execute on function public.assert_feature(text, text) from public, anon, authenticated;
revoke execute on function public.is_member_of(uuid, text) from public, anon, authenticated;
revoke execute on function public.gen_invite_code() from public, anon, authenticated;
revoke execute on function public.display_name_of(text) from public, anon, authenticated;
```

## Migrations 006 and 007: fixes and hardening

Applied on Supabase after migrations `001`–`005` via `supabase/migrations/006_fixes.sql` and `supabase/migrations/007_phase1_fixes.sql`:

- **`006_fixes.sql`:**
  - `set_recurring_bill_active` and `delete_recurring_bill`: added explicit `if me is null then raise exception 'not_signed_in' using errcode = '28000'` check and revoked execute from `public, anon`.
  - `recurring_bills`: added `category` `CHECK`, share validation in `create_recurring_bill`, per-bill `begin ... exception` isolation in `run_recurring_bills()`, and paused equal-split recurring bills when a participant leaves (`paused_reason = 'member_left'`).
  - `delete_expense`: added `is_member_of(e.room_id, me)` guard.
  - `confirm_payment` and `archive_room`: blocked confirming payments in archived rooms (`room_archived`), and blocked archiving while pending payments exist (`room_not_settled`).
  - `enforce_message_rate_limit`: forced `new.created_at := now()` inside trigger so backdated `created_at` cannot bypass rate limits.
  - `_write_expense_parts`: preserved existing shares when `update_expense` targets a bill that includes a departed member.
- **`007_phase1_fixes.sql`:**
  - `update_expense` and `delete_expense`: enforce `member_left_bill` whenever a departed member's net (`paid - share`) on the bill would change, while allowing title/category/date/note edits and non-involved departed bills to proceed cleanly.
  - `remove_member`, `leave_room`, `delete_my_account`: raise `pending_payment` if the target user has sent or received pending payments.
  - `confirm_payment`: requires both payer and receiver to still be members when accepting (`not_a_member`), unless the payment moves a former member's balance toward zero and not past it (`overpay_former_member` / settled path).
  - `record_payment` and `record_cash_received`: allow settling a departed member only when the payment moves their room balance toward zero and not past zero (`overpay_former_member`).
  - `run_recurring_bills`: inserts a system chat message into the room when a recurring bill pauses with `error`.
  - `assert_room_slot` and new `claim_receipt_scan(p_user, p_room_id, p_limit)`: take a per-user `pg_advisory_xact_lock` to prevent parallel requests from bypassing the 3-room Free limit or 30/day receipt scan cap.

## Migration 011: budgets

`supabase/migrations/011_budgets.sql` adds the `budgets` table (one monthly limit per user and category, readable only by its owner), the `set_budget(p_category, p_limit_paise)` function (a null limit removes it), clears budgets when an account is deleted, and lets `get_spending_summary` cover more than a year.

## Test script and how to run it

This script acts as five pretend users (user\_a to user\_e) and checks that each rule above holds: what an outsider can see, that bills must add up, that a pending payment doesn't move balances, owner handover, the 3-room limit, the Pro gates, recurring bills and the join limit. It finishes with ALL TESTS PASSED, and any broken rule stops it with a FAIL line that names the check. All 51 checks passed on Postgres 16 with migrations 001 to 005.

Run it only on a database you can throw away, never on the real Hisaab project, because it creates test users and rooms.

1. **On Supabase (best):** create a second free Supabase project, or a branch, called hisaab-test. Run migrations 001 to 005 in the SQL editor in order, then paste and run the test script. Supabase already has the roles, auth.jwt(), Storage, Realtime and (once you enable it) pg\_cron that the migrations need.
2. **On your own computer:** install Postgres 16, create an empty database, run the local stand-in file below first, then 001 to 005, then the test script, each with `psql -v ON_ERROR_STOP=1 -d hisaab_test -f <file>`. The stand-in only fakes the parts Supabase gives you. Never run it on Supabase.
3. **Running it again:** the script can't run twice on the same database. Drop and recreate the test database (or reset the branch) and run everything again.

When you change a rule later, add a check for it here in the same style: `t.as_user('user_x')` to act as someone, `t.ok(condition, 'label')` for something that must be true, and `t.expect_error($$sql$$, 'error_code')` for something that must be refused.

```sql
-- test_rls.sql: run after 001–005 on a throwaway database. Acts as different users and checks the rules.
\set ON_ERROR_STOP 1
create schema if not exists t;
grant usage on schema t to authenticated;
create or replace function t.as_user(u text) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false) $$;
create or replace function t.expect_error(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm like '%' || want || '%' then raise notice 'PASS refused (%)', want; return; end if;
    raise exception 'FAIL: % gave "%" not "%"', q, sqlerrm, want;
  end;
  raise exception 'FAIL: % was allowed, expected %', q, want;
end $$;
create or replace function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin if cond then raise notice 'PASS %', label; else raise exception 'FAIL %', label; end if; end $$;
grant execute on all functions in schema t to authenticated;
create table t.ids (k text primary key, v uuid); grant all on t.ids to authenticated;

set role authenticated;

-- 1. Profiles
select t.as_user('user_a'); insert into public.profiles (display_name, upi_id, upi_name) values ('Asha', 'asha@okaxis', 'Asha K');
select t.as_user('user_b'); insert into public.profiles (display_name, upi_id, upi_name) values ('Bilal', 'bilal@ybl', 'Bilal M');
select t.as_user('user_c'); insert into public.profiles (display_name, upi_id, upi_name) values ('Chitra', '9876543210@paytm', 'Chitra S');
select t.as_user('user_d'); insert into public.profiles (display_name, upi_id, upi_name) values ('Dev', 'dev@oksbi', 'Dev P');
select t.expect_error($$insert into public.profiles (id, display_name, upi_id, upi_name) values ('user_x','X','x@ybl','X')$$, 'row-level security');
select t.expect_error($$update public.profiles set upi_id = 'Bad@YBL' where id = 'user_d'$$, 'check constraint');
select t.expect_error($$update public.profiles set deleted_at = now() where id = 'user_d'$$, 'permission denied');

-- 2. Rooms and joining
select t.as_user('user_a');
insert into t.ids select 'goa', (public.create_room('Goa trip', '🏖️')).id;
reset role; select set_config('t.goa', (select invite_code from public.rooms where name='Goa trip'), false); set role authenticated;
select t.as_user('user_b'); select public.join_room(' ' || lower(current_setting('t.goa')) || ' ');
select t.as_user('user_c'); select public.join_room(current_setting('t.goa'));
select t.as_user('user_d');
select t.ok((select count(*) from public.rooms) = 0, 'outsider sees no rooms');
select t.ok((select count(*) from public.messages) = 0, 'outsider sees no messages');
select t.ok((select count(*) from public.profiles) = 1, 'outsider sees only own profile');
select t.ok((select member_count from public.room_preview(current_setting('t.goa'))) = 3, 'preview shows 3 members');
select t.ok(public.join_room('ZZZZZZ') is null, 'unknown code returns null (app shows: no room with that code)');
select t.as_user('user_b');
select t.expect_error($$update public.rooms set name = 'x'$$, 'permission denied');  -- no update policy: 0 rows or denied
select t.expect_error($$select public.update_room((select v from t.ids where k='goa'), 'Hacked', null)$$, 'not_owner');
select t.expect_error($$insert into public.messages (room_id, sender_id, kind, body) values ((select v from t.ids where k='goa'), 'user_a', 'text', 'spoof')$$, 'row-level security');
insert into public.messages (room_id, sender_id, kind, body) values ((select v from t.ids where k='goa'), 'user_b', 'text', 'Hi all');
select t.ok((select count(*) from public.profiles) = 3, 'member sees co-members only');

-- 3. Bills
select t.expect_error($$insert into public.expenses (room_id, paid_by, title, amount_paise, split_type, created_by) values ((select v from t.ids where k='goa'), 'user_b', 'x', 100, 'equal', 'user_b')$$, 'permission denied');
select t.as_user('user_a');
select public.create_expense((select v from t.ids where k='goa'), 'Villa', 100000, 'user_a', 'equal',
  '[{"user_id":"user_a","share_paise":33334},{"user_id":"user_b","share_paise":33333},{"user_id":"user_c","share_paise":33333}]',
  'stay', null, null, null, 0, null, '11111111-1111-1111-1111-111111111111');
select t.ok((select public.create_expense((select v from t.ids where k='goa'), 'Villa', 100000, 'user_a', 'equal',
  '[{"user_id":"user_a","share_paise":33334},{"user_id":"user_b","share_paise":33333},{"user_id":"user_c","share_paise":33333}]',
  'stay', null, null, null, 0, null, '11111111-1111-1111-1111-111111111111')) = (select id from public.expenses limit 1), 'retry with same client_request_id makes no duplicate');
select t.ok((select count(*) from public.expenses) = 1, 'one bill');
select t.expect_error($$select public.create_expense((select v from t.ids where k='goa'), 'Bad', 1000, 'user_a', 'exact', '[{"user_id":"user_a","share_paise":500},{"user_id":"user_b","share_paise":400}]')$$, 'shares_do_not_add_up');
select t.expect_error($$select public.create_expense((select v from t.ids where k='goa'), 'Bad', 1000, 'user_a', 'exact', '[{"user_id":"user_a","share_paise":500},{"user_id":"user_d","share_paise":500}]')$$, 'share_user_not_member');
select t.expect_error($$select public.create_expense((select v from t.ids where k='goa'), 'Bad', 1000, 'user_a', 'exact', '[{"user_id":"user_a","share_paise":1500},{"user_id":"user_b","share_paise":-500}]')$$, 'bad_share');
select t.expect_error($$select public.create_expense((select v from t.ids where k='goa'), 'Bad', 1000, 'user_a', 'percent', '[{"user_id":"user_a","share_paise":500,"percent_bp":4000},{"user_id":"user_b","share_paise":500,"percent_bp":5000}]')$$, 'percent_not_100');
select t.expect_error($$select public.create_expense((select v from t.ids where k='goa'), 'Food', 58800, 'user_a', 'items', '[{"user_id":"user_a","share_paise":23100},{"user_id":"user_b","share_paise":23100},{"user_id":"user_c","share_paise":12600}]', 'food', null, null, '[{"name":"Paneer","amount_paise":32000,"user_ids":["user_a","user_b"]}]', 2800)$$, 'pro_required');
select t.ok((select net_paise from public.room_balances where user_id = 'user_a') = 66666, 'Asha is owed ₹666.66');
select t.ok((select net_paise from public.room_balances where user_id = 'user_b') = -33333, 'Bilal owes ₹333.33');
select t.as_user('user_b');
select t.expect_error($$select public.delete_expense((select id from public.expenses limit 1))$$, 'not_creator');

-- 4. Payments
insert into t.ids select 'p1', public.record_payment((select v from t.ids where k='goa'), 'user_a', 33333, 'upi');
select t.ok((select to_upi_id from public.payments) = 'asha@okaxis', 'payment keeps a copy of the UPI ID');
select t.ok((select net_paise from public.room_balances where user_id = 'user_b') = -33333, 'pending payment does not change balances');
select t.expect_error($$select public.confirm_payment((select v from t.ids where k='p1'), true)$$, 'not_receiver');
select t.expect_error($$select public.leave_room((select v from t.ids where k='goa'))$$, 'not_settled');
select t.as_user('user_a');
select t.ok(public.confirm_payment((select v from t.ids where k='p1'), true) = 'confirmed', 'receiver confirms');
select t.ok(public.confirm_payment((select v from t.ids where k='p1'), true) = 'confirmed', 'confirming twice is harmless');
select t.ok((select net_paise from public.room_balances where user_id = 'user_b') = 0, 'Bilal settled');
select t.ok((select net_paise from public.room_balances where user_id = 'user_a') = 33333, 'Asha still owed by Chitra');
select t.ok((select sum(net_paise) from public.room_balances) = 0, 'balances add up to zero');
select public.record_cash_received((select v from t.ids where k='goa'), 'user_c', 33333, 'cash at dinner');
select t.ok((select net_paise from public.room_balances where user_id = 'user_c') = 0, 'cash received settles Chitra');
select t.expect_error($$select public.record_payment((select v from t.ids where k='goa'), 'user_a', 100, 'upi')$$, 'check constraint');

-- 5. Leaving, owner handover
select t.as_user('user_a'); select public.leave_room((select v from t.ids where k='goa'));
select t.as_user('user_b');
select t.ok((select role from public.room_members where user_id = 'user_b') = 'owner', 'earliest member becomes owner');
select t.ok((select upi_id from public.room_people((select v from t.ids where k='goa')) where user_id = 'user_a') is null, 'former member UPI hidden');
select t.ok((select display_name from public.room_people((select v from t.ids where k='goa')) where user_id = 'user_a') = 'Asha', 'former member name still shown');

-- 6. Room limit and Pro
select t.as_user('user_d');
select public.create_room('R1'); select public.create_room('R2'); select public.create_room('R3');
select t.expect_error($$select public.create_room('R4')$$, 'room_limit_reached');
select t.ok((select room_limit from public.my_plan()) = 3 and (select active_rooms from public.my_plan()) = 3, 'my_plan shows 3 of 3');
select t.expect_error($$insert into public.subscriptions (user_id, status, razorpay_subscription_id, pro_until) values ('user_d','active','sub_x', now() + interval '30 days')$$, 'permission denied');
reset role;
insert into public.subscriptions (user_id, status, razorpay_subscription_id, pro_until) values ('user_d','active','sub_TEST', now() + interval '30 days');
set role authenticated;
select t.as_user('user_d');
select public.create_room('R4');
select t.ok((select is_pro from public.my_plan()), 'Pro after webhook row');
insert into t.ids select 'r1', id from public.rooms where name = 'R1';
reset role; insert into public.profiles (id, display_name, upi_id, upi_name) values ('user_e','Esha','esha@ibl','Esha T'); set role authenticated;
reset role; select set_config('t.code', (select invite_code from public.rooms where name='R1'), false); set role authenticated;
select t.as_user('user_e'); select public.join_room(current_setting('t.code'));
select t.as_user('user_d');
select public.create_expense((select v from t.ids where k='r1'), 'Dinner', 58800, 'user_d', 'items',
  '[{"user_id":"user_d","share_paise":35100},{"user_id":"user_e","share_paise":23700}]', 'food', null, null,
  '[{"name":"Paneer","amount_paise":32000,"user_ids":["user_d","user_e"]},{"name":"Dal","amount_paise":18000,"user_ids":["user_d","user_e"]},{"name":"Coke","amount_paise":6000,"user_ids":["user_d"]}]', 2800);
select t.ok((select count(*) from public.expense_items) = 3, 'Pro item split saved');
select t.ok((select count(*) from public.get_spending_summary('2026-01-01','2026-12-31')) >= 1, 'Pro sees spending summary');
select t.as_user('user_e');
select t.expect_error($$select * from public.get_spending_summary('2026-01-01','2026-12-31')$$, 'pro_required');

-- 7. Recurring bill (runs as cron, i.e. table owner)
select t.as_user('user_d');
insert into t.ids select 'rb', public.create_recurring_bill((select v from t.ids where k='r1'), 'Wifi', 100001, 'user_d', 'equal',
  '[{"user_id":"user_d"},{"user_id":"user_e"}]', 5, 'utilities');
reset role;
update public.recurring_bills set next_run_on = (now() at time zone 'Asia/Kolkata')::date;
select t.ok(public.run_recurring_bills() = 1, 'recurring bill added once');
select t.ok(public.run_recurring_bills() = 0, 'rerun adds nothing');
select t.ok((select string_agg(s.user_id || '=' || s.share_paise, ',' order by s.user_id) from public.expense_shares s join public.expenses e on e.id = s.expense_id where e.title = 'Wifi') = 'user_d=50001,user_e=50000', 'equal split matches money.ts tie-break');
update public.subscriptions set pro_until = now() - interval '1 day';
update public.recurring_bills set next_run_on = (now() at time zone 'Asia/Kolkata')::date;
select public.run_recurring_bills();
select t.ok((select paused_reason from public.recurring_bills) = 'pro_ended', 'paused when Pro ends');

-- 8. Join rate limit
set role authenticated;
select t.as_user('user_c');
do $$ begin for i in 1..19 loop perform public.join_room('ZZZZZZ'); end loop; end $$;  -- plus the 1 real join earlier = 20
select t.expect_error($$select public.join_room('ZZZZZZ')$$, 'too_many_join_attempts');

-- 9. Delete account
select t.as_user('user_b'); select public.delete_my_account();
select t.ok((select display_name from public.profiles where id = 'user_b') = 'Deleted user', 'account anonymised');
reset role;
select 'ALL TESTS PASSED' as result;
```

### Local stand-in for Supabase (your own computer only)

```sql
create schema extensions; create extension pgcrypto with schema extensions;
-- Local stand-in for what Supabase already provides. NOT part of Hisaab's migrations.
do $$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; end if; end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create publication supabase_realtime;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, owner_id text, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects to anon, authenticated, service_role;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$ insert into cron.job values (job_name, schedule, command) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint $$;
```
