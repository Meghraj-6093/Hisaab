import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeIndexStyles(c: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: c.bg,
    },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.lg,
    },
    container: {
      width: '100%',
      maxWidth: 560,
      gap: spacing.xl,
    },
    headerCard: {
      backgroundColor: c.roomPalette[0].bg,
      borderRadius: radius.sheet,
      padding: spacing.xl,
      gap: spacing.sm,
      minHeight: 200,
      justifyContent: 'flex-end',
    },
    heroBrand: {
      ...typography.hero,
      color: c.roomPalette[0].ink,
    },
    heroSubtitle: {
      ...typography.heading,
      color: c.roomPalette[0].ink,
    },
    brand: {
      ...typography.display,
      color: c.primary,
    },
    subtitle: {
      ...typography.body,
      color: c.textMuted,
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: c.border,
    },
    dividerText: {
      ...typography.caption,
      color: c.textMuted,
    },
    linkRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      minHeight: 48,
    },
    linkButton: {
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
    },
    linkText: {
      ...typography.label,
      color: c.primary,
    },
    linkTextMuted: {
      ...typography.label,
      color: c.textFaint,
    },
    footerNote: {
      ...typography.caption,
      color: c.textMuted,
      textAlign: 'center',
    },
  });
}
