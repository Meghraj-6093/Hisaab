import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeSpendingStyles(c: ThemeColors) {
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
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      backgroundColor: c.surface,
      gap: spacing.md,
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
      ...typography.heading,
      color: c.text,
      flex: 1,
    },
    centerBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxl,
    },
    scroll: {
      padding: spacing.lg,
      gap: spacing.md,
      paddingBottom: spacing.xxxxl,
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      gap: spacing.md,
    },
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    chip: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surfaceAlt,
    },
    chipSelected: {
      borderColor: c.primary,
      backgroundColor: c.bubbleMine,
    },
    chipText: {
      ...typography.caption,
      color: c.textMuted,
    },
    chipTextSelected: {
      color: c.primary,
      fontWeight: '600',
    },
    totalText: {
      ...typography.title,
      color: c.text,
    },
    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    helper: {
      ...typography.body,
      color: c.textMuted,
    },
    catRow: {
      gap: 4,
    },
    catHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    catLabel: {
      ...typography.label,
      color: c.text,
    },
    catAmount: {
      ...typography.label,
      color: c.textMuted,
    },
    barTrack: {
      height: 10,
      borderRadius: radius.full,
      backgroundColor: c.surfaceAlt,
      overflow: 'hidden',
    },
    barFill: {
      height: 10,
      borderRadius: radius.full,
    },
    rowBtns: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    secondaryBtn: {
      flex: 1,
      minHeight: 44,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    secondaryBtnText: {
      ...typography.label,
      color: c.text,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
  });
}
