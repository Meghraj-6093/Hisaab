import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useBudgets, useSpending } from '@/lib/budgets';
import { budgetStatus, CATEGORY_LABELS, categoryTotals, todayInIndia } from '@/lib/spending';
import { radius, spacing, typography, useTheme } from '@/styles/theme';

/** A line on Home when a budget for this month is nearly or fully used. */
export function BudgetNotice() {
  const c = useTheme();
  const today = todayInIndia();
  const { data: budgets } = useBudgets();
  const { data: rows } = useSpending(`${today.slice(0, 7)}-01`, today, null, Boolean(budgets?.length));

  const worst = useMemo(() => {
    const spent = new Map(categoryTotals(rows ?? []).map((t) => [t.category, t.paise]));
    return (budgets ?? [])
      .map((b) => ({ ...b, used: (spent.get(b.category) ?? 0) / b.limit_paise, status: budgetStatus(spent.get(b.category) ?? 0, b.limit_paise) }))
      .filter((b) => b.status !== 'ok')
      .sort((a, b) => b.used - a.used);
  }, [budgets, rows]);

  if (worst.length === 0) return null;
  const top = worst[0];
  const color = top.status === 'over' ? c.danger : c.warning;
  const more = worst.length > 1 ? ` · ${worst.length - 1} more to check` : '';

  return (
    <Pressable
      style={[styles.box, { backgroundColor: c.surface }]}
      onPress={() => router.push('/spending?tab=budgets' as Href)}
      accessibilityRole="button"
    >
      <Text style={[typography.label, { color }]}>
        {top.status === 'over'
          ? `${CATEGORY_LABELS[top.category]} is over budget${more}`
          : `${CATEGORY_LABELS[top.category]}: ${Math.round(top.used * 100)}% of budget used${more}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { padding: spacing.md, borderRadius: radius.input },
});
