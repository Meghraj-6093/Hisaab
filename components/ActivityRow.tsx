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
  /** No divider under the last row. */
  last: boolean;
  /** Set when the row sits on the white sheet. */
  onSheet?: boolean;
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
export function ActivityRow({ message, roomName, amount, last, onSheet = false, onPress }: Props) {
  const c = useTheme();
  const Icon = message.kind === 'expense' ? Receipt : message.kind === 'payment' ? Send : Info;
  const money = amount ? formatINR(amount.paise) : null;
  const text = onSheet ? c.onSheet : c.text;
  const muted = onSheet ? c.onSheetMuted : c.textMuted;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[message.body, money, amount?.cancelled ? 'cancelled' : null, roomName]
        .filter(Boolean)
        .join(', ')}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: onSheet ? c.sheetPressed : c.surface },
        Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
      ]}
    >
      <View style={[styles.icon, { backgroundColor: onSheet ? c.sheetPressed : c.surfaceAlt }]}>
        <Icon size={20} strokeWidth={2} color={text} />
      </View>
      <View style={[styles.main, !last && styles.divider, !last && { borderBottomColor: onSheet ? c.sheetLine : c.border }]}>
        <View style={styles.words}>
        <Text style={[typography.label, { color: text }]} numberOfLines={2}>
          {message.body}
        </Text>
        <Text style={[typography.caption, { color: muted }]} numberOfLines={1}>
          {roomName} · {formatActivityWhen(message.created_at)}
        </Text>
        </View>
        {money ? (
        <Text
          style={[
            typography.bodyStrong,
            tabularNums,
            { color: amount?.cancelled ? muted : text },
            amount?.cancelled && styles.cancelled,
          ]}
        >
          {money}
        </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 68,
    paddingVertical: spacing.sm,
  },
  divider: {
    borderBottomWidth: 1,
  },
  words: {
    flex: 1,
    gap: 2,
  },
  cancelled: {
    textDecorationLine: 'line-through',
  },
});
