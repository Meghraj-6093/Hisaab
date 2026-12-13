# Hisaab: testing and QA plan

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

This doc says how to test Hisaab at every level: unit tests for the money library, database tests for the rules and RPC functions, API tests for the Vercel functions in /api, and manual tests on real phones. It also has step-by-step test scripts for each build phase, the checks that must pass before moving to the next phase, a bug report template, a regression list and a release checklist for every APK. When this doc disagrees with another Doc, the other Doc wins on its own topic: **Hisaab: database schema and security rules** wins on tables, functions and error codes; **Hisaab: money rules and settle-up algorithm** wins on the maths; **Hisaab: product requirements (PRD)** wins on behaviour; **Hisaab: design and UX spec** wins on screens and wording; **Hisaab: system architecture** wins on file layout, API shapes and env vars.

## How to use this doc with an AI coding assistant

- Paste this doc together with the build prompt for the current phase. Ask the assistant to write the tests for that phase in the same step as the code, not afterwards.
- Give it one section at a time, for example: "Create tests/money.test.ts with every case in section 2.3 of the QA plan. Use the exact inputs and expected outputs. Do not change lib/money.ts to make a test pass; tell me if a test fails."
- Expected values in this doc were computed by running the real /lib/money.ts. If a test fails, the code changed, not the table. Ask the assistant to explain the failure before fixing anything.
- For database tests, ask the assistant to add new checks to supabase/tests/test\_rls.sql using the same helpers (t.as\_user, t.ok, t.expect\_error) and never to weaken an existing check.
- For manual tests, keep this doc open on your laptop and tick each step. Anything that fails goes into a bug report (section 9) before you fix it.
- Never paste real keys into the assistant or into test files. Use placeholder names like RAZORPAY\_WEBHOOK\_SECRET and keep real values in .env.local, Vercel and EAS only.

## 1. Test levels and tools

| Level | What it covers | Tool | Where the files live | When to run |
| --- | --- | --- | --- | --- |
| Unit | lib/money.ts, lib/upi.ts, lib/ids.ts, lib/errors.ts (dbErrorText) | Vitest (recommended) or Jest with the jest-expo preset | tests/\*.test.ts | Every change to lib/, before every APK |
| Database | RLS, RPC functions, triggers, limits, recurring bills, delete account | psql running supabase/tests/test\_rls.sql | supabase/tests/ | After every migration, before applying it to the real project |
| API | Every /api function: auth, validation, Razorpay webhook, cron, hooks, scan, delete | Vitest with mocks, plus curl against a Vercel preview | tests/api/*.test.ts and scripts/*.sh | Every change in /api, before promoting to production |
| Manual | Real phones, real UPI apps, push, links, Razorpay test mode | Your phones and this doc | This doc (section 7) | End of every phase and before every APK |

**Important:** never put test files inside /api. Vercel turns every file in /api (except files in folders starting with an underscore, like /api/\_lib) into a function. Keep API tests in tests/api/. Also keep tests out of app/, because Expo Router treats every file there as a screen.

### 1.1 Vitest setup (recommended)

Vitest runs TypeScript directly and does not need React Native, so it is fast for lib/ and /api.

```bash
npm i -D vitest
```

vitest.config.ts in the repo root:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
```

package.json scripts:

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "test:db": "bash supabase/tests/run_all.sh && psql -h /tmp/pg -p 5433 -U postgres -d hx -v ON_ERROR_STOP=1 -f supabase/tests/test_rls.sql"
  }
}
```

If tsconfig.json extends expo/tsconfig.base, Vitest still works. Add tests/ to the include list so the editor type-checks the tests.

### 1.2 Jest alternative (only if you later test React Native components)

```bash
npx expo install jest-expo jest @types/jest --dev
```

jest.config.js:

```js
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/**/*.test.ts?(x)'],
};
```

The test files in this doc use describe/it/expect, which work in both runners. With Jest, drop the `import { describe, it, expect } from 'vitest'` line. Pick one runner; do not run both.

## 2. Unit tests for lib/money.ts

Money is integer paise everywhere. These tests lock the exact behaviour the database and the API rely on. The file /lib/money.ts is shared by the app and /api, so one set of tests covers both.

### 2.1 Rules the tests prove

- Every amount is a whole number of paise (formatINR(1.5) throws "Not whole paise: 1.5").
- Leftover paise go one each to members sorted by **plain string sort** of Clerk ids (JavaScript `<` on strings, the same as SQL collate "C"). Uppercase letters sort before lowercase, so "user\_B" comes before "user\_a". Do not use localeCompare.
- Percent and proportional splits use the largest remainder method; ties go by plain string sort.
- Settled means |net| < 100 paise. Settle-up gives at most n-1 transfers and ignores nets under ₹1.

### 2.2 Example test file

tests/money.test.ts (start of the file; add every row from 2.3 the same way):

```ts
import { describe, it, expect } from 'vitest';
import {
  parseRupeesToPaise, formatINR, toUpiAmount, splitEqual, checkExact, splitPercent,
  splitItems, settleUp, netLabel, isValidUpiId, buildUpiLink, MAX_BILL_PAISE,
} from '../lib/money';

describe('splitEqual', () => {
  it('gives the extra paisa to the first id in plain string order', () => {
    expect(splitEqual(100000, ['user_c', 'user_a', 'user_b'])).toEqual({
      user_a: 33334, user_b: 33333, user_c: 33333,
    });
  });
  it('sorts uppercase before lowercase (plain sort, not locale)', () => {
    expect(splitEqual(1, ['user_a', 'user_B'])).toEqual({ user_B: 1, user_a: 0 });
  });
});

describe('settleUp', () => {
  it('matches biggest debtor with biggest creditor', () => {
    expect(settleUp({ user_a: 150000, user_b: -50000, user_c: -70000, user_d: -30000 })).toEqual([
      { from: 'user_c', to: 'user_a', amountPaise: 70000 },
      { from: 'user_b', to: 'user_a', amountPaise: 50000 },
      { from: 'user_d', to: 'user_a', amountPaise: 30000 },
    ]);
  });
});

