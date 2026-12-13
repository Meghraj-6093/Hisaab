import { Info, Receipt, Send } from 'lucide-react-native';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatINR } from '@/lib/money';
import type { ActivityAmount } from '@/lib/queries';
import { radius, spacing, tabularNums, typography, useTheme } from '@/styles/theme';
import type { Message } from '@/types/db';

type Props = {
  message: Message;
  roomName: string;
  amount?: ActivityAmount;
  /** Rows join into one outlined list, so the ends get the rounded corners. */
  first: boolean;
  last: boolean;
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
export function ActivityRow({ message, roomName, amount, first, last, onPress }: Props) {
  const c = useTheme();
  const Icon = message.kind === 'expense' ? Receipt : message.kind === 'payment' ? Send : Info;
  const money = amount ? formatINR(amount.paise) : null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[message.body, money, amount?.cancelled ? 'cancelled' : null, roomName]
        .filter(Boolean)
        .join(', ')}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? c.surfaceAlt : c.surface, borderColor: c.border },
        first && styles.first,
        last && styles.last,
        Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
      ]}
    >
      <Icon size={20} strokeWidth={2} color={c.textMuted} />
      <View style={styles.main}>
        <Text style={[typography.body, { color: c.text }]} numberOfLines={2}>
          {message.body}
        </Text>
        <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
          {roomName} · {formatActivityWhen(message.created_at)}
        </Text>
      </View>
      {money ? (
        <Text
          style={[
            typography.bodyStrong,
            tabularNums,
            { color: amount?.cancelled ? c.textMuted : c.text },
            amount?.cancelled && styles.cancelled,
          ]}
        >
          {money}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderBottomWidth: 2,
  },
  first: {
    borderTopWidth: 2,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
  },
  last: {
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
  },
  main: {
    flex: 1,
    gap: 2,
  },
  cancelled: {
    textDecorationLine: 'line-through',
  },
});
