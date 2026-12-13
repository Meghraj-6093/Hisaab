import { StyleSheet } from 'react-native';
import { radius, spacing, tabularNums, typography, type ThemeColors } from '@/styles/theme';

export function makeProStyles(c: ThemeColors) {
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
    badgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    badgeText: {
      ...typography.label,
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
    offer: {
      gap: spacing.md,
    },
    offerHero: {
      backgroundColor: c.roomPalette[0].bg,
      borderRadius: radius.sheet,
      padding: spacing.xl,
      gap: spacing.xs,
    },
    offerTitle: {
      ...typography.title,
      color: c.roomPalette[0].ink,
    },
    offerPrice: {
      ...typography.hero,
      ...tabularNums,
      color: c.roomPalette[0].ink,
    },
    offerText: {
      ...typography.label,
      color: c.roomPalette[0].ink,
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.xs,
      marginVertical: spacing.xs,
    },
    price: {
      ...typography.display,
      ...tabularNums,
      color: c.text,
    },
    pricePeriod: {
      ...typography.body,
      color: c.textMuted,
    },
    rowsCard: {
      padding: 0,
      gap: 0,
      overflow: 'hidden',
    },
    listHeader: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    sectionHeading: {
      ...typography.heading,
      color: c.text,
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 52,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: spacing.md,
    },
    featureRowLast: {
      borderBottomWidth: 0,
    },
    featureLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    featureCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    featureName: {
      ...typography.bodyStrong,
      color: c.text,
    },
    featureSub: {
      ...typography.caption,
      color: c.textMuted,
    },
    compareHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    compareHeading: {
      ...typography.heading,
      color: c.text,
    },
    compareColLabel: {
      ...typography.micro,
      color: c.textMuted,
      textTransform: 'uppercase',
      textAlign: 'right',
    },
    compareName: {
      flex: 2,
      minWidth: 0,
    },
    compareFreeCol: {
      flex: 1,
      textAlign: 'right',
    },
    compareProCol: {
      flex: 1,
      textAlign: 'right',
    },
    compareFreeValue: {
      ...typography.caption,
      color: c.textMuted,
    },
    compareLocked: {
      color: c.textFaint,
    },
    compareProValue: {
      ...typography.label,
      color: c.primary,
    },
    featureProValue: {
      ...typography.label,
      color: c.primary,
      flexShrink: 0,
    },
    noticeBox: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    noticeText: {
      flex: 1,
      ...typography.body,
      color: c.text,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
    },
    modalBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    modalCard: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.xl,
      gap: spacing.md,
    },
    modalTitle: {
      ...typography.heading,
      color: c.text,
    },
    modalBody: {
      ...typography.body,
      color: c.textMuted,
    },
    modalActions: {
      flexDirection: 'row',
      gap: spacing.md,
      marginTop: spacing.xs,
    },
    modalSlot: {
      flex: 1,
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
      gap: spacing.md,
    },
  });
}