describe('buildUpiLink', () => {
  it('normalises the UPI ID and encodes the rest', () => {
    expect(buildUpiLink({ upiId: ' Riya@OKAXIS ', payeeName: 'Riya Shah', amountPaise: 42000, note: 'Goa trip - Hisaab' }))
      .toBe('upi://pay?pa=riya@okaxis&pn=Riya%20Shah&am=420.00&cu=INR&tn=Goa%20trip%20-%20Hisaab');
  });
});
```

Tip: for each table below, use `it.each` with the rows so adding a case is one line.

### 2.3 Test cases with exact expected outputs

#### parseRupeesToPaise(input)

It strips ₹, commas and spaces, then allows up to 7 rupee digits and up to 2 decimals. It does not check the bill range; the caller must also check 1 <= paise <= MAX\_BILL\_PAISE (100000000).

| Input | Expected | Note |
| --- | --- | --- |
| "450" | 45000 |  |
| "450.5" | 45050 | one decimal means 50 paise |
| "450.50" | 45050 |  |
| "1,250.5" | 125050 | commas removed |
| "₹ 99" | 9900 | ₹ and space removed |
| "0.05" | 5 |  |
| "5." | 500 | trailing dot allowed |
| "10,00,000" | 100000000 | exactly the max bill |
| "0" | 0 | parses, but caller must reject (bill min is ₹0.01) |
| "9999999.99" | 999999999 | parses, but caller must reject (over MAX\_BILL\_PAISE) |
| "1.234" | null | 3 decimals |
| ".5" | null | needs a digit before the dot |
| "12345678" | null | 8 rupee digits |
| "-5" | null | no negatives |
| "1e3" | null | no exponent |
| "abc" | null |  |
| "" | null |  |

#### formatINR(paise) and toUpiAmount(paise)

| Input | formatINR | toUpiAmount |
| --- | --- | --- |
| 42000 | "₹420" | "420.00" |
| 45000 | "₹450" |  |
| 42050 | "₹420.50" |  |
| 33333 | "₹333.33" | "333.33" |
| 99999 | "₹999.99" |  |
| 100 | "₹1" |  |
| 5 | "₹0.05" | "0.05" |
| 1 |  | "0.01" |
| 0 | "₹0" |  |
| 123456789 | "₹12,34,567.89" (Indian grouping) |  |
| 100000000 | "₹10,00,000" |  |
| -33333 | "₹333.33" (always positive; callers word the direction) |  |
| 1.5 | throws "Not whole paise: 1.5" |  |

#### splitEqual(amount, userIds)

| Amount | Ids (as passed) | Expected |
| --- | --- | --- |
| 100000 (₹1,000) | user\_c, user\_a, user\_b | { user\_a: 33334, user\_b: 33333, user\_c: 33333 } |
| 100 | user\_b, user\_a, user\_c | { user\_a: 34, user\_b: 33, user\_c: 33 } |
| 100001 | user\_e, user\_d | { user\_d: 50001, user\_e: 50000 } (same as the recurring Wifi bill in test\_rls.sql) |
| 45000 | a, b, c | { a: 15000, b: 15000, c: 15000 } |
| 1000 | user\_B, user\_a | { user\_B: 500, user\_a: 500 } |
| 1 | user\_a, user\_B | { user\_B: 1, user\_a: 0 } (uppercase first) |
| 100000 | user\_a, user\_a, user\_b | { user\_a: 50000, user\_b: 50000 } (duplicates removed) |
| 100 | (empty list) | throws "Pick at least one person" |

Also assert for every case that the shares add up to the amount.

#### checkExact(amount, shares)

| Amount | Shares | Expected |
| --- | --- | --- |
| 1000 | { a: 600, b: 400 } | { ok: true } |
| 1000 | { a: 500, b: 400 } | { ok: false, leftPaise: 100 } (₹1 still to assign) |
| 1000 | { a: 600, b: 500 } | { ok: false, leftPaise: -100 } (₹1 too much) |

#### splitPercent(amount, basisPoints)

Percent is in basis points: 12.5% = 1250. They must total 10000.

| Amount | Basis points | Expected |
| --- | --- | --- |
| 10000 | { user\_a: 5000, user\_b: 2500, user\_c: 2500 } | { user\_a: 5000, user\_b: 2500, user\_c: 2500 } |
| 100000 | { user\_a: 3333, user\_b: 3333, user\_c: 3334 } | { user\_a: 33330, user\_b: 33330, user\_c: 33340 } |
| 99999 | { user\_a: 3333, user\_b: 3333, user\_c: 3334 } | { user\_a: 33330, user\_b: 33330, user\_c: 33339 } |
| 101 | { user\_a: 5000, user\_b: 5000 } | { user\_a: 51, user\_b: 50 } (tie goes by id) |
| 1000 | { user\_a: 1250, user\_b: 8750 } | { user\_a: 125, user\_b: 875 } |
| 1000 | { a: 5000, b: 4000 } | throws "Percentages must add up to 100%" |

#### splitItems(items, extraPaise) (Pro, phase 5)

Each item is split equally among its people, then the extra (tax or service; negative for a discount) is split in proportion to item subtotals.

| Case | Items | Extra | Expected |
| --- | --- | --- | --- |
| Dinner for 3 | Paneer tikka 32000 \[user\_a, user\_b\]; Dal 18000 \[user\_a, user\_b, user\_c\]; Coke 6000 \[user\_c\] | 2800 | total 58800; { user\_a: 23100, user\_b: 23100, user\_c: 12600 } |
| Dinner for 2 | Paneer 32000 \[user\_d, user\_e\]; Dal 18000 \[user\_d, user\_e\]; Coke 6000 \[user\_d\] | 2800 | total 58800; { user\_d: 32550, user\_e: 26250 } |
| Discount | A 10000 \[user\_a\]; B 20000 \[user\_b\] | -3001 | total 26999; { user\_a: 9000, user\_b: 17999 } |
| No people | Tea 100 \[\] | 0 | throws "Pick who had Tea" |

Assert that the shares always add up to total.

#### settleUp(nets)

Positive = gets back, negative = owes. Nets must add up to 0.

| Nets | Expected transfers (in order) |
| --- | --- |
| { user\_a: 150000, user\_b: -50000, user\_c: -70000, user\_d: -30000 } | user\_c to user\_a 70000; user\_b to user\_a 50000; user\_d to user\_a 30000 |
| { user\_a: 66666, user\_b: -33333, user\_c: -33333 } (Villa bill) | user\_b to user\_a 33333; user\_c to user\_a 33333 (tie by id) |
| { user\_a: 60000, user\_b: 20000, user\_c: -30000, user\_d: -50000 } | user\_d to user\_a 50000; user\_c to user\_b 20000; user\_c to user\_a 10000 |
| { user\_a: 100050, user\_b: -100000, user\_c: -50 } | user\_b to user\_a 100000 (the 50 paise are ignored) |
| { user\_a: 99, user\_b: -99 } | \[\] (both under ₹1, already settled) |
| { user\_a: 0, user\_b: 0 } | \[\] |
| { a: 100, b: -50 } | throws "Nets must add up to 0, got 50" |

Also assert: number of transfers <= number of non-settled people minus 1.

#### netLabel(net)

| Net | Expected |
| --- | --- |
| -30000 | { kind: 'owe', text: 'You owe ₹300' } |
| 30000 | { kind: 'getBack', text: 'You get back ₹300' } |
| -100 | { kind: 'owe', text: 'You owe ₹1' } |
| 99, -99, 0 | { kind: 'settled', text: "You're settled up" } |

#### isValidUpiId(value)

The value is trimmed and lowercased first. The rule: 2+ characters from a-z 0-9 . \_ - before the @, then 2 to 64 letters after it. The database uses the same rule ('^\[a-z0-9.\_-\]{2,}@\[a-z\]{2,64}$' plus a 256 length check on the first part, because Postgres regex can't count past 255).

| Valid (true) | Invalid (false) |
| --- | --- |
| "9876543210@ybl" | "a@b" (both parts too short) |
| "asha@okaxis" | "x@ybl" (1 character before @) |
| "meghraj.r@okhdfcbank" | "riya" (no @) |
| " Riya@OKAXIS " (trimmed and lowercased) | "riya@" |
| "riya\_k-1.s@paytm" | "@ybl" |
|  | "riya@ok-axis" (hyphen after @) |
|  | "riya@1bank" (digit after @) |
|  | "ri ya@ybl" (space) |
|  | "riya@y" (1 letter after @) |

#### buildUpiLink(params)

| Input | Expected |
| --- | --- |
| upiId " Riya@OKAXIS ", payeeName "Riya Shah", amountPaise 42000, note "Goa trip - Hisaab" | upi://pay?pa=riya@okaxis&pn=Riya%20Shah&am=420.00&cu=INR&tn=Goa%20trip%20-%20Hisaab |
| upiId "asha@okaxis", payeeName "Asha K", amountPaise 33333, note "Hisaab: Goa trip" | upi://pay?pa=asha@okaxis&pn=Asha%20K&am=333.33&cu=INR&tn=Hisaab%3A%20Goa%20trip |
| upiId "bad" | throws "Invalid UPI ID" |

Also test: pa is never percent-encoded (the @ stays as @, because some UPI apps do not decode %40), pn and tn are cut to 50 characters, and am always has 2 decimals.

### 2.4 Other lib files to unit test

| File | What to test |
| --- | --- |
| lib/upi.ts | Android package names map exactly: GPay com.google.android.apps.nbu.paisa.user, PhonePe com.phonepe.app, Paytm net.one97.paytm, BHIM in.org.npci.upiapp. The QR value equals the buildUpiLink output. |
| lib/ids.ts | Invite code normaliser: " ab12cd " becomes "AB12CD"; valid alphabet is A-H J-N P-Z 2-9 (no I, O, 0, 1); length 6. Parsing hisaab://join?code=AB12CD and https://SITE\_URL/join.html?code=AB12CD both give "AB12CD". |
| lib/errors.ts | dbErrorText maps every error code in the schema doc's error-codes table to its app wording, and an unknown code gives the generic message. Write one test that loops over the full list of codes so a new code without wording fails the test. |

The database error codes the app must word (from the migrations): not\_signed\_in, no\_profile, not\_a\_member, not\_owner, not\_creator, room\_not\_found, room\_archived, room\_limit\_reached, too\_many\_join\_attempts, too\_many\_messages, shares\_required, duplicate\_share\_user, share\_user\_not\_member, bad\_share, all\_shares\_zero, percent\_required, percent\_not\_100, shares\_do\_not\_add\_up, items\_required, item\_needs\_people, items\_do\_not\_add\_up, bad\_receipt\_path, expense\_not\_found, payer\_not\_member, payment\_not\_found, payment\_already\_decided, not\_payer, not\_receiver, not\_settled, member\_not\_settled, room\_not\_settled, use\_leave\_room, bad\_push\_token, pro\_required, bad\_date\_range, not\_found.

## 3. Database tests

The file supabase/tests/test\_rls.sql runs after migrations 001 to 005 on a **throwaway** database. It acts as different users (user\_a Asha, user\_b Bilal, user\_c Chitra, user\_d Dev, user\_e Esha) by setting request.jwt.claims, and checks every rule. It stops at the first failure. It creates a schema t and fake profiles, so never run it on the real project.

### 3.1 Option A: local Postgres 16 (fastest)

The file 000\_supabase\_stub.sql is a local stand-in for what Supabase already gives you (roles anon, authenticated, service\_role; auth.jwt(); storage and cron stubs). Run it only locally, never on Supabase.

```bash
# one time
sudo apt install postgresql-16        # or use the Postgres 16 installer on Windows
mkdir -p /tmp/pg /tmp/pgdata
/usr/lib/postgresql/16/bin/initdb -D /tmp/pgdata -U postgres --auth=trust
/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pgdata -o "-k /tmp/pg -p 5433" -l /tmp/pg.log start

