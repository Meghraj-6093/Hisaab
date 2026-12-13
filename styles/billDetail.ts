import { StyleSheet } from 'react-native';
import { radius, spacing, tabularNums, typography, type ThemeColors } from '@/styles/theme';

export function makeBillDetailStyles(c: ThemeColors) {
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
    heroTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    catBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: c.structure,
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
      borderRadius: radius.full,
    },
    catText: {
      ...typography.caption,
      color: c.textMuted,
    },
    title: {
      ...typography.title,
      color: c.text,
    },
    metaList: {
      marginTop: spacing.xs,
    },
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    metaRowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    metaLabel: {
      ...typography.caption,
      color: c.textMuted,
    },
    metaValue: {
      ...typography.bodyStrong,
      color: c.text,
      flexShrink: 1,
      textAlign: 'right',
    },
    noteWrap: {
      paddingTop: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: c.border,
      gap: 4,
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
    shareRowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    shareName: {
      flex: 1,
      minWidth: 0,
      ...typography.body,
      color: c.text,
    },
    sharePct: {
      ...typography.caption,
      ...tabularNums,
      color: c.textMuted,
      flexShrink: 0,
      textAlign: 'right',
    },
    shareAmt: {
      ...typography.bodyStrong,
      ...tabularNums,
      color: c.text,
      flexShrink: 0,
      textAlign: 'right',
    },
    itemBlock: {
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: 4,
    },
    itemRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    receiptThumb: {
      width: '100%',
      height: 220,
      borderRadius: radius.input,
    },
    actionsRow: {
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    actionSlot: {
      flex: 1,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
      textAlign: 'center',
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
    dialogOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.lg,
    },
    dialogBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    dialogCard: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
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
    receiptModalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.lg,
    },
    receiptCloseWrap: {
      position: 'absolute',
      top: 48,
      right: 20,
      zIndex: 2,
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
    },
    receiptFull: {
      width: '100%',
      height: '80%',
    },
  });
}
