# Hisaab: money rules and settle-up algorithm

> **Update, 13 December 2026: there is no paid plan.** Every feature is free and there is no room limit. Parts of this document about Pro, ₹10 a month, the 3-room limit or Razorpay are out of date and kept for history. The database change is `supabase/migrations/009_all_free.sql`.

Dec 12, 2026 · @Meghraj Ravani

All money in Hisaab is an integer number of paise, every split assigns leftover paise by one fixed rule, and the same TypeScript file /lib/money.ts runs in the app and in the server functions. The database checks every saved result (totals, signs, membership) so it can refuse bad data whatever the app sends.

## Representing money

Store, send and calculate paise as integers; turn them into rupees only when showing them on screen or building a UPI link.

| Where | Type | Example for ₹420.50 |
| --- | --- | --- |
| Postgres columns | `bigint` named `*_paise` | `42050` |
| TypeScript | `type Paise = number`, always `Number.isSafeInteger` | `42050` |
| JSON over the API | number, key ends in `Paise` or `_paise` | `"amount_paise": 42050` |
| Screen | formatted string | `₹420.50` |
| UPI link `am=` | rupees with 2 decimals | `420.50` |

Never use `parseFloat` on money, never multiply a rupee float by 100, and never store rupees. JavaScript numbers are exact for integers up to 9,007,199,254,740,991 paise, far beyond any bill.

### Parsing what the user types

- Remove `₹`, commas and spaces, then accept up to 7 rupee digits and up to 2 decimal digits: `^\d{1,7}(\.\d{0,2})?$`.
- "1,250.5" becomes 125050, "₹ 99" becomes 9900, "0.05" becomes 5. "1.234", "abc", "-5" and "" are invalid.
- The amount keyboard is `decimal-pad`; on web use `inputMode="decimal"`.
- Bill amounts must be 1 to 100,000,000 paise. Show "Enter an amount up to ₹10,00,000" above that.

### Formatting for the screen

- Indian digit grouping: the last 3 digits, then groups of 2: 1234567 rupees shows as 12,34,567.
- Whole rupees show no decimals (₹420); anything else shows exactly 2 (₹420.50, ₹0.05).
- Amounts on screen are always positive; the words carry the direction: "You owe ₹420", "You get back ₹1,200", "Aman owes you ₹300".
- Use `fontVariant: ['tabular-nums']` for amounts in lists so columns line up.
- Don't rely on `Intl.NumberFormat('en-IN')`: Hermes on some Android versions formats it differently. Use the hand-written `formatINR` below on every platform.

### Dates and time zone

- Timestamps are `timestamptz` in UTC. Show them in the device's local time.
- A bill's `spent_on` is a `date` in India time. "Today" means `(now() at time zone 'Asia/Kolkata')::date` in SQL.
- Day dividers in chat: Today, Yesterday, then "12 Dec" in the current year and "12 Dec 2025" for older years.

## Splitting a bill

Every split turns one amount into per-person shares that add up to it exactly; leftover paise are handed out by one fixed rule so every device and the server get the same result.

### The tie-break rule

When paise are left over, order people by their Clerk user id using plain string comparison (`a < b`), not `localeCompare`. Equal split gives one extra paisa to each person in that order. Weighted splits give extra paise to the largest remainders first, then by the same id order.

### Split types

| split\_type | User enters | Shares computed by | Stored inputs |
| --- | --- | --- | --- |
| `equal` | Who's in | `splitEqual(amount, userIds)` | Only shares |
| `exact` | An amount per person | Typed values, must add up | Only shares |
| `percent` | A percentage per person, up to 2 decimals | `splitPercent(amount, basisPoints)`; 12.5% = 1250 basis points, total must be 10000 | `expense_shares.percent_bp` |
| `items` (Pro) | Items with prices, who had each, one extra amount | `splitItems(items, extraPaise)` | `expense_items`, `expense_item_people`, `expenses.items_extra_paise` |

