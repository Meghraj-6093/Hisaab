import { StyleSheet, Text, View } from 'react-native';
import { pickById, radius, typography, useTheme } from '@/styles/theme';

type Props = {
  userId?: string;
  name: string;
  size?: 28 | 36 | 44 | 56;
  emoji?: string;
};

function initialsFor(name: string): string {
  const clean = name.trim();
  if (!clean || clean.toLowerCase() === 'deleted user') return '—';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({ userId, name, size = 36, emoji }: Props) {
  const c = useTheme();
  const isDeleted = name.trim().toLowerCase() === 'deleted user';
  const bg = isDeleted
    ? c.surfaceAlt
    : emoji
    ? c.structure
    : pickById(userId ?? name, c.avatarPalette);

  const fontStyle =
    size >= 44 ? typography.heading : size >= 36 ? typography.label : typography.micro;

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: radius.full,
          backgroundColor: bg,
          borderColor: c.border,
        },
      ]}
      accessibilityLabel={name}
    >
      <Text
        style={[
          emoji ? { fontSize: Math.round(size * 0.5) } : fontStyle,
          { color: isDeleted ? c.textMuted : emoji ? c.text : c.onBright },
        ]}
      >
        {emoji ?? initialsFor(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
