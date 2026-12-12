import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeBalancesStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.bg,
    },
    wrapper: {
      flex: 1,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      backgroundColor: c.surface,
      gap: spacing.sm,
      minHeight: 56,
    },
    backBtn: {
      minHeight: 48,
      minWidth: 48,
      justifyContent: 'center',
    },
    backText: {
      ...typography.label,
      color: c.primary,
    },
    headerTitle: {
      ...typography.title,
      color: c.text,
    },
    scroll: {
      padding: spacing.lg,
      gap: spacing.lg,
      paddingBottom: spacing.xxxl,
    },
    heroCard: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.xl,
      alignItems: 'center',
      gap: spacing.xs,
    },
    heroPositive: {
      ...typography.display,
      color: c.positive,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    heroNegative: {
      ...typography.display,
      color: c.negative,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    heroSettled: {
      ...typography.title,
      color: c.textMuted,
      textAlign: 'center',
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      gap: spacing.md,
    },
    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },
    planRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: spacing.md,
      minHeight: 52,
    },
    planTextMine: {
      flex: 1,
      ...typography.bodyStrong,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    planTextOther: {
      flex: 1,
      ...typography.body,
      color: c.textMuted,
      fontVariant: ['tabular-nums'],
    },
    payBtnDisabled: {
      backgroundColor: c.surfaceAlt,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.button,
      paddingHorizontal: spacing.md,
      height: 36,
      justifyContent: 'center',
      alignItems: 'center',
      opacity: 0.6,
    },
    payBtnDisabledText: {
      ...typography.caption,
      color: c.textMuted,
    },
    personRow: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: spacing.xs,
    },
    personTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 40,
      gap: spacing.md,
    },
    personName: {
      ...typography.bodyStrong,
      color: c.text,
      flex: 1,
      flexShrink: 1,
    },
    netPositive: {
      ...typography.label,
      color: c.positive,
      fontVariant: ['tabular-nums'],
    },
    netNegative: {
      ...typography.label,
      color: c.negative,
      fontVariant: ['tabular-nums'],
    },
    netSettled: {
      ...typography.caption,
      color: c.textMuted,
    },
    personDetail: {
      ...typography.caption,
      color: c.textMuted,
      fontVariant: ['tabular-nums'],
    },
    centerBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
    },
  });
}
