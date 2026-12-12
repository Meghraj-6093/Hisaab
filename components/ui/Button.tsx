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
import { radius, spacing, typography, useTheme } from '@/styles/theme';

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
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        style={({ pressed }) => [
          styles.base,
          { backgroundColor: bgColor },
          borderStyle,
          pressed && !isDisabled && {
            backgroundColor:
              variant === 'primary' ? c.primaryPressed : c.surfaceAlt,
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
            <Text style={[typography.label, styles.label, { color: textColor }]} numberOfLines={1}>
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
    minHeight: 48,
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
    opacity: 0.45,
  },
  helper: {
    marginTop: spacing.xs,
    textAlign: 'center',
  },
});
