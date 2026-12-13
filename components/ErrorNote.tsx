import { CircleAlert } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radius, spacing, typography, useTheme } from '@/styles/theme';

/** A problem with something the person just did, shown next to where they did it. */
export function ErrorNote({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <View
      style={[styles.box, { backgroundColor: c.surfaceAlt }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <CircleAlert size={18} strokeWidth={2} color={c.danger} />
      <Text style={[typography.label, styles.text, { color: c.danger }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.input,
    marginVertical: spacing.xs,
  },
  text: { flex: 1 },
});
