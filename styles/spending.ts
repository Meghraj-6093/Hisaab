import { StyleSheet } from 'react-native';
import { radius, spacing, tabularNums, typography, type ThemeColors } from '@/styles/theme';

export function makeSpendingStyles(c: ThemeColors) {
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
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    totalText: {
      ...typography.title,
      ...tabularNums,
      color: c.text,
    },
    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    eyebrow: {
      ...typography.caption,
      color: c.textMuted,
    },
    helper: {
      ...typography.caption,
      color: c.textMuted,
    },
    statsRow: {
      flexDirection: 'row',
      gap: spacing.lg,
    },
    stat: {
      flex: 1,
    },
    statValue: {
      ...typography.heading,
      ...tabularNums,
      color: c.text,
    },
    chart: {
      // A short chart sits in the middle of the card.
      flexGrow: 1,
      justifyContent: 'center',
    },
    catRow: {
      gap: spacing.xs,
    },
    catLabelWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flexShrink: 1,
    },
    catDot: {
      width: 8,
      height: 8,
      borderRadius: radius.full,
    },
    catShare: {
      ...typography.caption,
      color: c.textFaint,
    },
    catHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    catLabel: {
      ...typography.label,
      color: c.text,
      flexShrink: 1,
    },
    catAmount: {
      ...typography.label,
      ...tabularNums,
      color: c.textMuted,
      flexShrink: 0,
    },
    barTrack: {
      height: 8,
      borderRadius: radius.full,
      backgroundColor: c.surfaceAlt,
      overflow: 'hidden',
    },
    barFill: {
      height: 8,
      borderRadius: radius.full,
    },
    rowBtns: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    rowBtnSlot: {
      flex: 1,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    skeletonWrap: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.lg,
    },
    centerBox: {
      flex: 1,
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
  });
}
