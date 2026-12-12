import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeBillDetailStyles(c: ThemeColors) {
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
    deletedBanner: {
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.danger,
      padding: spacing.md,
    },
    deletedText: {
      ...typography.label,
      color: c.danger,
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
    title: {
      ...typography.title,
      color: c.text,
    },
    amount: {
      ...typography.display,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.xs,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    metaLabel: {
      ...typography.caption,
      color: c.textMuted,
    },
    metaValue: {
      ...typography.bodyStrong,
      color: c.text,
    },
    noteText: {
      ...typography.body,
      color: c.text,
    },
    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    shareRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: spacing.sm,
    },
    shareName: {
      flex: 1,
      ...typography.body,
      color: c.text,
    },
    sharePct: {
      ...typography.caption,
      color: c.textMuted,
      width: 64,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    shareAmt: {
      ...typography.bodyStrong,
      color: c.text,
      minWidth: 88,
      flexShrink: 0,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    actionsRow: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    editBtn: {
      flex: 1,
      height: 52,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    editBtnText: {
      ...typography.label,
      color: c.text,
    },
    deleteBtn: {
      flex: 1,
      height: 52,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.danger,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    deleteBtnText: {
      ...typography.label,
      color: c.danger,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
      textAlign: 'center',
    },
    centerBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
      gap: spacing.md,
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
      gap: spacing.lg,
    },
    dialogTitle: {
      ...typography.heading,
      color: c.text,
    },
    dialogBody: {
      ...typography.body,
      color: c.textMuted,
    },
    dialogButtons: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    dialogKeepBtn: {
      flex: 1,
      height: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dialogDeleteBtn: {
      flex: 1,
      height: 48,
      borderRadius: radius.button,
      backgroundColor: c.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dialogDeleteText: {
      ...typography.label,
      color: c.onDanger,
    },
  });
}
