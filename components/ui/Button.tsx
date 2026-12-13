import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { buttonLook } from '@/styles/buttons';
import { radius, shadows, spacing, typography, useTheme } from '@/styles/theme';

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
  const bgColor =
    variant === 'primary'
      ? c.primary
      : variant === 'secondary' || variant === 'danger'
      ? c.surface
      : variant === 'dangerSolid'
      ? c.danger
      : 'transparent';

  const textColor =
    disabled && !loading
      ? c.textMuted
      : variant === 'primary'
      ? c.onPrimary
      : variant === 'dangerSolid'
      ? c.onDanger
      : variant === 'danger'
      ? c.danger
      : variant === 'ghost'
      ? c.primary
      : c.text;

  const outlined = variant !== 'ghost';
  // Only the main action on a screen casts a shadow.
  const raised = variant === 'primary' || variant === 'dangerSolid';

  return (
    <View style={fullWidth ? styles.full : undefined}>
        <Pressable
          onPress={onPress}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityState={{ disabled: isDisabled, busy: loading }}
          style={({ pressed }) => [
            styles.base,
            { backgroundColor: bgColor },
            outlined && [styles.outline, { borderColor: c.border }],
            raised && shadows.card,
            pressed && !isDisabled && {
              backgroundColor:
                variant === 'primary'
                  ? c.primaryPressed
                  : variant === 'dangerSolid'
                  ? c.dangerPressed
                  : c.surfaceAlt,
            },
            pressed && !isDisabled && raised && [styles.sunk, shadows.none],
            disabled && !loading && variant !== 'ghost' && buttonLook(c).disabled,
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
  outline: {
    borderWidth: 2,
  },
  sunk: {
    transform: [{ translateX: 4 }, { translateY: 4 }],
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
  helper: {
    marginTop: spacing.xs,
    textAlign: 'center',
  },
});