# every run (from supabase/tests, with 000..005 copied or symlinked next to run_all.sh)
bash run_all.sh
psql -h /tmp/pg -p 5433 -U postgres -d hx -v ON_ERROR_STOP=1 -f test_rls.sql
```

run\_all.sh drops and recreates the database hx, then runs 000\_supabase\_stub.sql, 001\_phase1.sql, 002\_bills.sql, 003\_payments.sql, 004\_phase4.sql and 005\_pro.sql in order, printing "ran \<file>" after each. It does not run test\_rls.sql itself; the second command does. On Windows, run these in WSL or Git Bash.

**Pass means:** a PASS notice per check and the last line `ALL TESTS PASSED`. Any `FAIL ...` line stops the run and names the check.

### 3.2 Option B: throwaway Supabase project or branch "hisaab-test"

Use this to test the real Supabase pieces (third-party auth, storage policies, pg\_cron, Realtime).

1. Create a Supabase branch or a separate free project named hisaab-test. Never use the production project.
2. Enable the pg\_cron extension (Database, Extensions) before running 005.
3. Run 001 to 005 in order (SQL editor, or `supabase db push` against the test project). Do **not** run 000.
4. Run the test with psql using the test project's direct connection string as the postgres user (test\_rls.sql uses `\set` and `set role`, which need psql, not the SQL editor):

```bash
psql "$HISAAB_TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/test_rls.sql
```

5. Delete the branch or reset the project after testing, or keep it as the test backend for the Vercel preview.

### 3.3 What the existing checks cover

| Section | Checks (expected result) |
| --- | --- |
| 1. Profiles | Cannot create a profile for another id (row-level security); uppercase UPI ID refused (check constraint); cannot set deleted\_at (permission denied) |
| 2. Rooms and joining | Outsider sees no rooms, no messages, only own profile; room\_preview shows 3 members; unknown code returns null; non-owner update refused (permission denied, not\_owner); spoofed sender refused (row-level security); member sees co-members only |
| 3. Bills | Direct insert refused; same client\_request\_id makes no duplicate; shares\_do\_not\_add\_up; share\_user\_not\_member; bad\_share; percent\_not\_100; item split without Pro gives pro\_required; Asha owed 66666, Bilal owes -33333; non-creator delete gives not\_creator |
| 4. Payments | Payment keeps a copy of the UPI ID; pending payment does not change balances; payer cannot confirm (not\_receiver); cannot leave while not settled; receiver confirms, twice is harmless; balances add up to zero; cash received settles at once; paying yourself refused |
| 5. Leaving | Earliest member becomes owner; former member's UPI hidden but name still shown |
| 6. Room limit and Pro | 4th active room gives room\_limit\_reached; my\_plan shows 3 of 3; user cannot write subscriptions; Pro after webhook row; Pro item split saved; Pro sees spending summary; free user gets pro\_required |
| 7. Recurring | run\_recurring\_bills() adds once, rerun adds 0; equal split gives user\_d=50001,user\_e=50000; paused with pro\_ended when Pro ends |
| 8. Join rate limit | 21st join attempt in an hour gives too\_many\_join\_attempts |
| 9. Delete account | Profile becomes "Deleted user" |

Note on counting: the schema doc calls this 51 checks. You see one PASS notice per t.ok or t.expect\_error call (about 50) plus the final ALL TESTS PASSED line. Judge by the final line, not by counting.

While building phase by phase, the full file needs all five migrations. During phases 1 to 4, either run 001 to 005 anyway on the throwaway DB, or comment out the sections for later phases and turn them back on when their migration exists.

### 3.4 How to add a check

Add new checks at the end of the right section, using the same helpers:

```sql
select t.as_user('user_b');
select t.expect_error($$insert into public.messages (room_id, sender_id, kind, body)
  values ((select v from t.ids where k='goa'), 'user_b', 'text', '')$$, 'check constraint');
