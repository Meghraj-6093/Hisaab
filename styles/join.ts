import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeJoinStyles(c: ThemeColors) {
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
      ...typography.title,
      color: c.text,
    },
    content: {
      padding: spacing.lg,
      gap: spacing.xl,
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
    codeInput: {
      height: 56,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      paddingHorizontal: spacing.md,
      fontSize: 22,
      fontWeight: '700',
      letterSpacing: 4,
      textAlign: 'center',
      color: c.text,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },
    previewCard: {
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    emojiCircle: {
      width: 48,
      height: 48,
      borderRadius: radius.full,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emojiText: {
      fontSize: 24,
    },
    previewMeta: {
      flex: 1,
      gap: 2,
    },
    previewName: {
      ...typography.heading,
      color: c.text,
    },
    previewCount: {
      ...typography.caption,
      color: c.textMuted,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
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
  });
}
