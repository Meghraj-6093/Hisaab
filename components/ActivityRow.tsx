import { Info, Receipt, Send } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Message } from '@/types/db';
import { spacing, typography, useTheme } from '@/styles/theme';

type Props = {
  message: Message;
  roomName: string;
  onPress: () => void;
};

/** Short, readable time for an activity row, in the phone's time zone. */
export function formatActivityWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * One bill, payment or system event. The body is the same sentence the room
 * chat shows, so both places read the same.
 */
export function ActivityRow({ message, roomName, onPress }: Props) {
  const c = useTheme();
  const Icon = message.kind === 'expense' ? Receipt : message.kind === 'payment' ? Send : Info;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${message.body}, ${roomName}`}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: c.surfaceAlt },
        Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: c.structure }]}>
        <Icon size={20} strokeWidth={2} color={c.primary} />
      </View>
      <View style={styles.main}>
        <Text style={[typography.body, { color: c.text }]} numberOfLines={2}>
          {message.body}
        </Text>
        <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
          {roomName} · {formatActivityWhen(message.created_at)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: {
    flex: 1,
    gap: 2,
  },
});
