import { Platform, StyleSheet } from 'react-native';
import { radius, shadows, spacing, tabularNums, typography, type ThemeColors } from '@/styles/theme';

export function makePayStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.structure,
    },
    bodyWrap: {
      flex: 1,
      backgroundColor: c.bg,
    },
    wrapper: {
      flex: 1,
      width: '100%',
    },
    scroll: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.lg,
      paddingBottom: spacing.xxxl,
    },
    amountCard: {
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.xl,
    },
    amountEyebrow: {
      ...typography.caption,
      color: c.textMuted,
    },
    sectionLabel: {
      ...typography.caption,
      color: c.textMuted,
      paddingHorizontal: spacing.xs,
      marginTop: spacing.xs,
      marginBottom: -spacing.sm,
    },
    amountEditRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    rupeePrefix: {
      ...typography.display,
      color: c.textMuted,
    },
    amountInput: {
      ...typography.display,
      ...tabularNums,
      color: c.text,
      borderBottomWidth: 1,
      borderBottomColor: c.primary,
      paddingVertical: 2,
      textAlign: 'left',
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
    },
    amountLinksRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.md,
    },
    linkBtn: {
      minHeight: 40,
      paddingHorizontal: spacing.sm,
      justifyContent: 'center',
      alignItems: 'center',
    },
    linkText: {
      ...typography.label,
      color: c.primary,
    },

    // Single Payee block
    payeeTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    payeeTextCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    payeeName: {
      ...typography.heading,
      color: c.text,
    },
    payeeUpi: {
      ...typography.body,
      color: c.textMuted,
    },
    payeeBankName: {
      ...typography.caption,
      color: c.textMuted,
    },
    checkNameNote: {
      ...typography.caption,
      color: c.textMuted,
      backgroundColor: c.structure,
      padding: spacing.sm,
      borderRadius: radius.input,
    },

    // UPI actions
    appsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    appBtn: {
      width: '48%',
      flexGrow: 1,
      minHeight: 52,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      ...shadows.card,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    appBtnPressed: {
      backgroundColor: c.structure,
    },
    appBtnText: {
      ...typography.label,
      color: c.text,
    },
    disabled: {
      opacity: 0.45,
    },

    // QR and copy
    qrWrap: {
      alignItems: 'center',
      gap: spacing.md,
    },
    qrBox: {
      backgroundColor: c.qrBg,
      padding: spacing.lg,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
    },
    qrActions: {
      width: '100%',
      gap: spacing.sm,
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
    toastOverlay: {
      position: 'absolute',
      bottom: spacing.xl,
      left: 0,
      right: 0,
      alignItems: 'center',
      pointerEvents: 'none',
    },
    centerBox: {
      flex: 1,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
      gap: spacing.md,
    },
    skeletonWrap: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.lg,
    },
  });
}
