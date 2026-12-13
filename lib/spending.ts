import type { ExpenseCategory } from '@/types/db';

export type RangeKey = '1m' | '3m' | '6m' | '12m' | 'all';

/** One row of the get_spending_summary function: my share for a month and category. */
export type SummaryRow = {
  month: string;
  category: string;
  my_share_paise: number;
  bills: number;
};

export type Budget = { category: ExpenseCategory; limit_paise: number };

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  food: 'Food',
  travel: 'Travel',
  stay: 'Stay',
  rent: 'Rent',
  utilities: 'Bills & utilities',
  groceries: 'Groceries',
  shopping: 'Shopping',
  fun: 'Fun',
  other: 'Other',
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as ExpenseCategory[];

export function toCategory(value: string): ExpenseCategory {
  return value in CATEGORY_LABELS ? (value as ExpenseCategory) : 'other';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Today in India, as "2027-01-05". */
export function todayInIndia(): string {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

/** Months are written "2027-01" here. */
export function addMonths(month: string, by: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export function lastDayOf(month: string): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));
  return d.toISOString().slice(0, 10);
}

export function monthName(month: string, withYear = false): string {
  const name = MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
  return withYear ? `${name} ${month.slice(0, 4)}` : name;
}

const RANGE_MONTHS = { '1m': 1, '3m': 3, '6m': 6, '12m': 12 } as const;

/** Whole calendar months, ending with this one. */
export function dateRange(range: RangeKey, today: string): { from: string; to: string } {
  if (range === 'all') return { from: '2000-01-01', to: today };
  return { from: `${addMonths(today.slice(0, 7), 1 - RANGE_MONTHS[range])}-01`, to: today };
}

export type MonthTotal = { month: string; paise: number };

/** A total for every month in the range, including months with nothing spent. */
export function monthlyTotals(rows: SummaryRow[], range: RangeKey, today: string): MonthTotal[] {
  const sums = new Map<string, number>();
  for (const r of rows) {
    const month = r.month.slice(0, 7);
    sums.set(month, (sums.get(month) ?? 0) + r.my_share_paise);
  }
  const last = today.slice(0, 7);
  // "All" starts at the first month with a bill, not at the start of the query.
  let month = range === 'all' ? ([...sums.keys()].sort()[0] ?? last) : dateRange(range, today).from.slice(0, 7);
  const out: MonthTotal[] = [];
  while (month <= last) {
    out.push({ month, paise: sums.get(month) ?? 0 });
    month = addMonths(month, 1);
  }
  return out;
}

export function categoryTotals(rows: SummaryRow[]): { category: ExpenseCategory; paise: number }[] {
  const sums = new Map<ExpenseCategory, number>();
  for (const r of rows) {
    const category = toCategory(r.category);
    sums.set(category, (sums.get(category) ?? 0) + r.my_share_paise);
  }
  return [...sums.entries()]
    .map(([category, paise]) => ({ category, paise }))
    .sort((a, b) => b.paise - a.paise);
}

export type BudgetStatus = 'ok' | 'near' | 'over';

/** "near" from 80% of the limit, "over" from 100%. */
export function budgetStatus(spentPaise: number, limitPaise: number): BudgetStatus {
  if (spentPaise >= limitPaise) return 'over';
  return spentPaise * 5 >= limitPaise * 4 ? 'near' : 'ok';
}