select t.ok((select count(*) from public.messages where body = 'Hi all') = 1, 'Bilal message saved once');
```

### 3.5 Extra database checks to add per phase

| Phase | Check | Expected |
| --- | --- | --- |
| 1 | Message body '' and a 2001-character body | check constraint |
| 1 | Message of exactly 2000 characters | saved |
| 1 | Display name of 41 characters; room name of 41 characters | check constraint |
| 1 | UPI ID with 257 characters before @ | check constraint |
| 1 | join\_room(' ab12cd ') with spaces and lowercase | joins (normalised) |
| 1 | join\_room twice for a member | returns the room id, no second "joined" message |
| 1 | Realtime: messages table is in publication supabase\_realtime | true (select from pg\_publication\_tables) |
| 2 | Title '' and 81 characters; note 501 characters | check constraint |
| 2 | amount\_paise 0 and 100000001 | check constraint |
| 2 | Same user twice in p\_shares | duplicate\_share\_user |
| 2 | Percent split with a share missing percent\_bp | percent\_required |
| 2 | All shares 0 | all\_shares\_zero |
| 2 | Empty p\_shares | shares\_required |
| 2 | Payer not a member | payer\_not\_member |
| 2 | update\_expense by non-creator | not\_creator |
| 2 | Deleted bill no longer counts in room\_balances | net back to before |
| 2 | Bill in an archived room | room\_archived |
| 3 | UPI payment of 99 paise and of 10000001 paise (over ₹1,00,000) | check constraint |
| 3 | Cash of ₹10,00,001 | check constraint |
| 3 | confirm\_payment(id, false) | returns 'rejected', balances unchanged |
| 3 | cancel\_payment by someone other than the payer | not\_payer |
| 3 | cancel\_payment after confirm | payment\_already\_decided |
| 3 | record\_payment retried with the same client\_request\_id | one row only |
| 3 | Outsider reads payments | 0 rows |
| 4 | 31st text message within one minute | too\_many\_messages |
| 4 | Message into an archived room | row-level security |
| 4 | rotate\_invite\_code by non-owner | not\_owner; after the owner rotates, the old code returns null |
| 4 | remove\_member on yourself | use\_leave\_room |
| 4 | remove\_member on someone not settled | member\_not\_settled |
| 4 | archive\_room while someone is not settled | room\_not\_settled |
| 4 | join\_room with the code of an archived room | null |
| 4 | save\_push\_token('abc', 'android') | bad\_push\_token |
| 4 | delete\_my\_account while owing in a room | not\_settled |
| 4 | After delete, push\_tokens for that user | 0 rows |
| 5 | Free user uploads to storage bucket receipts | refused by policy receipts\_upload |
| 5 | Pro non-member uploads to another room's folder | refused |
| 5 | get\_spending\_summary with to < from, or a range over 366 days | bad\_date\_range |
| 5 | Recurring bill with day\_of\_month 29 | check constraint |
| 5 | Item split where items plus extra do not equal the amount | items\_do\_not\_add\_up |
| 5 | Item with no people | item\_needs\_people |
| 5 | pg\_cron job hisaab-recurring-bills exists | 1 row in cron.job |
| 5 | Room limit: archiving one of 3 rooms frees a slot | create\_room works again |

Note: the existing item split check saves shares user\_d 35100 and user\_e 23700, but splitItems gives 32550 and 26250 for the same items. The check passes because the database only checks that items plus extra equal the amount and the shares add up. Change the test data to 32550 and 26250 so it matches money.ts, and make the app always send the splitItems() result.

## 4. API tests for /api

Two layers: fast Vitest tests that call each handler with mocks, and a few curl scripts run against a Vercel preview that points at hisaab-test.

### 4.1 Mocks

- **Clerk:** mock @clerk/backend so `verifyToken` returns `{ sub: 'user_test_a' }` for the token "good-token" and throws for anything else. requireUser(req) must then return the user id or send 401.
- **Supabase admin client** (api/\_lib/admin.ts): mock with a small fake that records calls (`from().upsert()`, `rpc()`, `storage.from().download()`), so tests can assert what was written.
- **Razorpay:** mock `fetch` to api.razorpay.com and return a fake subscription `{ id: 'sub_TEST123', short_url: 'https://rzp.io/i/test' }`.
- **Gemini:** mock fetch to return a fixed JSON reply, plus one bad reply (not JSON) and one slow reply (over 20 s).
- **Expo push:** mock fetch to https://exp.host/--/api/v2/push/send and return tickets, including one with `{ status: 'error', details: { error: 'DeviceNotRegistered' } }`.

Helper for a fake request that also works with readRawBody():

```ts
import { Readable } from 'node:stream';