The app computes shares with these functions and sends them to the `create_expense` RPC. The RPC checks that shares add up to the amount, that none is negative, that at least one is above 0 and that every person is a member. For `items` it also checks that the items plus the extra equal the amount.

### Worked examples

| Case | Input | Shares | Why |
| --- | --- | --- | --- |
| Equal, remainder | ₹1,000 among u\_c, u\_a, u\_b | u\_a ₹333.34, u\_b ₹333.33, u\_c ₹333.33 | 100000 / 3 = 33333 r 1; u\_a is first by id |
| Percent, remainder | ₹999.99 at 33.33%, 33.33%, 33.34% | u\_a ₹333.30, u\_b ₹333.30, u\_c ₹333.39 | Floors sum to 99997; 2 paise go to the largest remainders |
| Items with tax | Paneer tikka ₹320 (u\_a, u\_b), Dal ₹180 (all 3), Coke ₹60 (u\_c), tax ₹28 | u\_a ₹231, u\_b ₹231, u\_c ₹126; total ₹588 | Subtotals 220, 220, 120; tax 28 shared 11, 11, 6 |
| Items with discount | A ₹100 (u\_a), B ₹200 (u\_b), discount −₹30.01 | u\_a ₹90, u\_b ₹179.99; total ₹269.99 | Discount shared 10.00 and 20.01 |

### Code: /lib/money.ts (part 1)

This file has no imports, so the app and the Vercel Functions both import it. Copy it as written, then add the tests in the testing doc.

