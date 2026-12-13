import {
  Bed,
  Car,
  Home,
  PartyPopper,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Utensils,
  Zap,
} from 'lucide-react-native';
import type { ComponentType } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Money, Skeleton } from '@/components/ui';
import { formatINR } from '@/lib/money';
import { fonts, radius, spacing, typography, useTheme, type ThemeColors } from '@/styles/theme';
import type { Expense, ExpenseCategory } from '@/types/db';

type IconComponent = ComponentType<{ size?: number; strokeWidth?: number; color?: string }>;

const CATEGORY_META: Record<ExpenseCategory, { Icon: IconComponent; label: string }> = {
  food: { Icon: Utensils, label: 'Food' },
  travel: { Icon: Car, label: 'Travel' },
  stay: { Icon: Bed, label: 'Stay' },
  rent: { Icon: Home, label: 'Rent' },
  utilities: { Icon: Zap, label: 'Bills & utilities' },
  groceries: { Icon: ShoppingBasket, label: 'Groceries' },
  shopping: { Icon: ShoppingBag, label: 'Shopping' },
  fun: { Icon: PartyPopper, label: 'Fun' },
  other: { Icon: Tag, label: 'Other' },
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
      maxWidth: '88%',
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
      borderWidth: 2,
      borderColor: c.border,
      padding: spacing.md,
      gap: spacing.xs,
      minWidth: 230,
    },
    deletedCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 44,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.card,
      borderWidth: 2,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    deletedTitle: {
      ...typography.label,
      color: c.textMuted,
      textDecorationLine: 'line-through',
      flexShrink: 1,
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
      gap: spacing.xs,
      flexShrink: 1,
    },
    catText: {
      ...typography.caption,
      color: c.textMuted,
    },
    tagsRow: {
      flexDirection: 'row',
      gap: spacing.xs,
      alignItems: 'center',
    },
    tag: {
      ...typography.micro,
      color: c.textMuted,
      backgroundColor: c.structure,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      overflow: 'hidden',
    },
    title: {
      ...typography.heading,
      color: c.text,
    },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    paidBy: {
      ...typography.caption,
      color: c.textMuted,
      flexShrink: 1,
    },
    shareRow: {
      marginTop: 2,
      paddingTop: spacing.xs,
      borderTopWidth: 2,
      borderTopColor: c.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    shareLabelPositive: {
      ...typography.label,
      fontFamily: fonts.semibold,
      color: c.positive,
    },
    shareLabelNegative: {
      ...typography.label,
      fontFamily: fonts.semibold,
      color: c.negative,
    },
    mutedLine: {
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
  const c = useTheme();
  const styles = makeStyles(c);

  if (!expense) {
    return (
      <View style={[styles.wrap, mine ? styles.wrapMine : styles.wrapOther]}>
        <Pressable
          style={[
            styles.card,
            Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
          ]}
          onPress={onPress}
        >
          <Text style={styles.title}>{fallbackTitle}</Text>
          <View style={{ gap: spacing.xs }} accessibilityLabel="Loading bill">
            <Skeleton width="55%" height={14} />
            <Skeleton width="35%" height={12} />
          </View>
        </Pressable>
      </View>
    );
  }

  const deleted = Boolean(expense.deleted_at);
  const edited =
    !deleted &&
    new Date(expense.updated_at).getTime() - new Date(expense.created_at).getTime() > 1000;
  const cat = CATEGORY_META[expense.category] ?? CATEGORY_META.other;
  const CategoryIcon = cat.Icon;
  const shares = expense.expense_shares ?? [];
  const myShareRow = shares.find((s) => s.user_id === myUserId);
  const myShare = myShareRow ? Number(myShareRow.share_paise) : 0;
  const iPaid = expense.paid_by === myUserId;

  const lent = iPaid ? expense.amount_paise - myShare : 0;
  let accessibilitySummary = 'Not in this bill';
  if (iPaid && lent > 0) {
    accessibilitySummary = `You lent ${formatINR(lent)}`;
  } else if (iPaid) {
    accessibilitySummary = 'Paid for yourself';
  } else if (myShare > 0) {
    accessibilitySummary = `Your share ${formatINR(myShare)}`;
  }

  if (deleted) {
    return (
      <View style={[styles.wrap, mine ? styles.wrapMine : styles.wrapOther]}>
        <Pressable
          style={({ pressed }) => [
            styles.deletedCard,
            pressed && styles.cardPressed,
            Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
          ]}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`Bill, ${expense.title}, Bill deleted`}
        >
          <Text style={styles.deletedTitle} numberOfLines={1}>
            {expense.title}
          </Text>
          <Text style={styles.mutedLine}>Deleted</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, mine ? styles.wrapMine : styles.wrapOther]}>
      <Pressable
        style={({ pressed }) => [
          styles.card,
          pressed && styles.cardPressed,
          Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
        ]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Bill, ${expense.title}, ${formatINR(expense.amount_paise)}, Paid by ${
          iPaid ? 'you' : payerName
        }, ${accessibilitySummary}`}
      >
        <View style={styles.topRow}>
          <View style={styles.catRow}>
            <CategoryIcon size={16} strokeWidth={2} color={c.textMuted} />
            <Text style={styles.catText} numberOfLines={1}>
              {cat.label}
            </Text>
          </View>
          <View style={styles.tagsRow}>
            {expense.recurring_bill_id ? <Text style={styles.tag}>Monthly</Text> : null}
            {edited ? <Text style={styles.tag}>Edited</Text> : null}
          </View>
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {expense.title}
        </Text>

        <View style={styles.totalRow}>
          <Money paise={expense.amount_paise} tone="neutral" size="title" />
          <Text style={styles.paidBy} numberOfLines={1}>
            Paid by {iPaid ? 'you' : payerName}
          </Text>
        </View>

        <View style={styles.shareRow}>
          {iPaid && lent > 0 ? (
            <>
              <Text style={styles.shareLabelPositive}>You lent</Text>
              <Money paise={lent} tone="positive" direction="getBack" size="label" />
            </>
          ) : iPaid ? (
            <Text style={styles.mutedLine}>Paid for yourself</Text>
          ) : myShare > 0 ? (
            <>
              <Text style={styles.shareLabelNegative}>Your share</Text>
              <Money paise={myShare} tone="negative" direction="owe" size="label" />
            </>
          ) : (
            <Text style={styles.mutedLine}>Not in this bill</Text>
          )}
        </View>
      </Pressable>
    </View>
  );
}
