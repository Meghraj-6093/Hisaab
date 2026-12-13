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
import { useTabBarSpace } from '@/components/TabBar';
import {
  Button,
  Card,
  EmptyState,
  HeroAmount,
  IconButton,
  Skeleton,
} from '@/components/ui';
import { UpdateBanner } from '@/components/UpdateBanner';
import { dbErrorText, type ProFeature } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { SETTLED_THRESHOLD_PAISE, formatINR } from '@/lib/money';
import { canUsePush, getPushPermissionStatus, registerForPush } from '@/lib/push';
import { useMyPlan, useMyRooms } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeRoomsStyles } from '@/styles/rooms';
import { motion, pickById, useTheme } from '@/styles/theme';
import type { MyRoom, Room } from '@/types/db';

function balanceMeta(netPaise: number): {
  words: string;
  direction: 'getBack' | 'owe' | 'settled';
} {
  if (netPaise >= SETTLED_THRESHOLD_PAISE) return { words: 'You get back', direction: 'getBack' };
  if (netPaise <= -SETTLED_THRESHOLD_PAISE) return { words: 'You owe', direction: 'owe' };
  return { words: 'All settled', direction: 'settled' };
}

export default function RoomsScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeRoomsStyles(c), [c]);

  const tabSpace = useTabBarSpace();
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
  // The floating bar points at the biggest debt.
  const topDebt = useMemo(
    () =>
      activeRooms
        .filter((r) => r.my_net_paise <= -SETTLED_THRESHOLD_PAISE)
        .sort((a, b) => a.my_net_paise - b.my_net_paise)[0],
    [activeRooms]
  );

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
    const colour = pickById(item.room_id, c.roomPalette);
    const memberLabel =
      item.member_count === 1 ? '1 person' : `${item.member_count} people`;
    const amount = meta.direction === 'settled' ? null : formatINR(Math.abs(item.my_net_paise));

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
          accessibilityLabel={[item.name, memberLabel, meta.words, amount].filter(Boolean).join(', ')}
          style={({ pressed }) => [
            styles.roomCard,
            { backgroundColor: colour.bg },
            item.archived_at ? styles.roomCardArchived : null,
            pressed && styles.roomCardPressed,
            Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
          ]}
        >
          <View style={styles.roomTopRow}>
            <Text style={[styles.roomName, { color: colour.ink }]} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={[styles.roomMeta, { color: colour.ink }]} numberOfLines={1}>
              {memberLabel}
              {item.role === 'owner' ? ' · Owner' : ''}
              {item.archived_at ? ' · Archived' : ''}
            </Text>
          </View>
          <View>
            <Text style={[styles.roomWords, { color: colour.ink }]}>{meta.words}</Text>
            {amount ? (
              <Text style={[styles.roomAmount, { color: colour.ink }]} numberOfLines={1} adjustsFontSizeToFit>
                {amount}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    );
  }

  const header = (
    <View style={styles.header}>
      <Text style={styles.headerTitle} accessibilityRole="header">
        Rooms
      </Text>
      <IconButton
        icon={
          <Crown size={24} strokeWidth={2} color={plan?.is_pro ? c.warning : c.textMuted} />
        }
        label={plan?.is_pro ? 'Hisaab Pro active' : 'Hisaab Pro'}
        onPress={() => router.push('/pro')}
      />
      <Button label="Join" variant="secondary" accessibilityLabel="Join with code" onPress={() => router.push('/join')} style={styles.headerBtn} />
      <Button label="New" accessibilityLabel="New room" onPress={handleCreatePress} style={styles.headerBtn} />
    </View>
  );

  if (!ready || (isLoading && !rooms)) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        {header}
        <View style={styles.skeletonList}>
          <Skeleton width="55%" height={48} />
          {[1, 2, 3].map((k) => (
            <Skeleton key={k} width="100%" height={136} borderRadius={22} />
          ))}
        </View>
      </SafeAreaView>
    );
  }

  const listHeader = (
    <>
      {showPushPrompt ? (
        <Card style={styles.pushBanner}>
          <View style={styles.pushRow}>
            <Bell size={24} strokeWidth={2} color={c.text} />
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
        <View style={styles.hero}>
          <Text
            style={[
              styles.heroWords,
              heroMeta.direction === 'getBack' && { color: c.positive },
              heroMeta.direction === 'owe' && { color: c.negative },
            ]}
          >
            {heroMeta.words} across active rooms
          </Text>
          <HeroAmount paise={totalNet} />
        </View>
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

  const archivedList =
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

  const planQuota =
    plan && activeRooms.length > 0 ? (
      <View style={styles.heroFooter}>
        {plan.is_pro ? (
          <View style={styles.heroProBadge}>
            <Crown size={16} strokeWidth={2} color={c.warning} />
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
    ) : null;

  const listFooter = (
    <>
      {planQuota}
      {archivedList}
    </>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      {header}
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
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: tabSpace + (topDebt ? 80 : 0) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={c.primary}
          />
        }
      />

      {topDebt ? (
        <View style={[styles.oweWrap, { bottom: tabSpace }]}>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/balances/[roomId]', params: { roomId: topDebt.room_id } })
            }
            accessibilityRole="button"
            accessibilityLabel={`You owe ${formatINR(-topDebt.my_net_paise)} in ${topDebt.name}. Pay`}
            style={({ pressed }) => [
              styles.oweBar,
              pressed && { backgroundColor: c.surfaceAlt },
              Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
            ]}
          >
            <View style={styles.oweTextCol}>
              <Text style={styles.oweTitle} numberOfLines={1}>
                You owe {formatINR(-topDebt.my_net_paise)}
              </Text>
              <Text style={styles.oweRoom} numberOfLines={1}>
                in {topDebt.name}
              </Text>
            </View>
            <View style={styles.owePill}>
              <Text style={styles.owePillText}>Pay</Text>
            </View>
          </Pressable>
        </View>
      ) : null}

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