```ts
export type Paise = number; // integer, safe up to 2^53

export const SETTLED_THRESHOLD_PAISE = 100; // |net| < 100 paise = settled up
export const MAX_BILL_PAISE = 100_000_000; // ₹10,00,000

export function assertPaise(v: number): asserts v is Paise {
  if (!Number.isSafeInteger(v)) throw new Error(`Not whole paise: ${v}`);
}

/** Parse what the user typed ("1,250.5", "₹ 99", "0.05") into paise. Returns null if invalid. */
export function parseRupeesToPaise(input: string): Paise | null {
  const s = input.replace(/[₹,\s]/g, '');
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(s)) return null;
  const [r, p = ''] = s.split('.');
  return Number(r) * 100 + Number((p + '00').slice(0, 2));
}

/** Indian grouping: 1234567 -> "12,34,567" */
function groupIndian(n: number): string {
  const s = String(n);
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/** 42000 -> "₹420", 42050 -> "₹420.50", 123456789 -> "₹12,34,567.89". Always positive; callers word the direction. */
export function formatINR(paise: Paise): string {
  assertPaise(paise);
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  return `₹${groupIndian(rupees)}${rem === 0 ? '' : '.' + String(rem).padStart(2, '0')}`;
}

/** For the UPI link am= parameter: 42000 -> "420.00" */
export function toUpiAmount(paise: Paise): string {
  assertPaise(paise);
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;
}

/** Stable order used to hand out leftover paise: user ids by plain string comparison. */
function byId(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }

export type Shares = Record<string, Paise>;

/** Equal split. Leftover paise go one each to members in byId order. */
export function splitEqual(amount: Paise, userIds: string[]): Shares {
  assertPaise(amount);
  const ids = [...new Set(userIds)].sort(byId);
  if (ids.length === 0) throw new Error('Pick at least one person');
  const base = Math.floor(amount / ids.length);
  let left = amount - base * ids.length;
  const out: Shares = {};
  for (const id of ids) { out[id] = base + (left > 0 ? 1 : 0); if (left > 0) left--; }
  return out;
}

/** Exact split: checks that shares add up. */
export function checkExact(amount: Paise, shares: Shares): { ok: true } | { ok: false; leftPaise: Paise } {
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  return total === amount ? { ok: true } : { ok: false, leftPaise: amount - total };
}

/**
 * Proportional split by integer weights (largest remainder method).
 * Used by percentage split (weights = basis points) and the extra amount in item split (weights = item subtotals).
 * Leftover paise go to the largest fractional remainders; ties broken by byId. Works for negative amounts (discounts).
 */
export function splitByWeights(amount: Paise, weights: Record<string, number>): Shares {
  assertPaise(amount);
  const ids = Object.keys(weights).filter((id) => weights[id] > 0).sort(byId);
  const totalW = ids.reduce((a, id) => a + weights[id], 0);
  if (totalW <= 0) throw new Error('Weights must be positive');
  const sign = amount < 0 ? -1 : 1;
  const abs = Math.abs(amount);
  const rows = ids.map((id) => {
    const exact = abs * weights[id]; // share = exact / totalW
    return { id, floor: Math.floor(exact / totalW), rem: exact % totalW };
  });
  let left = abs - rows.reduce((a, r) => a + r.floor, 0);
  rows.sort((a, b) => (b.rem - a.rem) || byId(a.id, b.id));
  for (const r of rows) { if (left === 0) break; r.floor += 1; left--; }
  const out: Shares = {};
  for (const r of rows) out[r.id] = sign * r.floor;
  return out;
}

/** Percentage split. Percents are basis points (12.5% = 1250); must total 10000. */
export function splitPercent(amount: Paise, basisPoints: Record<string, number>): Shares {
  const total = Object.values(basisPoints).reduce((a, b) => a + b, 0);
  if (total !== 10000) throw new Error('Percentages must add up to 100%');
  return splitByWeights(amount, basisPoints);
}

export type Item = { name: string; amountPaise: Paise; userIds: string[] };

/** Item split: each item split equally among its people, then extra (tax or service, negative for a discount) in proportion to item subtotals. */
export function splitItems(items: Item[], extraPaise: Paise): { total: Paise; shares: Shares } {
  const subtotal: Shares = {};
  for (const it of items) {
    if (it.userIds.length === 0) throw new Error(`Pick who had ${it.name}`);
    const s = splitEqual(it.amountPaise, it.userIds);
    for (const [id, v] of Object.entries(s)) subtotal[id] = (subtotal[id] ?? 0) + v;
  }
  const itemsTotal = Object.values(subtotal).reduce((a, b) => a + b, 0);
  const total = itemsTotal + extraPaise;
  if (total <= 0) throw new Error('Total must be more than ₹0');
  const shares: Shares = { ...subtotal };
  if (extraPaise !== 0) {
    const extra = splitByWeights(extraPaise, subtotal);
    for (const [id, v] of Object.entries(extra)) shares[id] += v;
  }
  return { total, shares };
}
```

### Rules for the split screens

- Equal: show each person's share live as people are ticked. Untick everyone and Save is disabled with "Pick at least one person".
- Exact: show "₹X left to assign" or "₹X too much" under the list; Save enabled only at ₹0. A "Fill the rest" button gives the remaining amount to the person whose field has focus.
- Percent: show "X% left"; each person's amount shown under their percentage.
- Items: each item row shows its price and avatars of who had it; the footer shows items total, extra and grand total, and each person's share.

## Balances and settling up

A member's net in a room is what they paid minus what they used plus what they paid back minus what was paid to them; positive means they get money back, and all nets in a room add up to exactly 0.

```latex
\text{net} = \sum \text{amount of bills they paid} - \sum \text{their shares} + \sum \text{confirmed payments sent} - \sum \text{confirmed payments received}
```

- Deleted bills (`deleted_at` set) are ignored.
- Only payments with `status = 'confirmed'` count.
- The `room_balances` view in the database computes this for every member, including former members who still have a non-zero net from history. Every screen reads balances from that view; the app never adds them up itself.
- Overall balance on the rooms list is the sum of the user's nets across their rooms, shown per room, never netted across rooms, because each room settles on its own.

