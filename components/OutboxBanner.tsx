import { ErrorNote } from '@/components/ErrorNote';
import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { CloudOff } from 'lucide-react-native';
import { useEffect } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { formatINR } from '@/lib/money';
import { flushOutbox, removeFromOutbox, retryOutboxItem, useOutbox } from '@/lib/outbox';
import { useSupabase } from '@/lib/supabase';
import { radius, spacing, typography, useTheme } from '@/styles/theme';

const RETRY_MS = 15_000;

/** Sends waiting items whenever there is a chance the internet is back. Draws nothing. */
export function OutboxSender() {
  const { userId } = useAuth();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const waiting = useOutbox(userId).filter((i) => !i.error).length;

  useEffect(() => {
    if (!userId || waiting === 0) return;
    const send = () => void flushOutbox(supabase, userId, queryClient);
    send();
    const timer = setInterval(send, RETRY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') send();
    });
    if (Platform.OS === 'web') window.addEventListener('online', send);
    return () => {
      clearInterval(timer);
      sub.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', send);
    };
  }, [userId, waiting, supabase, queryClient]);

  return null;
}

/** Shows what has not been sent yet, for one room or for all of them. */
/** `inset` adds side space where the screen has none of its own. */
export function OutboxBanner({ roomId, inset }: { roomId?: string; inset?: boolean }) {
  const c = useTheme();
  const { userId } = useAuth();
  const items = useOutbox(userId).filter((i) => !roomId || i.roomId === roomId);
  if (items.length === 0) return null;

  return (
    <View style={inset && styles.inset}>
    <View style={[styles.box, { backgroundColor: c.surface, borderColor: c.warning }]}>
      <View style={styles.head}>
        <CloudOff size={18} strokeWidth={2} color={c.warning} />
        <Text style={[typography.label, { color: c.text, flex: 1 }]}>
          Not sent yet. Balances update after sending.
        </Text>
      </View>
      {items.map((item) => (
        <View key={item.id} style={styles.item}>
          <Text style={[typography.caption, { color: c.textMuted }]}>
            {item.label} · {formatINR(item.amountPaise)}
          </Text>
          {item.error ? (
            <>
              <ErrorNote>{item.error}</ErrorNote>
              <View style={styles.actions}>
                <Button label="Retry" variant="ghost" onPress={() => void retryOutboxItem(item.id)} />
                <Button label="Remove" variant="ghost" onPress={() => void removeFromOutbox(item.id)} />
              </View>
            </>
          ) : null}
        </View>
      ))}
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.md,
    gap: spacing.sm,
    marginVertical: spacing.xs,
  },
  inset: { paddingHorizontal: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  item: { gap: 2 },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
