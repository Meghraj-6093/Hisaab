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
