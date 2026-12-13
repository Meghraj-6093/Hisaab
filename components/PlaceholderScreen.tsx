import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, typography, useTheme } from '@/styles/theme';

type Props = {
  message: string;
  children?: ReactNode;
};

/**
 * Shared placeholder body for tabs that are not built yet. The tab's large
 * header already names the screen, so the body only carries the message.
 */
export function PlaceholderScreen({ message, children }: Props) {
  const c = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <Text style={[typography.body, styles.message, { color: c.textMuted }]}>{message}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  message: {
    textAlign: 'center',
  },
});
