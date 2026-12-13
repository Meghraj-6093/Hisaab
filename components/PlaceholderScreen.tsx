import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, typography, useTheme } from '@/styles/theme';

type Props = {
  title: string;
  message: string;
  children?: ReactNode;
};

/** Shared placeholder body for tabs that are not built yet. Uses theme tokens only. */
export function PlaceholderScreen({ title, message, children }: Props) {
  const c = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <Text style={[typography.title, styles.title, { color: c.text }]}>{title}</Text>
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
  title: {
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
  },
});
