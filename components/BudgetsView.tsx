import { ChevronLeft, ChevronRight, PiggyBank } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ErrorNote } from '@/components/ErrorNote';
import { LoadError } from '@/components/LoadError';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  IconButton,
  Money,
  Skeleton,
  TextField,
} from '@/components/ui';
import { useBudgets, useSetBudget, useSpending } from '@/lib/budgets';
import { dbErrorText } from '@/lib/errors';
import { formatINR, parseRupeesToPaise, toUpiAmount } from '@/lib/money';
import {
  addMonths,
  budgetStatus,
  CATEGORIES,
  CATEGORY_LABELS,
  categoryTotals,
  lastDayOf,
  monthName,
  todayInIndia,
  type Budget,
} from '@/lib/spending';
import { radius, spacing, tabularNums, typography, useTheme } from '@/styles/theme';
import type { ExpenseCategory } from '@/types/db';

const MAX_LIMIT_PAISE = 1_000_000_000; // ₹1,00,00,000, the same as the database

/** Monthly limits by category, compared with my share of room bills. */
export function BudgetsView() {
  const c = useTheme();
  const today = todayInIndia();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);

  const budgets = useBudgets();
  const spending = useSpending(`${month}-01`, month === thisMonth ? today : lastDayOf(month));
  const save = useSetBudget();

  // null: closed. A category: that budget is open in the sheet.
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const [amountText, setAmountText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const spent = useMemo(
    () => new Map(categoryTotals(spending.data ?? []).map((t) => [t.category, t.paise])),
    [spending.data]
  );
  const rows = useMemo(
    () =>
      [...(budgets.data ?? [])].sort(
        (a, b) => (spent.get(b.category) ?? 0) / b.limit_paise - (spent.get(a.category) ?? 0) / a.limit_paise
      ),
    [budgets.data, spent]
  );
  const unused = CATEGORIES.filter((cat) => !rows.some((b) => b.category === cat));
  const totalLimit = rows.reduce((sum, b) => sum + b.limit_paise, 0);
  const totalSpent = rows.reduce((sum, b) => sum + (spent.get(b.category) ?? 0), 0);
  const isNew = editing !== null && unused.includes(editing);

  function open(category: ExpenseCategory, budget?: Budget) {
    setEditing(category);
    setAmountText(budget ? toUpiAmount(budget.limit_paise).replace(/\.00$/, '') : '');
    setFormError(null);
  }

  async function submit(remove: boolean) {
    if (!editing || save.isPending) return;
    const paise = remove ? null : parseRupeesToPaise(amountText);
    if (!remove && (paise === null || paise < 100 || paise > MAX_LIMIT_PAISE)) {
      setFormError('Enter an amount from ₹1 to ₹1,00,00,000.');
      return;
    }
    setFormError(null);
    try {
      await save.mutateAsync({ category: editing, limitPaise: paise });
      setEditing(null);
    } catch (e) {
      setFormError(dbErrorText(e));
    }
  }

  const colorFor = (status: string) =>
    status === 'over' ? c.danger : status === 'near' ? c.warning : c.positive;

  if (budgets.isLoading || spending.isLoading) {
    return (
      <Card>
        <Skeleton width="55%" height={24} />
        <Skeleton width="100%" height={120} />
      </Card>
    );
  }

  const loadError = (budgets.data ? null : budgets.error) ?? (spending.data ? null : spending.error);
  if (loadError) {
    return (
      <LoadError
        message={dbErrorText(loadError)}
        onRetry={() => {
          void budgets.refetch();
          void spending.refetch();
        }}
      />
    );
  }

  return (
    <>
      <View style={styles.monthRow}>
        <IconButton
          icon={<ChevronLeft size={24} strokeWidth={2} color={c.text} />}
          label="Previous month"
          onPress={() => setMonth(addMonths(month, -1))}
        />
        <Text style={[typography.heading, { color: c.text }]}>{monthName(month, true)}</Text>
        <IconButton
          icon={<ChevronRight size={24} strokeWidth={2} color={month < thisMonth ? c.text : c.textFaint} />}
          label="Next month"
          onPress={() => {
            if (month < thisMonth) setMonth(addMonths(month, 1));
          }}
        />
      </View>

      {rows.length === 0 ? (
        <EmptyState
          icon={<PiggyBank size={28} strokeWidth={2} color={c.textMuted} />}
          title="No budgets yet"
          body="Set a monthly limit for a category. Your share of room bills counts towards it."
          actionLabel="Add budget"
          onAction={() => open(unused[0])}
        />
      ) : (
        <>
          <Card>
            <Text style={[typography.caption, { color: c.textMuted }]}>Spent from your budgets</Text>
            <Money paise={totalSpent} size="display" />
            <Text style={[typography.caption, { color: c.textMuted }]}>of {formatINR(totalLimit)}</Text>
          </Card>

          <Card>
            {rows.map((b) => {
              const used = spent.get(b.category) ?? 0;
              const status = budgetStatus(used, b.limit_paise);
              const left = b.limit_paise - used;
              const note =
                left < 0 ? `${formatINR(-left)} over` : left === 0 ? 'Limit reached' : `${formatINR(left)} left`;
              return (
                <Pressable
                  key={b.category}
                  style={styles.row}
                  onPress={() => open(b.category, b)}
                  accessibilityRole="button"
                  accessibilityLabel={`${CATEGORY_LABELS[b.category]} budget: ${formatINR(used)} of ${formatINR(b.limit_paise)}, ${note}`}
                >
                  <View style={styles.rowTop}>
                    <Text style={[typography.label, styles.name, { color: c.text }]}>
                      {CATEGORY_LABELS[b.category]}
                    </Text>
                    <Text style={[typography.label, tabularNums, { color: c.textMuted }]}>
                      {formatINR(used)} of {formatINR(b.limit_paise)}
                    </Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: c.surfaceAlt }]}>
                    <View
                      style={[
                        styles.fill,
                        {
                          width: `${Math.min(100, Math.round((used / b.limit_paise) * 100))}%`,
                          backgroundColor: colorFor(status),
                        },
                      ]}
                    />
                  </View>
                  <Text style={[typography.caption, { color: status === 'ok' ? c.textMuted : colorFor(status) }]}>
                    {status === 'near' ? `Almost there · ${note}` : note}
                  </Text>
                </Pressable>
              );
            })}
          </Card>

          {unused.length > 0 ? (
            <Button label="Add budget" variant="secondary" onPress={() => open(unused[0])} fullWidth />
          ) : null}
        </>
      )}

      <BottomSheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={isNew ? 'New budget' : `${CATEGORY_LABELS[editing ?? 'other']} budget`}
        scrollable
      >
        {isNew ? (
          <View style={styles.chips}>
            {unused.map((cat) => (
              <Chip key={cat} label={CATEGORY_LABELS[cat]} selected={editing === cat} onPress={() => setEditing(cat)} />
            ))}
          </View>
        ) : null}
        <TextField
          label="Monthly limit (₹)"
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          placeholder="3000"
          helper="The same limit applies every month."
        />
        {formError ? <ErrorNote>{formError}</ErrorNote> : null}
        <Button label="Save budget" loading={save.isPending} onPress={() => void submit(false)} fullWidth />
        {!isNew ? (
          <Button label="Remove budget" variant="danger" disabled={save.isPending} onPress={() => void submit(true)} fullWidth />
        ) : null}
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { gap: spacing.xs, paddingVertical: spacing.xs },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  name: { flexShrink: 1 },
  track: { height: 8, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radius.full },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
