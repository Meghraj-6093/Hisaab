import { router } from 'expo-router';
import { Bell, ChevronDown, ChevronRight, Crown, Users } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CreateRoomSheet } from '@/components/CreateRoomSheet';
import { InviteSheet } from '@/components/InviteSheet';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  IconButton,
  Money,
  ScreenHeader,
  Skeleton,
} from '@/components/ui';
import { UpdateBanner } from '@/components/UpdateBanner';
import { dbErrorText, type ProFeature } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { SETTLED_THRESHOLD_PAISE } from '@/lib/money';
import { canUsePush, getPushPermissionStatus, registerForPush } from '@/lib/push';
import { useMyPlan, useMyRooms } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeRoomsStyles } from '@/styles/rooms';
import { motion, useTheme } from '@/styles/theme';
import type { MyRoom, Room } from '@/types/db';

function balanceMeta(netPaise: number): {
  words: string;
  tone: 'positive' | 'negative' | 'muted';
  direction: 'getBack' | 'owe' | 'settled';
} {
  if (netPaise >= SETTLED_THRESHOLD_PAISE) {
    return { words: 'You get back', tone: 'positive', direction: 'getBack' };
  }
  if (netPaise <= -SETTLED_THRESHOLD_PAISE) {
    return { words: 'You owe', tone: 'negative', direction: 'owe' };
  }
  return { words: 'All settled', tone: 'muted', direction: 'settled' };
}

