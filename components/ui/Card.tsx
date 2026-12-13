import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, shadows, spacing, useTheme } from '@/styles/theme';

type Props = {
  children: ReactNode;
  tone?: 'surface' | 'structure';
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, tone = 'surface', style }: Props) {
  const c = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: tone === 'structure' ? c.highlight : c.surface,
          borderColor: c.border,
        },
        tone === 'structure' && shadows.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card,
    borderWidth: 2,
    padding: spacing.lg,
    gap: spacing.md,
  },
});
