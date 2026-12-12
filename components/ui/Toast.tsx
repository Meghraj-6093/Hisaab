import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, shadows, spacing, typography, useTheme } from '@/styles/theme';

type Props = {
  text: string | null;
  actionLabel?: string;
  onAction?: () => void;
};

export function Toast({ text, actionLabel, onAction }: Props) {
  const c = useTheme();
  if (!text) return null;

  return (
    <View
      style={[
        styles.toast,
        shadows.floating,
        { backgroundColor: c.text, borderColor: c.border },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Text style={[typography.label, styles.text, { color: c.bg }]} numberOfLines={2}>
        {text}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={styles.actionBtn}
        >
          <Text style={[typography.label, { color: c.primary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    bottom: spacing.xxl,
    left: spacing.lg,
    right: spacing.lg,
    maxWidth: 528,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    zIndex: 50,
  },
  text: {
    flex: 1,
  },
  actionBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
});
