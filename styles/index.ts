import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeIndexStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.bg,
    },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.lg,
    },
    container: {
      width: '100%',
      maxWidth: 560,
      gap: spacing.xl,
    },
    header: {
      gap: spacing.sm,
      alignItems: 'flex-start',
    },
    brand: {
      ...typography.display,
      color: c.primary,
    },
    title: {
      ...typography.title,
      color: c.text,
    },
    subtitle: {
      ...typography.body,
      color: c.textMuted,
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.xl,
      gap: spacing.lg,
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
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    secondaryButtonPressed: {
      backgroundColor: c.surfaceAlt,
    },
    secondaryButtonText: {
      ...typography.label,
      color: c.text,
    },
    disabled: {
      opacity: 0.4,
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: c.border,
    },
    dividerText: {
      ...typography.caption,
      color: c.textMuted,
    },
    fieldGroup: {
      gap: spacing.xs,
    },
    label: {
      ...typography.label,
      color: c.text,
    },
    input: {
      height: 52,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      paddingHorizontal: spacing.md,
      ...typography.body,
      color: c.text,
    },
    inputError: {
      borderColor: c.danger,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    linkRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      minHeight: 48,
    },
    linkButton: {
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
    },
    linkText: {
      ...typography.label,
      color: c.primary,
    },
    linkTextMuted: {
      ...typography.label,
      color: c.textFaint,
    },
    footerNote: {
      ...typography.caption,
      color: c.textMuted,
      textAlign: 'center',
    },
  });
}
