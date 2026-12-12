import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, typography, useTheme } from '@/styles/theme';

type Props = {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  badge?: number | boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function IconButton({ icon, label, onPress, badge, disabled = false, style }: Props) {
  const c = useTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        pressed && !disabled && { backgroundColor: c.surfaceAlt },
        disabled && styles.disabled,
        Platform.OS === 'web' && ({ cursor: disabled ? 'not-allowed' : 'pointer' } as object),
        style,
      ]}
    >
      {icon}
      {badge === true || (typeof badge === 'number' && badge > 0) ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: c.primary },
            typeof badge === 'number' ? styles.badgeCount : styles.badgeDot,
          ]}
        >
          {typeof badge === 'number' ? (
            <Text style={[typography.micro, { color: c.onPrimary }]}>
              {badge > 99 ? '99+' : badge}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.45,
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
  },
  badgeCount: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.full,
  },
});
