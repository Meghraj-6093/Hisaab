import { Crown } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, spacing, typography, useTheme } from '@/styles/theme';

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  locked?: boolean;
};

type Props<T extends string> = {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: Props<T>) {
  const c = useTheme();

  return (
    <View
      style={[
        styles.track,
        { backgroundColor: c.surface, borderColor: c.border },
      ]}
      accessibilityRole="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            accessibilityRole="tab"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              styles.segment,
              active && {
                backgroundColor: c.primary,
                borderColor: c.border,
                borderWidth: 2,
              },
              pressed && !active && { backgroundColor: c.surfaceAlt },
            ]}
          >
            <Text
              style={[
                typography.label,
                { color: active ? c.onPrimary : c.textMuted },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
            {opt.locked ? (
              <Crown size={14} strokeWidth={2} color={active ? c.onPrimary : c.warning} />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.button,
    borderWidth: 2,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.input,
    paddingHorizontal: spacing.xs,
  },
});
