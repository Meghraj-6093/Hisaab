import { StyleSheet } from 'react-native';
import {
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
      backgroundColor: c.bg,
    },
    header: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    headerTitle: {
      ...typography.largeTitle,
      color: c.text,
      flex: 1,
    },
    headerBtn: {
      minHeight: 48,
      paddingHorizontal: spacing.md,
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
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      gap: spacing.sm,
      flexGrow: 1,
    },

    // Total
    hero: {
      marginBottom: spacing.sm,
      gap: spacing.xs,
    },
    heroWords: {
      ...typography.label,
      color: c.textMuted,
    },
    heroFooter: {
      paddingHorizontal: spacing.xs,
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
      minHeight: 48,
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      borderRadius: radius.full,
    },
    heroUpgradeText: {
      ...typography.label,
      color: c.text,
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

    // Room cards: solid colour, set per room
    roomCard: {
      minHeight: 136,
      justifyContent: 'space-between',
      borderRadius: radius.card,
      padding: spacing.md,
      gap: spacing.md,
    },
    roomCardArchived: {
      opacity: 0.6,
    },
    roomCardPressed: {
      transform: [{ scale: 0.98 }],
    },
    roomTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    roomName: {
      ...typography.heading,
      flex: 1,
    },
    roomMeta: {
      ...typography.caption,
    },
    roomWords: {
      ...typography.caption,
    },
    roomAmount: {
      ...typography.largeTitle,
      ...tabularNums,
    },

    // Floating "you owe" bar above the tabs
    oweWrap: {
      position: 'absolute',
      left: spacing.md,
      right: spacing.md,
      alignItems: 'center',
      pointerEvents: 'box-none',
    },
    oweBar: {
      ...shadows.floating,
      width: '100%',
      maxWidth: 528,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.full,
      paddingLeft: spacing.xl,
      paddingRight: spacing.sm,
      paddingVertical: spacing.sm,
    },
    oweTextCol: {
      flex: 1,
      minWidth: 0,
    },
    oweTitle: {
      ...typography.label,
      ...tabularNums,
      color: c.text,
    },
    oweRoom: {
      ...typography.caption,
      color: c.textMuted,
    },
    owePill: {
      backgroundColor: c.primary,
      borderRadius: radius.full,
      paddingHorizontal: spacing.xl,
      minHeight: 40,
      justifyContent: 'center',
    },
    owePillText: {
      ...typography.label,
      color: c.onPrimary,
    },

    // Archived accordion
    archivedSection: {
      marginTop: spacing.sm,
      gap: spacing.sm,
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
      padding: spacing.md,
      gap: spacing.sm,
    },
  });
}