### Settle-up plan

The plan lists the fewest practical payments that bring everyone to settled. It uses a greedy match: the person who owes the most pays the person owed the most, as much as possible, and repeat. For n people with a non-zero net it gives at most n − 1 payments. It is not always the mathematical minimum, but it is fast, deterministic and what Splitwise-style apps use.

1. Read nets from `room_balances` for the room.
2. Drop anyone with |net| under ₹1 (100 paise): they count as settled.
3. Sort creditors and debtors by amount, largest first, ties by user id.
4. Match the top debtor with the top creditor for the smaller of the two amounts.
5. Remove anyone whose remainder is under ₹1; repeat until one side is empty.

### Code: /lib/money.ts (part 2)

```ts
export type Transfer = { from: string; to: string; amountPaise: Paise };

/**
 * Settle-up plan. nets: positive = gets back, negative = owes. Must sum to 0.
 * Greedy: repeatedly match the biggest debtor with the biggest creditor. Ties by byId. At most n-1 transfers.
 * Nets with |net| < SETTLED_THRESHOLD_PAISE are ignored (treated as settled).
 */
export function settleUp(nets: Record<string, Paise>): Transfer[] {
  const sum = Object.values(nets).reduce((a, b) => a + b, 0);
  if (sum !== 0) throw new Error(`Nets must add up to 0, got ${sum}`);
  const cred = Object.entries(nets).filter(([, v]) => v >= SETTLED_THRESHOLD_PAISE).map(([id, v]) => ({ id, v }));
  const debt = Object.entries(nets).filter(([, v]) => v <= -SETTLED_THRESHOLD_PAISE).map(([id, v]) => ({ id, v: -v }));
  const order = (a: { id: string; v: number }, b: { id: string; v: number }) => (b.v - a.v) || byId(a.id, b.id);
  const out: Transfer[] = [];
  while (cred.length && debt.length) {
    cred.sort(order); debt.sort(order);
    const c = cred[0], d = debt[0];
    const amt = Math.min(c.v, d.v);
    out.push({ from: d.id, to: c.id, amountPaise: amt });
    c.v -= amt; d.v -= amt;
    if (c.v < SETTLED_THRESHOLD_PAISE) cred.shift();
    if (d.v < SETTLED_THRESHOLD_PAISE) debt.shift();
  }
  return out;
}

/** Display state of a net, for the room header and rooms list. */
export function netLabel(net: Paise): { kind: 'owe' | 'getBack' | 'settled'; text: string } {
  if (Math.abs(net) < SETTLED_THRESHOLD_PAISE) return { kind: 'settled', text: "You're settled up" };
  return net < 0
    ? { kind: 'owe', text: `You owe ${formatINR(-net)}` }
    : { kind: 'getBack', text: `You get back ${formatINR(net)}` };
}
```

### Worked example: Goa trip

Four friends; Meghraj (u\_a) paid most bills. After all bills, the view gives these nets.

| Member | Paid | Shares | Net |
| --- | --- | --- | --- |
| u\_a Meghraj | ₹2,400 | ₹900 | +₹1,500 |
| u\_b Riya | ₹400 | ₹900 | −₹500 |
| u\_c Aman | ₹200 | ₹900 | −₹700 |
| u\_d Kavya | ₹600 | ₹900 | −₹300 |

`settleUp` returns, in this order: Aman pays Meghraj ₹700, Riya pays Meghraj ₹500, Kavya pays Meghraj ₹300. Once Meghraj confirms all three, every net is ₹0.

A second check: nets of +₹1,000.50, −₹1,000 and −₹0.50 give one payment of ₹1,000; the 50 paise on each side are under ₹1 and count as settled.

### Paying an amount other than the plan's

- The pay screen starts with the plan's amount, rounded to the nearest whole rupee only if the user taps "Round to ₹X" (some UPI apps drop paise).
- Any amount from ₹1 to ₹1,00,000 can be paid to any member; the next plan is computed from the new balances.
- Paying more than owed is allowed and shows up as the receiver now owing the difference.

