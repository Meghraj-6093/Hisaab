import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makePayStyles(c: ThemeColors) {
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
    amountCard: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.xl,
      alignItems: 'center',
      gap: spacing.sm,
    },
    amountBig: {
      ...typography.display,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    changeLink: {
      ...typography.label,
      color: c.primary,
    },
    amountEditRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    rupeePrefix: {
      ...typography.display,
      color: c.textMuted,
    },
    amountInput: {
      ...typography.display,
      color: c.text,
      minWidth: 120,
      textAlign: 'center',
      borderBottomWidth: 1,
      borderBottomColor: c.primary,
      fontVariant: ['tabular-nums'],
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      gap: spacing.md,
    },
    payeeName: {
      ...typography.heading,
      color: c.text,
    },
    payeeUpi: {
      ...typography.body,
      color: c.textMuted,
    },
    checkNameNote: {
      ...typography.caption,
      color: c.textMuted,
      backgroundColor: c.surfaceAlt,
      padding: spacing.sm,
      borderRadius: radius.input,
    },
    primaryButton: {
      backgroundColor: c.primary,
      borderRadius: radius.button,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    primaryButtonPressed: {
      backgroundColor: c.primaryPressed,
    },
    primaryButtonText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryButton: {
      backgroundColor: c.surface,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    secondaryButtonText: {
      ...typography.label,
      color: c.text,
    },
    appsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    appBtn: {
      width: '48%',
      flexGrow: 1,
      height: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    appBtnText: {
      ...typography.label,
      color: c.text,
    },
    qrWrap: {
      alignItems: 'center',
      gap: spacing.sm,
    },
    qrBox: {
      backgroundColor: '#FFFFFF',
      padding: 16,
      borderRadius: radius.card,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
      textAlign: 'center',
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
      textAlign: 'center',
    },
    toast: {
      ...typography.caption,
      color: c.positive,
      textAlign: 'center',
    },
    disabled: {
      opacity: 0.4,
    },
    centerBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
      gap: spacing.md,
    },
  });
}
