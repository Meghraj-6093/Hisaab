import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeSettingsStyles(c: ThemeColors) {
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
    fieldGroup: {
      gap: spacing.xs,
    },
    label: {
      ...typography.label,
      color: c.text,
    },
    input: {
      height: 48,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bg,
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
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
      gap: spacing.md,
    },
    primaryBtn: {
      height: 48,
      borderRadius: radius.button,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryBtn: {
      height: 48,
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
    dangerBtn: {
      height: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.danger,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dangerBtnText: {
      ...typography.label,
      color: c.danger,
    },
    disabled: {
      opacity: 0.4,
    },
    dialogOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.lg,
    },
    dialogCard: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: c.surface,
      borderRadius: radius.card,
      padding: spacing.xl,
      gap: spacing.md,
    },
    dialogBtns: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    dialogDangerBtn: {
      flex: 1,
      height: 48,
      borderRadius: radius.button,
      backgroundColor: c.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dialogDangerText: {
      ...typography.label,
      color: c.onDanger,
    },
    centerBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
  });
}
