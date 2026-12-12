import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeOnboardingStyles(c: ThemeColors) {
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
    title: {
      ...typography.title,
      color: c.text,
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.xl,
      gap: spacing.lg,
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
    inputValid: {
      borderColor: c.positive,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },
    validText: {
      ...typography.caption,
      color: c.positive,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    warningNote: {
      ...typography.caption,
      color: c.textMuted,
      backgroundColor: c.surfaceAlt,
      padding: spacing.md,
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
    disabled: {
      opacity: 0.4,
    },
    signOutButton: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    signOutText: {
      ...typography.label,
      color: c.textMuted,
    },
  });
}
