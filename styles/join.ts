import { StyleSheet } from 'react-native';
import { radius, spacing, typography, type ThemeColors } from '@/styles/theme';

export function makeJoinStyles(c: ThemeColors) {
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
    content: {
      width: '100%',
      maxWidth: 560,
      alignSelf: 'center',
      padding: spacing.lg,
      gap: spacing.lg,
    },
    previewCard: {
      backgroundColor: c.structure,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    previewMeta: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    previewName: {
      ...typography.heading,
      color: c.text,
    },
    previewCount: {
      ...typography.caption,
      color: c.textMuted,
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
  });
}
