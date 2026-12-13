import { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { radius, spacing, typography, useTheme } from '@/styles/theme';

type Props = TextInputProps & {
  label: string;
  helper?: string | null;
  error?: string | null;
  valid?: boolean;
};

export function TextField({
  label,
  helper,
  error,
  valid = false,
  style,
  onFocus,
  onBlur,
  ...rest
}: Props) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? c.danger
    : focused
    ? c.primary
    : valid
    ? c.positive
    : c.border;

  return (
    <View style={styles.wrap}>
      <Text style={[typography.label, { color: c.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        {...rest}
        placeholderTextColor={c.textFaint}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          typography.body,
          {
            backgroundColor: c.surface,
            borderColor,
            color: c.text,
          },
          focused && Platform.OS === 'web'
            ? ({ outlineStyle: 'solid', outlineWidth: 2, outlineColor: error ? c.danger : c.primary, outlineOffset: 1 } as object)
            : undefined,
          style,
        ]}
      />
      {error ? (
        <Text
          style={[typography.caption, { color: c.danger }]}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : helper ? (
        <Text style={[typography.caption, { color: valid ? c.positive : c.textMuted }]}>
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
  },
  input: {
    minHeight: 48,
    borderRadius: radius.input,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