## UPI IDs and pay links

A UPI ID is checked only for format, and the pay link carries exactly five parameters: pa, pn, am, cu and tn.

### UPI ID format

- Trim spaces and lower-case before checking and before saving.
- Pattern: `^[a-z0-9.\-_]{2,256}@[a-z]{2,64}$`, the same in TypeScript and in the `profiles.upi_id` check constraint.
- Valid: `meghraj.r@okhdfcbank`, `9876543210@ybl`, `riya_s@paytm`. Invalid: `a@b` (too short before @), `riya@ok axis`, `riya@okaxis1`.

### Pay link parameters

| Parameter | Value | Rule |
| --- | --- | --- |
| `pa` | Friend's UPI ID | Not percent-encoded; the format check already limits it to safe characters, and some UPI apps don't decode `%40` |
| `pn` | Friend's UPI name (`profiles.upi_name`) | Percent-encoded, up to 50 characters |
| `am` | Amount in rupees with 2 decimals | From `toUpiAmount`, for example `420.00` |
| `cu` | `INR` | Always |
| `tn` | "\<room name> - Hisaab" | Percent-encoded, up to 50 characters |

Never add `mc` (merchant code), `tr` (transaction ref), `mode`, `purpose` or `sign`: they are for merchants and can make a personal payment fail.

Example: `upi://pay?pa=riya@okaxis&pn=Riya%20Shah&am=420.00&cu=INR&tn=Goa%20trip%20-%20Hisaab`

### Code: /lib/money.ts (part 3)

```ts
export const UPI_ID_RE = /^[a-z0-9.\-_]{2,256}@[a-z]{2,64}$/;
export function normaliseUpiId(v: string): string { return v.trim().toLowerCase(); }
export function isValidUpiId(v: string): boolean { return UPI_ID_RE.test(normaliseUpiId(v)); }

export function buildUpiLink(p: { upiId: string; payeeName: string; amountPaise: Paise; note: string }): string {
  if (!isValidUpiId(p.upiId)) throw new Error('Invalid UPI ID');
  // pa is already limited to [a-z0-9.-_@] by the regex, so it goes in unencoded (some UPI apps don't decode %40).
  const pa = normaliseUpiId(p.upiId);
  const q = [
    ['pn', p.payeeName.trim().slice(0, 50)],
    ['am', toUpiAmount(p.amountPaise)],
    ['cu', 'INR'],
    ['tn', p.note.trim().slice(0, 50)],
  ].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `upi://pay?pa=${pa}&${q}`;
}
```

The existing `/lib/upi.ts` from phase 1 step 2 (`isValidUpiId`) should re-export from `/lib/money.ts` so there is one regex.

### Opening the link

| Platform | Primary button | Fallbacks on the same screen |
| --- | --- | --- |
| Android APK | `Linking.openURL(link)`; Android shows its chooser of UPI apps | Copy and open GPay (`com.google.android.apps.nbu.paisa.user`), PhonePe (`com.phonepe.app`), Paytm (`net.one97.paytm`), BHIM (`in.org.npci.upiapp`) with `expo-intent-launcher`'s `openApplication`; QR code; Save QR to gallery; Copy UPI ID |
| Expo Go on Android | Same as the APK | Same |
| iPhone web app | An `<a href>` to the link through `Linking.openURL` | Copy UPI ID shown as large as the button; QR code (long-press to save, then scan from Photos inside the UPI app) |
| Desktop browser | Hidden | QR code to scan with a phone; Copy UPI ID |

If `openURL` throws or nothing opens within 2 seconds while the app stays in the foreground, show "No UPI app opened. Use the QR code or copy the UPI ID." The phase 3 device test decides whether GPay and PhonePe users see Copy and open first.
