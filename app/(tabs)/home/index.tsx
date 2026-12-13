import { router } from 'expo-router';
import { CheckCircle2, Users } from 'lucide-react-native';
import { useMemo } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityRow } from '@/components/ActivityRow';
import { Avatar, Button, Card, EmptyState, Money, Skeleton } from '@/components/ui';
import { useGuard } from '@/lib/guard';
import { SETTLED_THRESHOLD_PAISE, formatINR } from '@/lib/money';
import { useActivityAmounts, useMyProfile, useMyRooms, useRoomActivity } from '@/lib/queries';
import { radius, spacing, typography, useTheme } from '@/styles/theme';
import type { Message, MyRoom } from '@/types/db';

const RECENT_COUNT = 6;

function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const c = useTheme();
  const { ready } = useGuard();
  const { data: profile } = useMyProfile();
  const { data: rooms, isLoading, isRefetching, refetch } = useMyRooms();

  const activeRooms = useMemo(() => (rooms ?? []).filter((r) => !r.archived_at), [rooms]);
  const roomNames = useMemo(() => new Map(activeRooms.map((r) => [r.room_id, r.name])), [activeRooms]);

  const toPay = useMemo(
    () => activeRooms.filter((r) => r.my_net_paise <= -SETTLED_THRESHOLD_PAISE).sort((a, b) => a.my_net_paise - b.my_net_paise),
    [activeRooms]
  );
  const toCollect = useMemo(
    () => activeRooms.filter((r) => r.my_net_paise >= SETTLED_THRESHOLD_PAISE).sort((a, b) => b.my_net_paise - a.my_net_paise),
    [activeRooms]
  );
  const totalOwe = toPay.reduce((sum, r) => sum - r.my_net_paise, 0);
  const totalCollect = toCollect.reduce((sum, r) => sum + r.my_net_paise, 0);

  const activityQueries = useRoomActivity(activeRooms.map((r) => r.room_id));
  const recent = useMemo(() => {
    const all: Message[] = activityQueries.flatMap((q) => q.data ?? []);
    all.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id));
    return all.slice(0, RECENT_COUNT);
  }, [activityQueries]);
  const { data: amounts } = useActivityAmounts(recent);
  const activityLoading = activityQueries.some((q) => q.isLoading);
  const activityRefetching = activityQueries.some((q) => q.isRefetching);

  const firstName = profile?.display_name?.trim().split(/\s+/)[0];

  function openBalances(room: MyRoom) {
    router.push({ pathname: '/balances/[roomId]', params: { roomId: room.room_id } });
  }
  function openRoom(roomId: string) {
    router.push({ pathname: '/room/[id]', params: { id: roomId } });
  }

  if (!ready || (isLoading && !rooms)) {
    return (
      <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
        <View style={styles.content}>
          <Skeleton width="40%" height={14} />
          <Skeleton width="100%" height={150} borderRadius={radius.card} />
          <Skeleton width="100%" height={110} borderRadius={radius.card} />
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

  // The hero leads with one thing: what you owe first, then what is owed to you.
  const heroTone = toPay.length > 0 ? 'owe' : toCollect.length > 0 ? 'collect' : 'settled';
  const nextToPay = toPay[0];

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
        <Text style={[typography.label, { color: c.textMuted }]}>
          {greeting(new Date())}
          {firstName ? `, ${firstName}` : ''}
        </Text>

        <Card tone="structure" style={styles.hero}>
          {heroTone === 'owe' ? (
            <>
              <Text style={[typography.heading, { color: c.text }]}>You owe</Text>
              <Money paise={totalOwe} tone="negative" direction="owe" size="display" />
              <Text style={[typography.caption, { color: c.textMuted }]}>
                across {toPay.length} {toPay.length === 1 ? 'room' : 'rooms'}
                {totalCollect > 0 ? ` · ${formatINR(totalCollect)} owed to you` : ''}
              </Text>
              {nextToPay ? (
                <View style={styles.heroAction}>
                  <Button label={`Settle up in ${nextToPay.name}`} onPress={() => openBalances(nextToPay)} fullWidth />
                </View>
              ) : null}
            </>
          ) : heroTone === 'collect' ? (
            <>
              <Text style={[typography.label, { color: c.text }]}>
                You get back across {toCollect.length} {toCollect.length === 1 ? 'room' : 'rooms'}
              </Text>
              <Money paise={totalCollect} tone="positive" direction="getBack" size="display" />
            </>
          ) : (
            <>
              <CheckCircle2 size={32} strokeWidth={2} color={c.positive} />
              <Text style={[typography.title, { color: c.text }]}>All settled</Text>
              <Text style={[typography.caption, { color: c.textMuted }]}>Nothing to settle across your rooms.</Text>
            </>
          )}
        </Card>

        <View style={styles.sectionRow}>
          <Text style={[typography.heading, { color: c.text }]}>Rooms</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
          {activeRooms.map((room) => {
            const owe = room.my_net_paise <= -SETTLED_THRESHOLD_PAISE;
            const get = room.my_net_paise >= SETTLED_THRESHOLD_PAISE;
            const dot = owe ? c.negative : get ? c.positive : c.surface;
            const label = owe ? 'You owe' : get ? 'You get back' : 'All settled';
            return (
              <Pressable
                key={room.room_id}
                onPress={() => openRoom(room.room_id)}
                accessibilityRole="button"
                accessibilityLabel={`${room.name}, ${label}`}
                style={({ pressed }) => [
                  styles.tile,
                  { backgroundColor: pressed ? c.surfaceAlt : c.surface, borderColor: c.border },
                  Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                ]}
              >
                <Avatar userId={room.room_id} name={room.name} size={44} />
                <Text style={[typography.bodyStrong, { color: c.text }]} numberOfLines={1}>
                  {room.name}
                </Text>
                <View style={styles.tileStatus}>
                  <View style={[styles.dot, { backgroundColor: dot, borderColor: c.border }]} />
                  <Text style={[typography.caption, { color: c.textMuted }]} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sectionRow}>
          <Text style={[typography.heading, { color: c.text }]}>Lately</Text>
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
          <View>
            {recent.map((message, index) => (
              <ActivityRow
                key={`${message.room_id}-${message.id}`}
                message={message}
                roomName={roomNames.get(message.room_id) ?? 'Room'}
                amount={amounts?.[message.expense_id ?? message.payment_id ?? '']}
                first={index === 0}
                last={index === recent.length - 1}
                onPress={() => openRoom(message.room_id)}
              />
            ))}
          </View>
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
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  hero: {
    gap: 0,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'flex-start',
  },
  heroAction: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  seeAll: {
    minHeight: 44,
    justifyContent: 'center',
  },
  tiles: {
    gap: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    paddingRight: spacing.sm,
  },
  tile: {
    width: 150,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 2,
    gap: spacing.xs,
  },
  tileStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  block: {
    padding: spacing.md,
  },
  skeletonList: {
    gap: spacing.sm,
  },
});
