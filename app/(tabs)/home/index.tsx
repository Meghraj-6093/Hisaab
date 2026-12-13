import { router } from 'expo-router';
import { ChevronRight, Users } from 'lucide-react-native';
import { useMemo } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityRow } from '@/components/ActivityRow';
import { Button, Card, EmptyState, Money, Skeleton } from '@/components/ui';
import { useGuard } from '@/lib/guard';
import { SETTLED_THRESHOLD_PAISE, formatINR } from '@/lib/money';
import { useMyRooms, useRoomActivity } from '@/lib/queries';
import { spacing, typography, useTheme } from '@/styles/theme';
import type { MyRoom } from '@/types/db';

const RECENT_COUNT = 5;

export default function HomeScreen() {
  const c = useTheme();
  const { ready } = useGuard();
  const { data: rooms, isLoading, isRefetching, refetch } = useMyRooms();

  const activeRooms = useMemo(() => (rooms ?? []).filter((r) => !r.archived_at), [rooms]);
  const roomNames = useMemo(() => new Map(activeRooms.map((r) => [r.room_id, r.name])), [activeRooms]);

  // Rooms where you still owe someone, biggest first. These link to Balances, where Pay is.
  const toPay = useMemo(
    () =>
      activeRooms
        .filter((r) => r.my_net_paise <= -SETTLED_THRESHOLD_PAISE)
        .sort((a, b) => a.my_net_paise - b.my_net_paise),
    [activeRooms]
  );
  const toCollect = useMemo(
    () =>
      activeRooms
        .filter((r) => r.my_net_paise >= SETTLED_THRESHOLD_PAISE)
        .sort((a, b) => b.my_net_paise - a.my_net_paise),
    [activeRooms]
  );

  const activityQueries = useRoomActivity(activeRooms.map((r) => r.room_id));
  const recent = useMemo(() => {
    const all = activityQueries.flatMap((q) => q.data ?? []);
    all.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id));
    return all.slice(0, RECENT_COUNT);
  }, [activityQueries]);
  const activityLoading = activityQueries.some((q) => q.isLoading);
  const activityRefetching = activityQueries.some((q) => q.isRefetching);

  function openBalances(room: MyRoom) {
    router.push({ pathname: '/balances/[roomId]', params: { roomId: room.room_id } });
  }

  if (!ready || (isLoading && !rooms)) {
    return (
      <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
        <View style={styles.content}>
          <Skeleton width="100%" height={72} />
          <Skeleton width="100%" height={72} />
        </View>
      </SafeAreaView>
    );
  }

  if (activeRooms.length === 0) {
    return (
      <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
        <EmptyState
          icon={<Users size={28} strokeWidth={2} color={c.textMuted} />}
          title="Start with a room"
          body="Create a room for a trip, flat, or dinner. What you owe and what's owed to you will show up here."
          actionLabel="Go to Rooms"
          onAction={() => router.navigate('/rooms')}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching || activityRefetching}
            onRefresh={() => {
              void refetch();
              for (const q of activityQueries) void q.refetch();
            }}
            tintColor={c.primary}
          />
        }
      >
        <Text style={[styles.sectionTitle, { color: c.text }]}>You owe</Text>
        {toPay.length > 0 ? (
          <Card style={styles.listCard}>
            {toPay.map((room, index) => (
              <View key={room.room_id} style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
                <View style={styles.rowMain}>
                  <Text style={[typography.bodyStrong, { color: c.text }]} numberOfLines={1}>
                    {room.name}
                  </Text>
                  <Money paise={room.my_net_paise} tone="negative" direction="owe" size="bodyStrong" />
                </View>
                <View style={styles.payBtn}>
                  <Button
                    label="Settle up"
                    variant="secondary"
                    onPress={() => openBalances(room)}
                  />
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <Card style={styles.block}>
            <Text style={[typography.body, { color: c.textMuted }]}>You don’t owe anyone right now.</Text>
          </Card>
        )}

        {toCollect.length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Owed to you</Text>
            <Card style={styles.listCard}>
              {toCollect.map((room, index) => (
                <Pressable
                  key={room.room_id}
                  onPress={() => openBalances(room)}
                  accessibilityRole="button"
                  accessibilityLabel={`${room.name}, ${formatINR(room.my_net_paise)} to collect`}
                  style={({ pressed }) => [
                    styles.row,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                    pressed && { backgroundColor: c.surfaceAlt },
                    Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                  ]}
                >
                  <View style={styles.rowMain}>
                    <Text style={[typography.bodyStrong, { color: c.text }]} numberOfLines={1}>
                      {room.name}
                    </Text>
                    <Money paise={room.my_net_paise} tone="positive" direction="getBack" size="bodyStrong" />
                  </View>
                  <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                </Pressable>
              ))}
            </Card>
          </>
        ) : null}

        <View style={styles.sectionRow}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Recent</Text>
          <Pressable
            onPress={() => router.push('/activity/index')}
            accessibilityRole="button"
            accessibilityLabel="See all activity"
            style={({ pressed }) => [styles.seeAll, pressed && { opacity: 0.6 }]}
          >
            <Text style={[typography.label, { color: c.primary }]}>See all</Text>
          </Pressable>
        </View>

        {recent.length > 0 ? (
          <Card style={styles.listCard}>
            {recent.map((message, index) => (
              <View key={`${message.room_id}-${message.id}`} style={index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : undefined}>
                <ActivityRow
                  message={message}
                  roomName={roomNames.get(message.room_id) ?? 'Room'}
                  onPress={() => router.push({ pathname: '/room/[id]', params: { id: message.room_id } })}
                />
              </View>
            ))}
          </Card>
        ) : activityLoading ? (
          <View style={styles.skeletonList}>
            <Skeleton width="100%" height={56} />
            <Skeleton width="100%" height={56} />
          </View>
        ) : (
          <Card style={styles.block}>
            <Text style={[typography.body, { color: c.textMuted }]}>No bills or payments yet.</Text>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    padding: spacing.md,
    gap: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  sectionTitle: {
    ...typography.heading,
    marginTop: spacing.sm,
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  seeAll: {
    minHeight: 44,
    justifyContent: 'center',
  },
  listCard: {
    padding: 0,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 60,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowMain: {
    flex: 1,
    gap: 2,
  },
  payBtn: {
    width: 120,
  },
  block: {
    padding: spacing.md,
  },
  skeletonList: {
    gap: spacing.sm,
  },
});