export function makeReq(opts: { method?: string; headers?: Record<string, string>; body?: string }) {
  const req: any = Readable.from([Buffer.from(opts.body ?? '')]);
  req.method = opts.method ?? 'POST';
  req.headers = Object.fromEntries(Object.entries(opts.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  return req;
}

export function makeRes() {
  const res: any = { statusCode: 200, body: undefined as unknown, headers: {} as Record<string, string> };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.setHeader = (k: string, v: string) => { res.headers[k] = v; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  res.send = (b: unknown) => { res.body = b; return res; };
  res.end = (b?: unknown) => { res.body = b; return res; };
  return res;
}
```

Adjust makeRes to whatever api/\_lib/http.ts json() and sendError() call on the response.

Every error must have the shape `{ "error": { "code": "...", "message": "..." } }`. Put one shared assertion in tests/api/helpers.ts:

```ts
export function expectError(res: any, status: number, code: string) {
  expect(res.statusCode).toBe(status);
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
}
```

The API error codes below are the names these tests assume. If **Hisaab: system architecture** names them differently, use its names.

### 4.2 Cases per endpoint

| Endpoint | Case | Expected |
| --- | --- | --- |
| Any | GET on a POST-only route | 405, method\_not\_allowed |
| Any authed route | No Authorization header | 401, unauthenticated |
| Any authed route | Authorization: Bearer bad-token | 401, unauthenticated |
| POST /api/pro/subscribe | Good token, no active subscription | 200 { short\_url, subscription\_id }; Razorpay called with plan\_id RAZORPAY\_PLAN\_ID and notes containing the Clerk user id; row saved in subscriptions with status 'created' |
| POST /api/pro/subscribe | User already Pro and not cancelling | 409, already\_pro |
| POST /api/pro/subscribe | Razorpay returns 500 | 502, payment\_provider\_error; nothing saved |
| POST /api/pro/cancel | Active subscription | 200; Razorpay cancel called with cancel at cycle end; cancel\_at\_period\_end true; pro\_until unchanged |
| POST /api/pro/cancel | No subscription | 404, no\_subscription |
| POST /api/razorpay/webhook | Good signature, new event id, subscription.charged | 200; webhook\_events row saved; subscriptions status 'active' and pro\_until = current\_end (2027-01-12T00:00:00Z in the sample below) |
| POST /api/razorpay/webhook | Same x-razorpay-event-id sent again | 200; no second write (idempotent) |
| POST /api/razorpay/webhook | Bad or missing x-razorpay-signature | 400, bad\_signature; nothing written |
| POST /api/razorpay/webhook | Body changed by one byte after signing (for example re-serialised JSON) | 400, bad\_signature (proves the HMAC is over the RAW body) |
| POST /api/razorpay/webhook | Signature of a different length | 400, bad\_signature, no crash (timingSafeEqual needs equal lengths; check length first) |
| POST /api/razorpay/webhook | Each event: activated, charged, pending, halted, cancelled, completed | status set to that value; pro\_until from current\_end |
| POST /api/razorpay/webhook | Unknown event, for example payment.captured | 200, ignored but logged |
| POST /api/receipt/scan | Free user | 403, pro\_required |
| POST /api/receipt/scan | Pro user, not a member of room\_id | 403, not\_a\_member |
| POST /api/receipt/scan | path not starting with {room\_id}/ | 400, bad\_receipt\_path |
| POST /api/receipt/scan | 31st scan today | 429, scan\_limit\_reached |
| POST /api/receipt/scan | Gemini returns valid JSON | 200 { items: \[{ name, amount\_paise }\], ... } with integer paise; receipt\_scans row ok = true; no expense saved |
| POST /api/receipt/scan | Gemini returns junk | 422, scan\_failed; receipt\_scans row ok = false |
| POST /api/receipt/scan | Gemini takes longer than about 20 s | 504, scan\_timeout |
| POST /api/account/delete | User not settled somewhere | 409, not\_settled; Clerk user NOT deleted |
| POST /api/account/delete | Settled | 200; delete\_my\_account() called with the user's own token first; Clerk delete called only after it succeeds |
| GET /api/cron/reminders | No Authorization header | 401, unauthenticated |
| GET /api/cron/reminders | Wrong secret | 401, unauthenticated |
| GET /api/cron/reminders | Bearer CRON\_SECRET | 200 { sent: n }; one push per debtor owing >= ₹1 per room; text like "Friendly reminder from Asha: you owe ₹300"; reminder\_log rows |
| GET /api/cron/reminders | Run again straight away | 200 { sent: 0 } (once per room every remind\_every\_days) |
| GET /api/cron/reminders | Debtor owes 99 paise | no push |
| GET /api/cron/reminders | Pro user with auto\_remind false | no push |
| POST /api/hooks/message | Missing or wrong x-hisaab-hook-secret | 401, unauthenticated |
| POST /api/hooks/message | Good secret, text message | 200; push to every other member with a token, never to the sender |
| POST /api/hooks/message | Expo reports DeviceNotRegistered for a token | that token deleted from push\_tokens |

### 4.3 Sample Razorpay webhook with a computed signature

Use this to check your HMAC code. Secret (test only, not a real key): `whsec_local_test_only`. Body (exactly this string, no trailing newline):

```json
{"entity":"event","account_id":"acc_TEST","event":"subscription.charged","contains":["subscription"],"payload":{"subscription":{"entity":{"id":"sub_TEST123","entity":"subscription","plan_id":"plan_TEST","status":"active","current_start":1797033600,"current_end":1799712000,"notes":{"clerk_user_id":"user_test_a"}}}},"created_at":1797033700}
```

Expected x-razorpay-signature (hex HMAC-SHA256 of the raw body):

```
1c40e34b031e392d236a442b0893cee09299faaf30a314925e69d837707c3715
```

The same body with one extra space at the end gives `2f0e0839aa75afd4c2b21eefa7da8c07ec2d777adbe4cc7304cbc7d1f1e1261c`, so a handler that re-serialises JSON will fail. current\_start 1797033600 is 2026-12-12 00:00 UTC; current\_end 1799712000 is 2027-01-12 00:00 UTC. The notes key here is clerk\_user\_id; use whatever key /api/pro/subscribe writes.

In a Vitest test:

```ts
import crypto from 'node:crypto';
const secret = 'whsec_local_test_only';
process.env.RAZORPAY_WEBHOOK_SECRET = secret;
const sign = (b: string) => crypto.createHmac('sha256', secret).update(b).digest('hex');
const req = makeReq({ body, headers: { 'x-razorpay-signature': sign(body), 'x-razorpay-event-id': 'evt_TEST_1', 'content-type': 'application/json' } });
```

Against a Vercel preview (scripts/webhook-test.sh). The preview must use the test secret, never the live one:

```bash
BODY=$(tr -d '\n' < tests/fixtures/sub_charged.json)
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$RAZORPAY_WEBHOOK_SECRET" | sed 's/^.* //')
curl -i -X POST "$PREVIEW_URL/api/razorpay/webhook" \
  -H 'content-type: application/json' \
  -H "x-razorpay-signature: $SIG" \
  -H 'x-razorpay-event-id: evt_TEST_1' \
  --data-binary "$BODY"
# run the same command again: 200 and no second change
# change SIG to 'bad': 400 bad_signature
```

If the preview has Vercel deployment protection on, either test with `vercel dev` locally or add a protection bypass for the test.

### 4.4 Cron and hook from the command line

```bash
# no secret: expect 401
curl -i "$PREVIEW_URL/api/cron/reminders"
# with secret: expect 200 and { "sent": n }
curl -i -H "Authorization: Bearer $CRON_SECRET" "$PREVIEW_URL/api/cron/reminders"
# message hook without secret: expect 401
curl -i -X POST "$PREVIEW_URL/api/hooks/message" -H 'content-type: application/json' --data '{}'
```

## 5. Manual device tests: setup

- **People and phones:** you need at least two signed-in accounts on two different devices, for example Asha on Android phone 1 and Bilal on the iPhone. A third account (Chitra on Android phone 2) is needed for 3-person splits and owner handover.
- **Backend:** point test builds at hisaab-test (EXPO\_PUBLIC\_SUPABASE\_URL and the anon key of the test project, a Vercel preview for EXPO\_PUBLIC\_WEBAPP\_URL). Real UPI payments still move real money between your own accounts, so use ₹1.
- **Keep a test log:** date, build (versionCode or web deploy URL), device, result, bug link.
- **Times:** the phone shows times in IST. Cron times are in UTC in config (09:00 IST = '30 3 \* \* \*').

## 6. Test matrix

### 6.1 Devices and surfaces

| Surface | How to get it | Use it for | Cannot test here |
| --- | --- | --- | --- |
| Expo Go on iPhone | `npx expo start --tunnel`, scan the QR | Fast UI checks in phases 1 to 3, login, chat, bills | Push (none in Expo Go), hisaab:// deep links (Expo Go uses exp://), the real app icon |
| Android APK on phone 1 (newer Android) | EAS preview build, installed from the download site | Everything: deep links, push, UPI app choice, Save QR |  |
| Android APK on phone 2 (older or cheaper Android, small screen) | Same APK | Layout on small screens, slow phone, a second set of UPI apps |  |
| iPhone Safari web app from Home Screen | Open EXPO\_PUBLIC\_WEBAPP\_URL in Safari, Share, Add to Home Screen | iPhone users' real experience, sign-in, chat, pay via QR and copy | Push (none on iPhone web), choosing a UPI app |
| Desktop browser (Chrome) | EXPO\_PUBLIC\_WEBAPP\_URL | Quick checks, slow network throttling, export downloads | UPI links |

Note: the Home Screen web app on iPhone keeps its own storage, separate from Safari. Signing in inside Safari does not sign you in inside the Home Screen app, and links tapped in WhatsApp open in Safari, not in the Home Screen app.

### 6.2 UPI apps

| UPI app | Android package | Pay link (upi://pay) on Android | On iPhone | QR | Copy UPI ID |
| --- | --- | --- | --- | --- | --- |
| Google Pay | com.google.android.apps.nbu.paisa.user | Opens, but may refuse a person-to-person payment started from another app (security or limit error). Not a Hisaab bug. | Link may open one UPI app or do nothing | Works (scan from another phone, or open the saved QR image from the gallery inside GPay) | Always works |
| PhonePe | com.phonepe.app | Same as GPay: may refuse app-opened person-to-person links | Same | Works | Always works |
| Paytm | net.one97.paytm | Usually opens with UPI ID, name and amount filled in | Same | Works | Always works |
| BHIM | in.org.npci.upiapp | Usually opens with details filled in | Same | Works | Always works |

Record for each app and phone: did the app open, were UPI ID, name and amount filled, did the payment go through, and did "Did your payment go through?" appear on return. A refusal by GPay or PhonePe is expected; the test passes if QR and Copy UPI ID are shown clearly next to the Pay button.

### 6.3 Network

| Condition | How | Expected |
| --- | --- | --- |
| Offline | Airplane mode on the phone; Chrome DevTools Network, Offline | Clear offline message (design doc wording); a chat message shows as not sent with a retry; nothing is saved twice when you retry |
| Slow | Chrome DevTools Slow 3G; a weak signal on Android | Loaders show, buttons disable while saving, no double bills or payments if you tap twice |
| Back online | Turn airplane mode off | Chat catches up with messages sent while offline (refetch on reconnect or focus), balances refresh |
| App killed mid-save | Swipe the app away right after tapping Save | After reopening, the bill exists once or not at all, never twice (client\_request\_id) |

## 7. Manual test scripts per phase

Each step: what to do, then the expected result after the arrow. People: Asha (Android phone 1), Bilal (iPhone web app), Chitra (Android phone 2).

### Phase 1: sign in, onboarding, rooms, invite and join, chat, first APK, web app, download site

1. Open the app on Android (APK) and the iPhone web app. → Login screen with Google and email options.
2. Asha signs in with Google. → Signed in, goes to onboarding (first time).
3. Bilal signs in with an email code. → Code arrives by email; entering it signs in; goes to onboarding.
4. On onboarding, type UPI ID "x@ybl". → Inline error, Continue refused.
5. Type "riya@ok-axis", then "riya@1bank". → Both refused.
6. Type " Asha@OKAXIS " with display name Asha and UPI name Asha K. → Accepted and saved as "asha@okaxis".
7. Close and reopen the app. → Still signed in, goes straight to Rooms, not onboarding.
8. Asha creates room "Goa trip" with emoji 🏖️. → Room opens; a 6-character code using only A-H J-N P-Z 2-9 is shown.
9. Asha taps Share invite. → Share sheet with WhatsApp; text contains https://SITE\_URL/join.html?code=XXXXXX.
10. Chitra (APK installed) taps the link in WhatsApp. → join.html tries the intent link; the app opens on the join screen with the code filled in. If WhatsApp's in-app browser blocks it, Open in Chrome then works.
11. Chitra taps Join. → Room opens; chat shows "Chitra joined".
12. Bilal (iPhone) taps the same link. → join.html in Safari offers the web app and the APK, and shows the code. Bilal opens the Home Screen app, goes to Join and types " ab12cd " style input (lowercase, spaces). → Joins Goa trip.
13. Someone types the wrong code "ZZZZZZ". → "No room with that code" (design doc wording), no crash.
14. Asha sends "Hi". → Appears on Bilal's and Chitra's screens within about 2 seconds without refreshing.
15. Bilal and Chitra send 10 messages back and forth. → Same order on all phones, own messages on the right.
16. Try an empty message and a 2001-character paste. → Empty send disabled; more than 2000 characters refused.
17. Send 55 quick messages, then scroll up. → Older messages load in pages of 50.
18. Open https://SITE\_URL on Android and iPhone. → index.html shows the Android download (from latest.json) and the iPhone Add to Home Screen steps.
19. Install the APK fresh on phone 2 from the site. → Android asks to allow installs from the browser; app installs and opens.
20. Desktop: open EXPO\_PUBLIC\_WEBAPP\_URL/rooms directly and refresh. → App loads (vercel.json rewrite), no 404.

The free 3-room limit is enforced from migration 005, so it is tested in phase 5. The join attempt limit comes with migration 004, so it is tested in phase 4.

### Phase 2: bills, splits, balances

1. Asha adds "Villa" ₹1,000, paid by Asha, equal between Asha, Bilal, Chitra, category stay. → Saved; chat shows a bill card; one share is ₹333.34 (first id in plain sort), the others ₹333.33.
2. Each person opens Balances. → Asha sees "You get back ₹666.66" or ₹666.67 depending on whose id gets the extra paisa; Bilal and Chitra see "You owe ₹333.33" or ₹333.34.
3. Add "Dinner" ₹900 exact: 400, 300, 100. → Shows ₹100 still to assign; Save refused.
4. Fix to 400, 300, 200. → Saved.
5. Add "Cab" ₹1,000 percent 33.33 / 33.33 / 33.34. → Shares ₹333.30, ₹333.30, ₹333.40. A total other than 100% is refused.
6. Type amounts "0", "10,00,001", "1.234". → All refused; "10,00,000" accepted.
7. Title of 81 characters, note of 501 characters. → Refused (or input stops at the limit).
8. Use each category once (food, travel, stay, rent, utilities, groceries, shopping, fun, other). → Saved with the right icon.
9. Bilal tries to edit or delete Asha's bill. → Not allowed (not\_creator wording).
10. Asha edits Villa to ₹1,200. → Shares and balances update on all phones.
11. Asha deletes Dinner. → Bill removed from balances.
12. Tap Save twice fast on slow network. → Only one bill.
13. Check: the sum of everyone's net in the room is ₹0.

### Phase 3: payments, UPI, QR, copy, confirm, cash, settle-up

1. Bilal opens Settle up. → Suggested "Pay Asha ₹X"; at most n-1 transfers for the room.
2. A debtor on Android taps Pay. → Pay screen shows Asha's name, UPI ID, amount, Pay with UPI app, QR and Copy UPI ID.
3. Android: pay ₹1 through each installed UPI app (GPay, PhonePe, Paytm, BHIM) in turn. → App opens with details filled, or refuses (GPay or PhonePe). Record results in table 6.2.
4. Return to Hisaab after paying. → "Did your payment go through?" appears.
5. Answer Yes. → Payment shows as pending; balances unchanged.
6. Asha confirms (Got it). → Confirmed; balances update on both phones; settled people see "You're settled up".
7. Repeat, but Asha taps Not received. → Rejected; balances unchanged.
8. Make another pending payment and the payer cancels it. → Cancelled; receiver can no longer confirm it.
9. iPhone web app: show the QR and scan it with a UPI app on another phone. → Correct UPI ID, name and amount.
10. Android: Save QR to gallery, then open it from the gallery inside GPay. → Details read correctly.
11. Copy UPI ID. → Toast; pasting in a UPI app gives "asha@okaxis".
12. Asha records cash received ₹200 from Chitra. → Counts at once, no confirm step.
13. Try UPI payments of ₹0.50 and ₹1,00,001. → Refused (UPI range is ₹1 to ₹1,00,000; cash up to ₹10,00,000).
14. Asha changes UPI ID after a payment. → The old payment still shows the UPI ID used at the time.
15. Tap I've paid with the network off, then retry online. → Clear error, then one payment only.

### Phase 4: room management, push, delete account, update banner, join limit

1. Asha (owner) renames the room and changes the emoji. → Updated on all phones; non-owners do not see the option.
2. Asha taps New code. → New code shown; the old code now gives "No room with that code".
3. Asha removes Chitra while Chitra still owes. → Refused (member\_not\_settled wording). After Chitra settles, removal works and chat shows it.
4. Bilal tries to leave while not settled. → Refused (not\_settled wording). After settling, leave works; chat shows "Bilal left".
5. Owner Asha leaves (settled). → Earliest remaining member becomes owner; chat shows "\<name> is now the room owner".
6. Archive a room while someone is not settled. → Refused (room\_not\_settled). When all are settled, archive works; chat becomes read-only; its code no longer joins.
7. Asha's APK asks for notification permission; allow. → Token saved (check push\_tokens on hisaab-test).
8. Bilal sends a message while Asha's app is in the background. → Asha gets a push within a few seconds; the sender gets none.
9. Uninstall the APK on phone 2, then send a message. → No error; the dead token is removed after Expo reports DeviceNotRegistered.
10. Check Expo Go and the iPhone web app. → No push prompt, no errors.
11. Chitra types a wrong code 20 times within an hour. → Each shows "No room with that code". The 21st attempt, even with a right code, shows the too-many-attempts message (code too\_many\_join\_attempts, wording from the schema doc). Every non-member join attempt counts, including successful ones that hour. Works again after an hour.
12. Delete account while owing in a room. → Refused (not\_settled wording); Clerk account still exists.
13. Settle everything, then Delete account. → Signed out; in rooms the name shows "Deleted user"; Clerk user gone; signing in again with the same email starts fresh onboarding.
14. Update banner: with the APK at versionCode N installed, set site/latest.json versionCode to N+1 and deploy the site. → Next app open shows the update banner; tapping it opens the APK download. Restore latest.json afterwards (or ship the real N+1).
15. iPhone web app. → Never shows the banner (it updates on deploy).

### Phase 5: Pro, room limit, receipts, item splits, recurring, reminders, charts, export

Use Razorpay **test mode** keys on the preview and hisaab-test. Pay with a test-mode method from Razorpay's test-mode documentation.

1. A free user with 3 active rooms creates or joins a 4th. → room\_limit\_reached wording with an upgrade option. Archiving or leaving one frees a slot.
2. Tap Get Pro (₹10/month). → Razorpay page opens in the in-app browser (expo-web-browser).
3. Complete the test payment and close the page. → App polls my\_plan() every 3 s and shows Pro within 60 s; if not, a clear still-processing message after 60 s.
4. On hisaab-test: subscriptions row status active with pro\_until set; webhook\_events has the event once.
5. Resend the same webhook from the Razorpay dashboard. → No change; still one row.
6. Create a 4th and 5th room. → Allowed while Pro.
7. Pro user photographs a restaurant bill and taps Scan. → Image resized to <= 1600 px, uploaded to receipts/{room\_id}/{uuid}.jpg; items show within about 20 s; nothing saved until Save.
8. Scan a blurry photo or a non-receipt. → Friendly could-not-read message; manual entry still works.
9. A free member of the same room. → Scan shows the Pro upsell.
10. Item split: Paneer tikka ₹320 for Asha and Bilal, Dal ₹180 for all three, Coke ₹60 for Chitra, tax ₹28. → Total ₹588; shares ₹231, ₹231, ₹126.
11. Recurring: create "Rent" ₹15,000 equal, day 5 of each month. Then on hisaab-test, as postgres in the SQL editor:

```sql
update public.recurring_bills set next_run_on = (now() at time zone 'Asia/Kolkata')::date where title = 'Rent';
select public.run_recurring_bills();   -- expect 1
select public.run_recurring_bills();   -- expect 0
```

→ The bill appears in the room once; next\_run\_on moves to next month. 12. Pause the recurring bill in the app and run the function again. → Skipped. Resume works. 13. Reminders: Bilal owes Pro user Asha ₹300; Asha has auto reminders on (every 3 days). Call the cron URL with the secret (section 4.4). → Bilal's APK gets "Friendly reminder from Asha: you owe ₹300"; reminder\_log has a row. Call again. → No second push. 14. Set remind\_every\_days to 7, then turn auto\_remind off. → After off, no pushes for Asha's rooms. 15. Spending: pick a month. → Chart totals by category match the bills; a range over 366 days is refused. 16. Export PDF and CSV for a room. → Files share or download; CSV opens in Google Sheets; totals match the app to the paisa. 17. Cancel Pro. → Shows Pro until \<date>; features still work. Then on hisaab-test:

```sql
update public.subscriptions set pro_until = now() - interval '1 day' where user_id = '<clerk id>';
```

→ Pro features lock; data stays; recurring bills pause with reason pro\_ended; the room limit applies to new rooms only. 18. Free user tries item split, scan, recurring, charts and export. → Each shows the Pro upsell, never a raw error.

## 8. Acceptance checks per phase

All must pass before the next phase starts.

**Phase 1**

- npm test passes; test\_rls.sql sections 1 and 2 pass on hisaab-test.
- APK and iPhone Home Screen web app sign in (Google and email) and stay signed in after reopening.
- Invalid UPI IDs are refused at onboarding.
- Join by link works on Android; join by code works on iPhone.
- Two phones chat live (under about 2 s).
- Download site serves the APK and the iPhone steps; deep web routes do not 404.

**Phase 2**

- All money.ts unit tests pass.
- Equal, exact and percent bills save with the right shares; balances add up to ₹0.
- Edit and delete work only for the creator.
- Double taps and retries never make duplicate bills.

**Phase 3**

- Pay link, QR and Copy work on Android; QR and Copy work on iPhone.
- Only confirmed payments and cash change balances; reject and cancel work.
- Settle-up suggestions match settleUp() and have at most n-1 transfers.
- At least one real ₹1 payment done end to end.

**Phase 4**

- Leave, remove and archive refuse when not settled and work when settled; owner handover works.
- Push arrives on the APK for new messages, none to the sender.
- Delete account works only when settled and removes the Clerk user.
- Update banner appears from latest.json.
- The 21st join attempt in an hour is refused.

**Phase 5**

- Full test\_rls.sql ends with ALL TESTS PASSED and all API tests pass.
- Razorpay test subscribe, webhook (with a duplicate) and cancel work; Pro shows within 60 s.
- Receipt scan returns items within about 20 s and stops at 30 scans a day.
- Item split, recurring bills, reminders, charts and export work for Pro and are locked for Free.
- Live Razorpay keys go on only after all of the above pass in test mode.

## 9. Bug report template

Copy into a GitHub issue or your notes:

```markdown
### Title
<what broke, where> e.g. "Percent split shows ₹333.29 instead of ₹333.30 on Android"

**Phase / test step:** Phase 2, step 5
**Build:** APK versionCode 4 (or web deploy URL / Expo Go)
**Device and OS:** e.g. Redmi Note 12, Android 14 / iPhone 13, iOS 18 Home Screen app
**Backend:** hisaab-test or production
**Account(s):** Asha (test). Never paste tokens or keys.

**Steps to reproduce**
1.
2.
3.

**Expected** (quote this doc, the PRD or the design doc)
**Actual**
**Error code or message shown** (e.g. shares_do_not_add_up)
**Screenshot / screen recording**
**Logs** (Vercel function logs, Supabase logs, Metro console)
**Every time?** yes / sometimes (x of y tries)
**Severity:** blocker (money wrong, data lost, cannot sign in) / major / minor / cosmetic
```

Any bug where money is off by even 1 paisa is a blocker. Add a unit or DB test that reproduces it before fixing it.

## 10. Regression list

Run before every APK and every production web deploy (about 20 minutes with two phones):

1. Sign in with Google and with an email code; the app reopens signed in.
2. Onboarding refuses "x@ybl" and saves " Asha@OKAXIS " as "asha@okaxis".
3. Create a room, share the link, join on another phone, chat live both ways.
4. Equal bill ₹1,000 between 3 gives ₹333.34 / ₹333.33 / ₹333.33.
5. Exact bill that doesn't add up is refused; percent 33.33/33.33/33.34 of ₹1,000 gives ₹333.30 / ₹333.30 / ₹333.40.
6. Balances add up to ₹0; settle-up suggestion is right.
7. Pay opens a UPI app (Paytm or BHIM), QR shows, Copy works; confirm and cash both update balances.
8. Leaving while not settled is refused.
9. Push arrives on the APK.
10. With latest.json equal to the installed versionCode, no update banner.
11. (Phase 5 on) my\_plan shows the right plan; one receipt scan works; one export opens.
12. npm test and test\_rls.sql pass.

Add a line here whenever a bug is fixed, so it stays fixed.

## 11. Release checklist for each APK

1. **Migrations first.** If the release needs a new migration, run it on hisaab-test, pass test\_rls.sql, then apply it to production before the APK goes out. Older APKs must keep working with the new database.
2. **Bump versions** in app.json: `expo.version` (for example 1.0.3) and `expo.android.versionCode` (whole number, always +1). Android refuses to install an equal or lower versionCode over an existing install.
3. **Check env** for the EAS preview profile: EXPO\_PUBLIC\_\* values point at production (not hisaab-test), and no server-only secret is in the app.
4. **Run tests:** npm test and the DB test, all green.
5. **Build:** `eas build -p android --profile preview`, then download the APK.
6. **Install over the previous version** on phone 1 (not a fresh install). → Installs without uninstalling (same EAS signing key), still signed in, data intact.
7. **Smoke test the new APK:** open a room, send a message, add a bill, open the Pay screen, receive a push, open hisaab://join?code=XXXXXX.
8. **GitHub release:** tag v1.0.3, title "Hisaab 1.0.3", short notes, upload the APK. Keep the asset name the same each time (for example hisaab.apk) so https://github.com/\<you>/\<repo>/releases/latest/download/hisaab.apk always gives the newest one; that stable URL suits EXPO\_PUBLIC\_APK\_URL.
9. **Update site/latest.json** and deploy the site project, for example:

```json
{
  "versionCode": 5,
  "versionName": "1.0.3",
  "apkUrl": "https://github.com/<you>/<repo>/releases/download/v1.0.3/hisaab.apk",
  "notes": "Faster chat, fixed percent split rounding"
}
```

If **Hisaab: system architecture** gives latest.json other field names, use those.

10. **Check the banner:** open the previous APK on phone 2. → Update banner shows and the link installs the new APK.
11. **Web app:** deploy the web export to hisaab-app if shared code changed; close and reopen the iPhone Home Screen app and check the new version loads.
12. **Log it:** versionCode, date, migration number, what changed, known issues.

## 12. Open points found while writing this plan

- 005\_pro.sql schedules run\_recurring\_bills() with '0 1 \* \* \*' (06:30 IST), but the settled plan says '30 0 \* \* \*' (06:00 IST). Make the migration match the schema doc.
- test\_rls.sql saves item split shares (35100 / 23700) that differ from splitItems() (32550 / 26250). Update the test data, and consider having the database recompute item shares.
- The free 3-room limit and the join attempt limit only start with migrations 005 and 004, so earlier phases allow more. Fine for testing, but know it.
- API error code names in section 4.2 are assumed; the system architecture doc decides the final names.
