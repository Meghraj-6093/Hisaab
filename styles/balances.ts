import { StyleSheet } from 'react-native';
import { radius, spacing, tabularNums, typography, type ThemeColors } from '@/styles/theme';

export function makeBalancesStyles(c: ThemeColors) {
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

    // Hero
    heroCard: {
      gap: spacing.xs,
    },
    heroEyebrow: {
      ...typography.caption,
      color: c.textMuted,
    },
    heroWords: {
      ...typography.label,
      marginTop: spacing.xs,
    },
    justSettledText: {
      ...typography.caption,
      color: c.positive,
      marginTop: spacing.xs,
    },
    heroActions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: 2,
      borderTopColor: c.border,
    },
    heroActionSlot: {
      flex: 1,
    },

    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },

    // Merged people list
    peopleList: {
      marginTop: spacing.xs,
    },
    personRow: {
      paddingVertical: spacing.md,
      borderBottomWidth: 2,
      borderBottomColor: c.border,
      gap: spacing.sm,
    },
    personRowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    personTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    personNameCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    personName: {
      ...typography.bodyStrong,
      color: c.text,
    },
    personSubNote: {
      ...typography.caption,
      color: c.textMuted,
    },
    personPendingNote: {
      ...typography.caption,
      color: c.warning,
    },
    personBalanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: spacing.xs,
      paddingLeft: 48,
    },
    personNetWords: {
      ...typography.label,
      color: c.textMuted,
    },
    expandedDrawer: {
      marginLeft: 48,
      paddingTop: spacing.sm,
      borderTopWidth: 2,
      borderTopColor: c.border,
      gap: spacing.sm,
    },
    breakdownText: {
      ...typography.caption,
      ...tabularNums,
      color: c.textMuted,
    },
    drawerActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },

    // Sheets / Modals
    sheetList: {
      gap: spacing.xs,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      minHeight: 56,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.card,
      borderWidth: 2,
      borderColor: c.border,
      backgroundColor: c.surfaceAlt,
    },
    sheetRowLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      flex: 1,
      minWidth: 0,
    },
    sheetRowName: {
      ...typography.bodyStrong,
      color: c.text,
      flexShrink: 1,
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
      borderWidth: 2,
      borderColor: c.border,
      padding: spacing.xl,
      gap: spacing.md,
    },
    dialogBtns: {
      flexDirection: 'row',
      gap: spacing.md,
      marginTop: spacing.xs,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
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