export default function RoomsScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeRoomsStyles(c), [c]);

  const { ready } = useGuard();
  const supabase = useSupabase();
  const { data: rooms, isLoading, isRefetching, error, refetch } = useMyRooms();
  const { data: plan } = useMyPlan();

  const [showCreate, setShowCreate] = useState(false);
  const [inviteRoom, setInviteRoom] = useState<Room | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [askingPush, setAskingPush] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!ready || !canUsePush()) return;
    let cancelled = false;
    void getPushPermissionStatus().then((status) => {
      if (!cancelled && status === 'undetermined') {
        setShowPushPrompt(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  const activeRooms = useMemo(
    () => (rooms ?? []).filter((r) => !r.archived_at),
    [rooms]
  );

  const archivedRooms = useMemo(
    () => (rooms ?? []).filter((r) => Boolean(r.archived_at)),
    [rooms]
  );

  const totalNet = useMemo(
    () => activeRooms.reduce((sum, r) => sum + r.my_net_paise, 0),
    [activeRooms]
  );

  const heroMeta = balanceMeta(totalNet);

  async function handleEnablePush() {
    if (askingPush) return;
    setAskingPush(true);
    try {
      await registerForPush(supabase);
    } finally {
      setAskingPush(false);
      setShowPushPrompt(false);
    }
  }

  function handleCreatePress() {
    if (
      plan &&
      !plan.is_pro &&
      plan.room_limit !== null &&
      plan.active_rooms >= plan.room_limit
    ) {
      setUpsellFeature('rooms');
      return;
    }
    setShowCreate(true);
  }

  function renderRoomCard(item: MyRoom) {
    const meta = balanceMeta(item.my_net_paise);
    const memberLabel =
      item.member_count === 1 ? '1 person' : `${item.member_count} people`;

    return (
      <Animated.View
        key={item.room_id}
        entering={reduceMotion ? undefined : FadeInDown.duration(motion.enter)}
      >
      <Pressable
        onPress={() =>
          router.push({ pathname: '/room/[id]', params: { id: item.room_id } })
        }
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${memberLabel}, ${meta.words}`}
        style={({ pressed }) => [
          styles.roomCard,
          pressed && styles.roomCardPressed,
          Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
        ]}
      >
        <View style={styles.roomTopRow}>
          <Avatar name={item.name} size={44} />
          <View style={styles.roomMainCol}>
            <Text style={styles.roomName} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={styles.roomMeta} numberOfLines={1}>
              {memberLabel}
              {item.role === 'owner' ? ' · Owner' : ''}
              {item.archived_at ? ' · Archived' : ''}
            </Text>
          </View>
          <View style={styles.roomAmountCol}>
            <Money
              paise={item.my_net_paise}
              tone={meta.tone}
              direction={meta.direction}
              size="bodyStrong"
            />
            <Text
              style={[
                styles.roomBalanceWords,
                meta.tone === 'positive' && { color: c.positive },
                meta.tone === 'negative' && { color: c.negative },
              ]}
            >
              {meta.words}
            </Text>
          </View>
        </View>
      </Pressable>
      </Animated.View>
    );
  }

  const headerRight = (
    <IconButton
      icon={
        <Crown
          size={24}
          strokeWidth={2}
          color={plan?.is_pro ? c.primary : c.textMuted}
        />
      }
      label={plan?.is_pro ? 'Hisaab Pro active' : 'Hisaab Pro'}
      onPress={() => router.push('/pro')}
    />
  );

  if (!ready || (isLoading && !rooms)) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        <ScreenHeader title="Rooms" showBack={false} right={headerRight} />
        <View style={styles.bodyWrap}>
          <View style={styles.innerWrap}>
            <View style={styles.skeletonList}>
              <Card tone="structure" style={styles.skeletonHero}>
                <Skeleton width="45%" height={14} />
                <Skeleton width="60%" height={32} />
                <Skeleton width="55%" height={14} />
              </Card>
              {[1, 2, 3].map((k) => (
                <View key={k} style={styles.skeletonCard}>
                  <View style={styles.skeletonRow}>
                    <Skeleton width={44} height={44} borderRadius={22} />
                    <View style={styles.roomMainCol}>
                      <Skeleton width="72%" height={18} />
                      <Skeleton width="40%" height={14} />
                    </View>
                  </View>
                  <Skeleton width="100%" height={18} />
                </View>
              ))}
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const listHeader = (
    <>
      {showPushPrompt ? (
        <Card style={styles.pushBanner}>
          <View style={styles.pushRow}>
            <Bell size={24} strokeWidth={2} color={c.primary} />
            <View style={styles.pushTextCol}>
              <Text style={styles.pushTitle}>Turn on notifications</Text>
              <Text style={styles.pushBody}>
                Get alerted when friends add bills or pay you back.
              </Text>
            </View>
          </View>
          <View style={styles.pushActions}>
            <Button
              label="Not now"
              variant="ghost"
              onPress={() => setShowPushPrompt(false)}
            />
            <Button
              label="Turn on"
              variant="primary"
              loading={askingPush}
              onPress={() => void handleEnablePush()}
            />
          </View>
        </Card>
      ) : null}

      {activeRooms.length > 0 ? (
        <Card tone="structure" style={styles.heroCard}>
          <Text style={styles.heroEyebrow}>Overall across active rooms</Text>
          <Text
            style={[
              styles.heroWords,
              {
                color:
                  heroMeta.tone === 'positive'
                    ? c.positive
                    : heroMeta.tone === 'negative'
                    ? c.negative
                    : c.textMuted,
              },
            ]}
          >
            {heroMeta.words}
          </Text>
          <Money
            paise={totalNet}
            tone={heroMeta.tone}
            direction={heroMeta.direction}
            size="display"
          />

          {plan ? (
            <View style={styles.heroFooter}>
              {plan.is_pro ? (
                <View style={styles.heroProBadge}>
                  <Crown size={16} strokeWidth={2} color={c.primary} />
                  <Text style={styles.heroQuotaText}>
                    Hisaab Pro · Unlimited rooms
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.heroQuotaText}>
                    {plan.active_rooms} of {plan.room_limit ?? 3} free active rooms
                  </Text>
                  <Pressable
                    onPress={() => router.push('/pro')}
                    accessibilityRole="button"
                    accessibilityLabel="Upgrade to Hisaab Pro"
                    style={({ pressed }) => [
                      styles.heroUpgradeBtn,
                      pressed && { backgroundColor: c.surfaceAlt },
                      Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                    ]}
                  >
                    <Text style={styles.heroUpgradeText}>Get Pro</Text>
                  </Pressable>
                </>
              )}
            </View>
          ) : null}
        </Card>
      ) : null}

      {error ? (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>{dbErrorText(error)}</Text>
          <Button
            label="Try again"
            variant="secondary"
            onPress={() => void refetch()}
          />
        </Card>
      ) : null}

      {activeRooms.length > 0 ? (
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>
            Active rooms ({activeRooms.length})
          </Text>
        </View>
      ) : null}
    </>
  );

  const listEmpty =
    !error && archivedRooms.length === 0 ? (
      <EmptyState
        icon={<Users size={28} strokeWidth={2} color={c.textMuted} />}
        title="No rooms yet"
        body="Create a room for a trip, flat, or dinner, or join an existing one with a code."
        actionLabel="Create room"
        onAction={handleCreatePress}
      />
    ) : !error ? (
      <EmptyState
        icon={<Users size={28} strokeWidth={2} color={c.textMuted} />}
        title="No active rooms"
        body="All your rooms are archived below. Create a new room whenever you are ready."
        actionLabel="Create room"
        onAction={handleCreatePress}
      />
    ) : null;

  const listFooter =
    archivedRooms.length > 0 ? (
      <View style={styles.archivedSection}>
        <Pressable
          style={({ pressed }) => [
            styles.archivedToggle,
            pressed && { opacity: 0.7 },
            Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
          ]}
          onPress={() => setShowArchived((prev) => !prev)}
          accessibilityRole="button"
          accessibilityLabel={`${showArchived ? 'Hide' : 'Show'} archived rooms (${archivedRooms.length})`}
        >
          {showArchived ? (
            <ChevronDown size={20} strokeWidth={2} color={c.textMuted} />
          ) : (
            <ChevronRight size={20} strokeWidth={2} color={c.textMuted} />
          )}
          <Text style={styles.archivedToggleText}>
            Archived ({archivedRooms.length})
          </Text>
        </Pressable>
        {showArchived ? archivedRooms.map(renderRoomCard) : null}
      </View>
    ) : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScreenHeader title="Rooms" showBack={false} right={headerRight} />

      <View style={styles.bodyWrap}>
        <View style={styles.innerWrap}>
          <View style={styles.bannerWrap}>
            <UpdateBanner />
          </View>

          <FlatList<MyRoom>
            data={activeRooms}
            keyExtractor={(item) => item.room_id}
            renderItem={({ item }) => renderRoomCard(item)}
            ListHeaderComponent={listHeader}
            ListEmptyComponent={listEmpty ?? undefined}
            ListFooterComponent={listFooter ?? undefined}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => void refetch()}
                tintColor={c.primary}
              />
            }
          />
        </View>

        <View style={styles.ctaOuter}>
          <View style={styles.ctaInner}>
            <View style={styles.ctaBtn}>
              <Button
                label="Create room"
                variant="primary"
                onPress={handleCreatePress}
                fullWidth
              />
            </View>
            <View style={styles.ctaBtn}>
              <Button
                label="Join with code"
                variant="secondary"
                onPress={() => router.push('/join')}
                fullWidth
              />
            </View>
          </View>
        </View>
      </View>

      <CreateRoomSheet
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(room) => {
          setShowCreate(false);
          setInviteRoom(room);
        }}
        onProRequired={(feat) => {
          setShowCreate(false);
          setUpsellFeature(feat);
        }}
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
