import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeRecurringStyles(c: ThemeColors) {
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
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    billTitle: {
      ...typography.heading,
      color: c.text,
      flex: 1,
    },
    billAmount: {
      ...typography.heading,
      color: c.text,
    },
    meta: {
      ...typography.caption,
      color: c.textMuted,
    },
    pausedText: {
      ...typography.caption,
      color: c.warning,
    },
    label: {
      ...typography.label,
      color: c.text,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },
    input: {
      minHeight: 48,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surfaceAlt,
      paddingHorizontal: spacing.md,
      ...typography.body,
      color: c.text,
    },
    smallInput: {
      width: 96,
      minHeight: 42,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surfaceAlt,
      paddingHorizontal: spacing.sm,
      textAlign: 'right',
      ...typography.body,
      color: c.text,
    },
    segmented: {
      flexDirection: 'row',
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.button,
      padding: 4,
      gap: 4,
    },
    segment: {
      flex: 1,
      minHeight: 40,
      borderRadius: radius.input,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentActive: {
      backgroundColor: c.surface,
    },
    segmentText: {
      ...typography.label,
      color: c.textMuted,
    },
    segmentTextActive: {
      color: c.primary,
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
    personRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.xs,
      gap: spacing.md,
    },
    personName: {
      ...typography.body,
      color: c.text,
      flex: 1,
    },
    primaryBtn: {
      minHeight: 48,
      borderRadius: radius.button,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    primaryBtnText: {
      ...typography.label,
      color: c.onPrimary,
    },
    outlineBtn: {
      minHeight: 44,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    outlineBtnText: {
      ...typography.label,
      color: c.text,
    },
    dangerText: {
      ...typography.label,
      color: c.danger,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    disabled: {
      opacity: 0.45,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      padding: spacing.xl,
    },
    modalCard: {
      width: '100%',
      maxWidth: 420,
      alignSelf: 'center',
      backgroundColor: c.surface,
      borderRadius: radius.card,
      padding: spacing.xl,
      gap: spacing.md,
    },
    modalTitle: {
      ...typography.heading,
      color: c.text,
    },
    modalBody: {
      ...typography.body,
      color: c.textMuted,
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: spacing.md,
    },
  });
}
