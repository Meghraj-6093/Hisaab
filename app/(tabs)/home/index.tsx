import { router } from 'expo-router';
import { CheckCircle2, Users } from 'lucide-react-native';
import { useMemo } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityRow } from '@/components/ActivityRow';
import { BudgetNotice } from '@/components/BudgetNotice';
import { OutboxBanner } from '@/components/OutboxBanner';
import { useTabBarSpace } from '@/components/TabBar';
import { UpdateBanner } from '@/components/UpdateBanner';
import { Avatar, Button, EmptyState, HeroAmount, Skeleton } from '@/components/ui';
import { useGuard } from '@/lib/guard';
import { SETTLED_THRESHOLD_PAISE, formatINR } from '@/lib/money';
import { useActivityAmounts, useMyProfile, useMyRooms, useRoomActivity } from '@/lib/queries';
import { pickById, radius, spacing, tabularNums, typography, useTheme } from '@/styles/theme';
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
  const tabSpace = useTabBarSpace();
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
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
        <View style={[styles.column, styles.top]}>
          <Skeleton width="40%" height={14} />
          <Skeleton width="60%" height={48} />
          <Skeleton width="100%" height={120} borderRadius={radius.card} />
        </View>
      </SafeAreaView>
    );
  }

  if (activeRooms.length === 0) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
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

  // The top leads with one thing: what you owe first, then what is owed to you.
  const heroTone = toPay.length > 0 ? 'owe' : toCollect.length > 0 ? 'collect' : 'settled';
  const nextToPay = toPay[0];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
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
        <View style={[styles.column, styles.top]}>
          <View style={styles.greetingRow}>
            {profile ? <Avatar userId={profile.id} name={profile.display_name} size={36} /> : null}
            <Text style={[typography.label, { color: c.textMuted }]}>
              {greeting(new Date())}
              {firstName ? `, ${firstName}` : ''}
            </Text>
          </View>

          <UpdateBanner />
          <OutboxBanner />
          <BudgetNotice />

          <View style={styles.hero}>
            {heroTone === 'owe' ? (
              <>
                <Text style={[typography.label, { color: c.negative }]}>You owe</Text>
                <HeroAmount paise={totalOwe} />
                <Text style={[typography.caption, { color: c.textMuted }]}>
                  across {toPay.length} {toPay.length === 1 ? 'room' : 'rooms'}
                </Text>
                {nextToPay ? (
                  <Button
                    label={`Settle up in ${nextToPay.name}`}
                    onPress={() => openBalances(nextToPay)}
                    style={styles.heroAction}
                  />
                ) : null}
              </>
            ) : heroTone === 'collect' ? (
              <>
                <Text style={[typography.label, { color: c.positive }]}>
                  You get back across {toCollect.length} {toCollect.length === 1 ? 'room' : 'rooms'}
                </Text>
                <HeroAmount paise={totalCollect} />
              </>
            ) : (
              <>
                <CheckCircle2 size={40} strokeWidth={2} color={c.positive} />
                <Text style={[typography.hero, { color: c.text }]}>All settled</Text>
                <Text style={[typography.caption, { color: c.textMuted }]}>Nothing to settle across your rooms.</Text>
              </>
            )}
          </View>

          {heroTone === 'owe' && totalCollect > 0 ? (
            <View style={[styles.collect, { backgroundColor: c.surface }]}>
              <View>
                <Text style={[typography.caption, { color: c.textMuted }]}>Owed to you</Text>
                <Text style={[typography.title, tabularNums, { color: c.positive }]}>{formatINR(totalCollect)}</Text>
              </View>
              <View style={styles.stack}>
                {toCollect.slice(0, 3).map((room, index) => (
                  <View key={room.room_id} style={index > 0 && styles.overlap}>
                    <Avatar userId={room.room_id} name={room.name} size={36} />
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tileRow}
          contentContainerStyle={styles.tiles}
        >
          {activeRooms.map((room) => {
            const owe = room.my_net_paise <= -SETTLED_THRESHOLD_PAISE;
            const get = room.my_net_paise >= SETTLED_THRESHOLD_PAISE;
            const label = owe ? 'You owe' : get ? 'You get back' : 'All settled';
            const colour = pickById(room.room_id, c.roomPalette);
            return (
              <Pressable
                key={room.room_id}
                onPress={() => openRoom(room.room_id)}
                accessibilityRole="button"
                accessibilityLabel={`${room.name}, ${label}`}
                style={({ pressed }) => [
                  styles.tile,
                  { backgroundColor: colour.bg },
                  pressed && styles.tilePressed,
                  Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                ]}
              >
                <Text style={[typography.bodyStrong, { color: colour.ink }]} numberOfLines={2}>
                  {room.name}
                </Text>
                <View>
                  <Text style={[typography.caption, { color: colour.ink }]} numberOfLines={1}>
                    {label}
                  </Text>
                  {owe || get ? (
                    <Text style={[typography.title, tabularNums, { color: colour.ink }]} numberOfLines={1} adjustsFontSizeToFit>
                      {formatINR(Math.abs(room.my_net_paise))}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[styles.sheet, { backgroundColor: c.sheet, paddingBottom: tabSpace }]}>
          <View style={[styles.column, styles.sheetColumn]}>
            <View style={styles.sectionRow}>
              <Text style={[typography.heading, { color: c.onSheet }]}>Lately</Text>
              <Pressable
                onPress={() => router.push('/activity/index')}
                accessibilityRole="button"
                accessibilityLabel="See all activity"
                style={({ pressed }) => [styles.seeAll, pressed && { opacity: 0.6 }]}
              >
                <Text style={[typography.label, { color: c.onSheetMuted }]}>See all</Text>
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
                    last={index === recent.length - 1}
                    onSheet
                    onPress={() => openRoom(message.room_id)}
                  />
                ))}
              </View>
            ) : (
              <Text style={[typography.body, styles.emptyLine, { color: c.onSheetMuted }]}>
                {activityLoading ? 'Loading…' : 'No bills or payments yet.'}
              </Text>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
  },
  column: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  top: {
    padding: spacing.md,
    gap: spacing.md,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  hero: {
    alignItems: 'flex-start',
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  heroAction: {
    marginTop: spacing.sm,
  },
  collect: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.card,
    padding: spacing.md,
    gap: spacing.md,
  },
  stack: {
    flexDirection: 'row',
  },
  overlap: {
    marginLeft: -spacing.sm,
  },
  tileRow: {
    flexGrow: 0,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  tiles: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  tile: {
    width: 156,
    minHeight: 128,
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.card,
    gap: spacing.sm,
  },
  tilePressed: {
    transform: [{ scale: 0.97 }],
  },
  sheet: {
    flexGrow: 1,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: spacing.sm,
  },
  sheetColumn: {
    gap: spacing.xs,
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  seeAll: {
    minHeight: 48,
    justifyContent: 'center',
  },
  emptyLine: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
});
