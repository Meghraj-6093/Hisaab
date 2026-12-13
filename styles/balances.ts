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
    hero: {
      gap: spacing.xs,
    },
    heroWords: {
      ...typography.label,
      color: c.textMuted,
    },
    heroActions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    heroActionSlot: {
      flex: 1,
    },

    section: {
      gap: spacing.sm,
    },
    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },

    // People, three across
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: spacing.md,
    },
    person: {
      width: '33.333%',
      alignItems: 'center',
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xs,
      gap: 2,
    },
    personPressed: {
      opacity: 0.7,
    },
    personName: {
      ...typography.label,
      color: c.text,
      marginTop: spacing.xs,
    },
    personNet: {
      ...typography.bodyStrong,
      ...tabularNums,
      color: c.textMuted,
    },
    personWords: {
      ...typography.caption,
      color: c.textMuted,
    },
    waitingDot: {
      position: 'absolute',
      right: -2,
      bottom: -2,
      width: 20,
      height: 20,
      borderRadius: radius.full,
      backgroundColor: c.warning,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Who pays whom, on the white sheet
    planSheet: {
      backgroundColor: c.sheet,
      borderRadius: radius.sheet,
      padding: spacing.md,
    },
    planHeading: {
      ...typography.heading,
      color: c.onSheet,
      marginBottom: spacing.xs,
    },
    planRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 64,
    },
    planRowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: c.sheetLine,
    },
    planText: {
      ...typography.caption,
      color: c.onSheetMuted,
      flex: 1,
    },
    planAmount: {
      ...typography.bodyStrong,
      ...tabularNums,
      color: c.onSheet,
    },

    planEnd: {
      alignItems: 'flex-end',
      gap: spacing.xs,
      paddingVertical: spacing.sm,
    },
    remindBtn: {
      minHeight: 36,
      paddingHorizontal: spacing.md,
      borderRadius: radius.full,
      backgroundColor: c.onSheet,
      alignItems: 'center',
      justifyContent: 'center',
    },
    remindText: {
      ...typography.label,
      color: c.sheet,
    },
    toastWrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: spacing.xxl,
      alignItems: 'center',
    },

    // Person sheet
    detail: {
      gap: spacing.md,
    },
    detailTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    detailCol: {
      alignItems: 'flex-start',
      gap: 2,
    },
    breakdownText: {
      ...typography.caption,
      ...tabularNums,
      color: c.textMuted,
    },
    pendingNote: {
      ...typography.caption,
      color: c.warning,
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
      borderWidth: 1,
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
      borderWidth: 1,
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
