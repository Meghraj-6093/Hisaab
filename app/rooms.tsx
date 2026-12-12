import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CreateRoomSheet } from '@/components/CreateRoomSheet';
import { InviteSheet } from '@/components/InviteSheet';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { UpdateBanner } from '@/components/UpdateBanner';
import { dbErrorText, type ProFeature } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { netLabel } from '@/lib/money';
import { canUsePush, getPushPermissionStatus, registerForPush } from '@/lib/push';
import { useMyPlan, useMyRooms } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeRoomsStyles } from '@/styles/rooms';
import { colors } from '@/styles/theme';
import type { MyRoom, Room } from '@/types/db';

export default function RoomsScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeRoomsStyles(c), [c]);

  const { ready } = useGuard();
  const supabase = useSupabase();
  const router = useRouter();
  const { data: rooms, isLoading, isRefetching, error, refetch } = useMyRooms();
  const { data: plan } = useMyPlan();

  const [createOpen, setCreateOpen] = useState(false);
  const [inviteRoom, setInviteRoom] = useState<Room | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

  useEffect(() => {
    if (!ready || !canUsePush()) return;
    void getPushPermissionStatus().then((status) => {
      if (status === 'granted') {
        void registerForPush(supabase);
      } else if (status === 'undetermined') {
        setShowPushPrompt(true);
      }
    });
  }, [ready, supabase]);

  const activeRooms = useMemo(
    () => (rooms ?? []).filter((r) => !r.archived_at),
    [rooms]
  );
  const archivedRooms = useMemo(
    () => (rooms ?? []).filter((r) => Boolean(r.archived_at)),
    [rooms]
  );

  if (!ready) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </SafeAreaView>
    );
  }

  function renderItem({ item }: { item: MyRoom }) {
    const net = netLabel(item.my_net_paise);
    return (
      <Pressable
        style={({ pressed }) => [styles.roomCard, pressed && styles.roomCardPressed]}
        onPress={() => router.push({ pathname: '/room/[id]', params: { id: item.room_id } })}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${net.text}`}
      >
        <View style={styles.emojiCircle}>
          <Text style={styles.emojiText}>{item.emoji}</Text>
        </View>
        <View style={styles.roomMeta}>
          <Text style={styles.roomName} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.roomRole}>
            {item.member_count} {item.member_count === 1 ? 'member' : 'members'} · {item.role === 'owner' ? 'Owner' : 'Member'}
          </Text>
        </View>
        <Text
          style={
            net.kind === 'getBack'
              ? styles.netPositive
              : net.kind === 'owe'
              ? styles.netNegative
              : styles.netSettled
          }
        >
          {net.kind === 'settled' ? 'Settled' : net.text}
        </Text>
      </Pressable>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrapper}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Rooms</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Pressable
              style={styles.signOutBtn}
              onPress={() => router.push('/spending')}
              accessibilityRole="button"
              accessibilityLabel="Spending"
            >
              <Text style={styles.signOutText}>Spending</Text>
            </Pressable>
            <Pressable
              style={styles.signOutBtn}
              onPress={() => router.push('/pro')}
              accessibilityRole="button"
              accessibilityLabel="Hisaab Pro"
            >
              <Text style={[styles.signOutText, { color: c.primary }]}>Pro</Text>
            </Pressable>
            <Pressable
              style={styles.signOutBtn}
              onPress={() => router.push('/settings')}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Text style={styles.signOutText}>Settings</Text>
            </Pressable>
          </View>
        </View>

        <UpdateBanner />

        {plan && !plan.is_pro && plan.room_limit !== null ? (
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 10,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Text style={{ fontSize: 13, color: c.textMuted }}>
              {plan.active_rooms} of {plan.room_limit} active rooms
            </Text>
            <Pressable onPress={() => setUpsellFeature('rooms')}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: c.primary }}>
                Get Pro
              </Text>
            </Pressable>
          </View>
        ) : null}

        {showPushPrompt ? (
          <View
            style={{
              backgroundColor: c.surfaceAlt,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
              paddingHorizontal: 16,
              paddingVertical: 10,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <Text style={{ flex: 1, fontSize: 13, color: c.text }}>
              Turn on notifications to hear about new bills and payments
            </Text>
            <Pressable
              onPress={async () => {
                await registerForPush(supabase);
                setShowPushPrompt(false);
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: '600', color: c.primary }}>
                Turn on
              </Text>
            </Pressable>
            <Pressable onPress={() => setShowPushPrompt(false)}>
              <Text style={{ fontSize: 13, color: c.textMuted }}>Later</Text>
            </Pressable>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.emptyContainer}>
            <ActivityIndicator color={c.primary} />
          </View>
        ) : error ? (
          <View style={styles.emptyContainer}>
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{dbErrorText(error)}</Text>
              <Pressable style={styles.secondaryButton} onPress={() => void refetch()}>
                <Text style={styles.secondaryButtonText}>Try again</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <FlatList
            data={activeRooms}
            keyExtractor={(item) => item.room_id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => void refetch()}
                tintColor={c.primary}
              />
            }
            ListEmptyComponent={
              archivedRooms.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyTitle}>No rooms yet</Text>
                  <Text style={styles.emptyBody}>
                    Make a room for a trip, your flat or a dinner, then invite friends with a code.
                  </Text>
                </View>
              ) : undefined
            }
            ListFooterComponent={
              archivedRooms.length > 0 ? (
                <View style={{ gap: 12, marginTop: 12 }}>
                  <Pressable
                    style={{ paddingVertical: 8 }}
                    onPress={() => setShowArchived((v) => !v)}
                  >
                    <Text style={styles.roomRole}>
                      {showArchived ? '▼' : '▶'} Archived ({archivedRooms.length})
                    </Text>
                  </Pressable>
                  {showArchived
                    ? archivedRooms.map((item) => (
                        <View key={item.room_id} style={{ opacity: 0.6 }}>
                          {renderItem({ item })}
                        </View>
                      ))
                    : null}
                </View>
              ) : undefined
            }
          />
        )}

        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.secondaryButtonPressed]}
            onPress={() => router.push('/join')}
            accessibilityRole="button"
            accessibilityLabel="Join with code"
          >
            <Text style={styles.secondaryButtonText}>Join with code</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed]}
            onPress={() => setCreateOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Create room"
          >
            <Text style={styles.primaryButtonText}>Create room</Text>
          </Pressable>
        </View>
      </View>

      <CreateRoomSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(room) => {
          setCreateOpen(false);
          setInviteRoom(room);
        }}
        onProRequired={(feat) => setUpsellFeature(feat)}
      />

      <InviteSheet
        room={inviteRoom}
        onClose={() => setInviteRoom(null)}
        onOpenRoom={(roomId) => {
          setInviteRoom(null);
          router.push({ pathname: '/room/[id]', params: { id: roomId } });
        }}
      />

      <ProUpsellSheet
        open={Boolean(upsellFeature)}
        feature={upsellFeature}
        onClose={() => setUpsellFeature(null)}
      />
    </SafeAreaView>
  );
}
