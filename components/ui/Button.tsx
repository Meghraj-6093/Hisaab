import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { motion, radius, shadows, spacing, typography, useTheme } from '@/styles/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSolid';

type Props = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  helperText?: string;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  helperText,
  fullWidth = false,
  accessibilityLabel,
  style,
}: Props) {
  const c = useTheme();
  const isDisabled = disabled || loading;
  const [scale] = useState(() => new Animated.Value(1));

  const animateTo = (value: number, duration: number) =>
    Animated.timing(scale, {
      toValue: value,
      duration,
      useNativeDriver: true,
    }).start();

  const bgColor =
    variant === 'primary'
      ? c.primary
      : variant === 'secondary' || variant === 'danger'
      ? c.surface
      : variant === 'dangerSolid'
      ? c.danger
      : 'transparent';

  const textColor =
    variant === 'primary'
      ? c.onPrimary
      : variant === 'dangerSolid'
      ? c.onDanger
      : variant === 'danger'
      ? c.danger
      : variant === 'ghost'
      ? c.primary
      : c.text;

  const borderStyle =
    variant === 'secondary' || variant === 'danger'
      ? { borderWidth: 1, borderColor: variant === 'danger' ? c.danger : c.border }
      : undefined;

  return (
    <View style={fullWidth ? styles.full : undefined}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          onPress={onPress}
          onPressIn={() => !isDisabled && animateTo(motion.pressScale, motion.pressIn)}
          onPressOut={() => animateTo(1, motion.pressOut)}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityState={{ disabled: isDisabled, busy: loading }}
          style={({ pressed }) => [
            styles.base,
            variant === 'primary' && shadows.card,
            { backgroundColor: bgColor },
            borderStyle,
            pressed && !isDisabled && {
              backgroundColor:
                variant === 'primary'
                  ? c.primaryPressed
                  : variant === 'dangerSolid'
                  ? c.dangerPressed
                  : c.surfaceAlt,
            },
            isDisabled && styles.disabled,
            Platform.OS === 'web' && ({ cursor: isDisabled ? 'not-allowed' : 'pointer' } as object),
            style,
          ]}
        >
          {loading ? (
            <ActivityIndicator color={textColor} />
          ) : (
            <View style={styles.content}>
              {icon}
              <Text style={[typography.bodyStrong, styles.label, { color: textColor }]} numberOfLines={1}>
                {label}
              </Text>
            </View>
          )}
        </Pressable>
      </Animated.View>
      {helperText ? (
        <Text style={[typography.caption, styles.helper, { color: c.textMuted }]}>
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  full: {
    width: '100%',
  },
  base: {
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  label: {
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.55,
  },
  helper: {
    marginTop: spacing.xs,
    textAlign: 'center',
  },
});
