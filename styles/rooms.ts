import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeRoomsStyles(c: ThemeColors) {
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
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      backgroundColor: c.surface,
    },
    headerTitle: {
      ...typography.title,
      color: c.text,
    },
    signOutBtn: {
      minHeight: 48,
      minWidth: 48,
      paddingHorizontal: spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    signOutText: {
      ...typography.label,
      color: c.textMuted,
    },
    listContent: {
      padding: spacing.lg,
      gap: spacing.md,
      flexGrow: 1,
    },
    roomCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      gap: spacing.md,
      minHeight: 72,
    },
    roomCardPressed: {
      backgroundColor: c.surfaceAlt,
    },
    emojiCircle: {
      width: 44,
      height: 44,
      borderRadius: radius.full,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emojiText: {
      fontSize: 22,
    },
    roomMeta: {
      flex: 1,
      gap: 2,
    },
    roomName: {
      ...typography.heading,
      color: c.text,
    },
    roomRole: {
      ...typography.caption,
      color: c.textMuted,
    },
    netPositive: {
      ...typography.label,
      color: c.positive,
      fontVariant: ['tabular-nums'],
    },
    netNegative: {
      ...typography.label,
      color: c.negative,
      fontVariant: ['tabular-nums'],
    },
    netSettled: {
      ...typography.caption,
      color: c.textMuted,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
      gap: spacing.md,
    },
    emptyTitle: {
      ...typography.heading,
      color: c.text,
      textAlign: 'center',
    },
    emptyBody: {
      ...typography.body,
      color: c.textMuted,
      textAlign: 'center',
    },
    errorCard: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      gap: spacing.md,
      alignItems: 'center',
    },
    errorText: {
      ...typography.body,
      color: c.danger,
      textAlign: 'center',
    },
    footer: {
      flexDirection: 'row',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderTopWidth: 1,
      borderTopColor: c.border,
      backgroundColor: c.surface,
    },
    primaryButton: {
      flex: 1,
      backgroundColor: c.primary,
      borderRadius: radius.button,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    primaryButtonPressed: {
      backgroundColor: c.primaryPressed,
    },
    primaryButtonText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryButton: {
      flex: 1,
      backgroundColor: c.surface,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    secondaryButtonPressed: {
      backgroundColor: c.surfaceAlt,
    },
    secondaryButtonText: {
      ...typography.label,
      color: c.text,
    },
  });
}
