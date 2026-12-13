import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeOnboardingStyles(c: ThemeColors) {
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
    title: {
      ...typography.title,
      color: c.text,
    },
    warningNote: {
      ...typography.caption,
      color: c.textMuted,
      backgroundColor: c.structure,
      padding: spacing.md,
      borderRadius: radius.input,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
  });
}
