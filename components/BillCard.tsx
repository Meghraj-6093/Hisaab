import { useMemo } from 'react';
import { Pressable, type StyleProp, StyleSheet, Text, type TextStyle, useColorScheme, View } from 'react-native';
import { formatINR } from '@/lib/money';
import { colors, radius, spacing, typography, type ThemeColors } from '@/styles/theme';
import type { Expense, ExpenseCategory } from '@/types/db';

const CATEGORY_META: Record<ExpenseCategory, { icon: string; label: string }> = {
  food: { icon: '🍽️', label: 'Food' },
  travel: { icon: '🚗', label: 'Travel' },
  stay: { icon: '🛏️', label: 'Stay' },
  rent: { icon: '🏠', label: 'Rent' },
  utilities: { icon: '⚡', label: 'Bills & utilities' },
  groceries: { icon: '🧺', label: 'Groceries' },
  shopping: { icon: '🛍️', label: 'Shopping' },
  fun: { icon: '🎉', label: 'Fun' },
  other: { icon: '🏷️', label: 'Other' },
};

type Props = {
  expense: Expense | undefined;
  fallbackTitle: string;
  myUserId: string | null | undefined;
  payerName: string;
  mine: boolean;
  onPress: () => void;
};

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    wrap: {
      marginVertical: spacing.xs,
      maxWidth: '86%',
    },
    wrapMine: {
      alignSelf: 'flex-end',
    },
    wrapOther: {
      alignSelf: 'flex-start',
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.md,
      gap: spacing.xs,
      minWidth: 220,
    },
    cardMine: {
      borderColor: c.primary,
    },
    cardPressed: {
      backgroundColor: c.surfaceAlt,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    catRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    catText: {
      ...typography.caption,
      color: c.textMuted,
    },
    editedTag: {
      ...typography.micro,
      color: c.textMuted,
      backgroundColor: c.surfaceAlt,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    title: {
      ...typography.heading,
      color: c.text,
    },
    titleDeleted: {
      textDecorationLine: 'line-through',
      color: c.textMuted,
    },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    total: {
      ...typography.title,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    paidBy: {
      ...typography.caption,
      color: c.textMuted,
    },
    myLinePositive: {
      ...typography.label,
      color: c.positive,
      fontVariant: ['tabular-nums'],
    },
    myLineOwe: {
      ...typography.label,
      color: c.negative,
      fontVariant: ['tabular-nums'],
    },
    myLineMuted: {
      ...typography.caption,
      color: c.textMuted,
    },
  });
}

export function BillCard({
  expense,
  fallbackTitle,
  myUserId,
  payerName,
  mine,
  onPress,
}: Props) {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeStyles(c), [c]);

  if (!expense) {
    return (
      <View style={[styles.wrap, mine ? styles.wrapMine : styles.wrapOther]}>
        <Pressable style={[styles.card, mine && styles.cardMine]} onPress={onPress}>
          <Text style={styles.title}>{fallbackTitle}</Text>
          <Text style={styles.myLineMuted}>Loading bill…</Text>
        </Pressable>
      </View>
    );
  }

  const deleted = Boolean(expense.deleted_at);
  const edited =
    !deleted &&
    new Date(expense.updated_at).getTime() - new Date(expense.created_at).getTime() > 1000;
  const cat = CATEGORY_META[expense.category] ?? CATEGORY_META.other;
  const shares = expense.expense_shares ?? [];
  const myShareRow = shares.find((s) => s.user_id === myUserId);
  const myShare = myShareRow ? Number(myShareRow.share_paise) : 0;
  const iPaid = expense.paid_by === myUserId;

  let myLineText = 'Not in this bill';
  let myLineStyle: StyleProp<TextStyle> = styles.myLineMuted;

  if (deleted) {
    myLineText = 'Bill deleted';
    myLineStyle = styles.myLineMuted;
  } else if (iPaid) {
    const lent = expense.amount_paise - myShare;
    if (lent > 0) {
      myLineText = `You lent ${formatINR(lent)}`;
      myLineStyle = styles.myLinePositive;
    } else {
      myLineText = 'Paid for yourself';
      myLineStyle = styles.myLineMuted;
    }
  } else if (myShare > 0) {
    myLineText = `Your share ${formatINR(myShare)}`;
    myLineStyle = styles.myLineOwe;
  }

  return (
    <View style={[styles.wrap, mine ? styles.wrapMine : styles.wrapOther]}>
      <Pressable
        style={({ pressed }) => [
          styles.card,
          mine && styles.cardMine,
          pressed && styles.cardPressed,
        ]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Bill, ${expense.title}, ${formatINR(expense.amount_paise)}, Paid by ${iPaid ? 'you' : payerName}, ${myLineText}`}
      >
        <View style={styles.topRow}>
          <View style={styles.catRow}>
            <Text>{cat.icon}</Text>
            <Text style={styles.catText}>{cat.label}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            {expense.recurring_bill_id ? <Text style={styles.editedTag}>Monthly</Text> : null}
            {edited ? <Text style={styles.editedTag}>Edited</Text> : null}
          </View>
        </View>

        <Text style={[styles.title, deleted && styles.titleDeleted]} numberOfLines={2}>
          {expense.title}
        </Text>

        {!deleted ? (
          <View style={styles.totalRow}>
            <Text style={styles.total}>{formatINR(expense.amount_paise)}</Text>
            <Text style={styles.paidBy}>Paid by {iPaid ? 'you' : payerName}</Text>
          </View>
        ) : null}

        <Text style={myLineStyle}>{myLineText}</Text>
      </Pressable>
    </View>
  );
}
