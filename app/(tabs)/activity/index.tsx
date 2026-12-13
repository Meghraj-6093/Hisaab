import { router } from 'expo-router';
import { History } from 'lucide-react-native';
import { useMemo, useState } from 'react';

import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityRow } from '@/components/ActivityRow';
import { Chip, EmptyState, Skeleton } from '@/components/ui';
import { useGuard } from '@/lib/guard';
import { useActivityAmounts, useMyRooms, useRoomActivity } from '@/lib/queries';
import { spacing, useTheme } from '@/styles/theme';
import type { Message } from '@/types/db';

export default function ActivityScreen() {
  const c = useTheme();
  const { ready } = useGuard();
  const { data: rooms, isLoading: roomsLoading, isRefetching: roomsRefetching, refetch: refetchRooms } = useMyRooms();

  const activeRooms = useMemo(() => (rooms ?? []).filter((r) => !r.archived_at), [rooms]);
  const roomNames = useMemo(() => new Map(activeRooms.map((r) => [r.room_id, r.name])), [activeRooms]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

  const activityQueries = useRoomActivity(activeRooms.map((r) => r.room_id));
  const activityLoading = activityQueries.some((q) => q.isLoading);
  const activityRefetching = activityQueries.some((q) => q.isRefetching);

  const all: Message[] = [];
  for (const q of activityQueries) {
    if (q.data) all.push(...q.data);
  }
  all.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id));
  const items = selectedRoomId ? all.filter((m) => m.room_id === selectedRoomId) : all;
  const { data: amounts } = useActivityAmounts(all);

  function refreshAll() {
    void refetchRooms();
    for (const q of activityQueries) void q.refetch();
  }

  if (!ready || (roomsLoading && !rooms)) {
    return (
      <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
        <View style={styles.skeletonList}>
          {[1, 2, 3, 4].map((k) => (
            <Skeleton key={k} width="100%" height={56} />
          ))}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.safe, { backgroundColor: c.bg }]}>
      <FlatList
        data={items}
        keyExtractor={(m) => `${m.room_id}-${m.id}`}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={roomsRefetching || activityRefetching}
            onRefresh={refreshAll}
            tintColor={c.primary}
          />
        }
        ListHeaderComponent={
          activeRooms.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Chip label="All rooms" selected={selectedRoomId === null} onPress={() => setSelectedRoomId(null)} />
              {activeRooms.map((r) => (
                <Chip
                  key={r.room_id}
                  label={r.name}
                  selected={selectedRoomId === r.room_id}
                  onPress={() => setSelectedRoomId(r.room_id)}
                />
              ))}
            </ScrollView>
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <View style={styles.rowWrap}>
          <ActivityRow
            message={item}
            amount={amounts?.[item.expense_id ?? item.payment_id ?? '']}
            first={index === 0}
            last={index === items.length - 1}
            roomName={roomNames.get(item.room_id) ?? 'Room'}
            onPress={() => router.push({ pathname: '/room/[id]', params: { id: item.room_id } })}
          />
          </View>
        )}
        ListEmptyComponent={
          activityLoading ? (
            <View style={styles.skeletonList}>
              {[1, 2, 3].map((k) => (
                <Skeleton key={k} width="100%" height={56} />
              ))}
            </View>
          ) : (
            <EmptyState
              icon={<History size={28} strokeWidth={2} color={c.textMuted} />}
              title="No activity yet"
              body="Bills, payments and settlements from all your rooms will be listed here."
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  list: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingBottom: spacing.xxl,
    flexGrow: 1,
  },
  rowWrap: {
    paddingHorizontal: spacing.md,
  },
  chips: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  skeletonList: {
    padding: spacing.md,
    gap: spacing.sm,
  },
});
