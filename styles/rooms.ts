import { StyleSheet } from 'react-native';
import {
  fonts,
  radius,
  shadows,
  spacing,
  tabularNums,
  typography,
  type ThemeColors,
} from '@/styles/theme';

export function makeRoomsStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.structure,
    },
    bodyWrap: {
      flex: 1,
      backgroundColor: c.bg,
    },
    innerWrap: {
      flex: 1,
      width: '100%',
    },
    bannerWrap: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
    },
    listContent: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.md,
      flexGrow: 1,
    },

    // Hero card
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
    heroFooter: {
      marginTop: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: 1,
      borderTopColor: c.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
      flexWrap: 'wrap',
    },
    heroQuotaText: {
      ...typography.caption,
      color: c.textMuted,
    },
    heroProBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    heroUpgradeBtn: {
      minHeight: 36,
      paddingHorizontal: spacing.sm,
      justifyContent: 'center',
      borderRadius: radius.input,
    },
    heroUpgradeText: {
      ...typography.label,
      color: c.primary,
    },

    // Push banner
    pushBanner: {
      gap: spacing.md,
    },
    pushRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    pushTextCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    pushTitle: {
      ...typography.bodyStrong,
      color: c.text,
    },
    pushBody: {
      ...typography.caption,
      color: c.textMuted,
    },
    pushActions: {
      flexDirection: 'row',
      gap: spacing.sm,
      justifyContent: 'flex-end',
    },

    // Section heading
    sectionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: spacing.md,
    },
    sectionTitle: {
      ...typography.label,
      color: c.textMuted,
    },

    // Room cards
    roomCard: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.card,
      padding: spacing.lg,
      gap: spacing.md,
      ...shadows.card,
    },
    roomCardPressed: {
      backgroundColor: c.surfaceAlt,
      transform: [{ scale: 0.985 }],
    },
    roomTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    roomMainCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    roomName: {
      ...typography.bodyStrong,
      color: c.text,
    },
    roomMeta: {
      ...typography.caption,
      color: c.textMuted,
    },
    roomBalanceRow: {
      paddingTop: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: c.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    roomAmountCol: {
      flexShrink: 0,
      alignItems: 'flex-end',
      gap: 2,
    },
    roomBalanceWords: {
      ...typography.caption,
      color: c.textMuted,
    },

    // Archived accordion
    archivedSection: {
      marginTop: spacing.sm,
      gap: spacing.md,
    },
    archivedToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: 48,
      paddingHorizontal: spacing.xs,
    },
    archivedToggleText: {
      ...typography.label,
      color: c.textMuted,
    },

    // Error / skeleton
    errorCard: {
      gap: spacing.md,
    },
    errorText: {
      ...typography.body,
      color: c.danger,
    },
    skeletonList: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.md,
    },
    skeletonHero: {
      gap: spacing.md,
    },
    skeletonCard: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.card,
      padding: spacing.lg,
      gap: spacing.md,
    },
    skeletonRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },

    // Bottom CTA bar above tabs
    ctaOuter: {
      backgroundColor: c.bg,
      borderTopWidth: 1,
      borderTopColor: c.border,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    ctaInner: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      flexDirection: 'row',
      gap: spacing.sm,
    },
    ctaBtn: {
      flex: 1,
    },
    unusedTabular: {
      ...tabularNums,
      fontFamily: fonts.regular,
    },
  });
}
