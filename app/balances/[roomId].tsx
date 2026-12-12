import { useAuth } from '@clerk/expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PaymentCard } from '@/components/PaymentCard';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { newRequestId } from '@/lib/ids';
import {
  formatINR,
  MAX_BILL_PAISE,
  netLabel,
  parseRupeesToPaise,
  SETTLED_THRESHOLD_PAISE,
  settleUp,
  toUpiAmount,
  type Transfer,
} from '@/lib/money';
import { useRecordCashReceived } from '@/lib/mutations';
import { useBalances, usePending, useRoom, useRoomPeople } from '@/lib/queries';
import { makeBalancesStyles } from '@/styles/balances';
import { colors, radius, spacing, typography } from '@/styles/theme';

const MIN_CASH_PAISE = 100; // ₹1

type CashModalState = {
  fromUser: string;
  fromName: string;
  requestId: string;
  editable: boolean;
};

export default function BalancesScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeBalancesStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const { roomId: rawRoomId } = useLocalSearchParams<{ roomId: string }>();
  const roomId = typeof rawRoomId === 'string' ? rawRoomId : '';
  const router = useRouter();

  const { data: room } = useRoom(roomId);
  const isArchived = Boolean(room?.archived_at);
  const { data: people, isLoading: peopleLoading } = useRoomPeople(roomId);
  const {
    data: balances,
    isLoading: balancesLoading,
    isRefetching,
    refetch,
  } = useBalances(roomId);
  const { data: pendingList } = usePending(roomId);
  const recordCash = useRecordCashReceived(roomId);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cashModal, setCashModal] = useState<CashModalState | null>(null);
  const [cashAmountText, setCashAmountText] = useState('');
  const [cashError, setCashError] = useState<string | null>(null);
  const [justSettled, setJustSettled] = useState(false);

  const prevNetRef = useRef<number | null>(null);

  const nameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of people ?? []) {
      map.set(p.user_id, p.display_name);
    }
    return map;
  }, [people]);

  const myNet = useMemo(() => {
    const row = (balances ?? []).find((b) => b.user_id === userId);
    return row?.net_paise ?? 0;
  }, [balances, userId]);

  useEffect(() => {
    const prev = prevNetRef.current;
    if (
      prev !== null &&
      Math.abs(prev) >= SETTLED_THRESHOLD_PAISE &&
      Math.abs(myNet) < SETTLED_THRESHOLD_PAISE
    ) {
      setJustSettled(true);
    }
    if (!balancesLoading) {
      prevNetRef.current = myNet;
    }
  }, [myNet, balancesLoading]);

  const hero = netLabel(myNet);

  const waitingForYou = useMemo(
    () => (pendingList ?? []).filter((p) => p.to_user === userId),
    [pendingList, userId]
  );
  const waitingForOthers = useMemo(
    () => (pendingList ?? []).filter((p) => p.from_user === userId),
    [pendingList, userId]
  );

  const plan = useMemo<Transfer[]>(() => {
    const rows = balances ?? [];
    if (rows.length === 0) return [];
    const nets = Object.fromEntries(rows.map((r) => [r.user_id, r.net_paise]));
    const transfers = settleUp(nets);
    return [...transfers].sort((a, b) => {
      const aMine = a.from === userId || a.to === userId ? 0 : 1;
      const bMine = b.from === userId || b.to === userId ? 0 : 1;
      return aMine - bMine;
    });
  }, [balances, userId]);

  const sortedBalances = useMemo(() => {
    return [...(balances ?? [])].sort((a, b) => {
      if (a.user_id === userId) return -1;
      if (b.user_id === userId) return 1;
      return Math.abs(b.net_paise) - Math.abs(a.net_paise);
    });
  }, [balances, userId]);

  const parsedCashPaise = parseRupeesToPaise(cashAmountText);
  const cashValid =
    parsedCashPaise !== null &&
    parsedCashPaise >= MIN_CASH_PAISE &&
    parsedCashPaise <= MAX_BILL_PAISE;

  function openCashDialog(fromUser: string, defaultPaise: number, editable: boolean) {
    setCashError(null);
    setCashAmountText(toUpiAmount(defaultPaise).replace(/\.00$/, ''));
    setCashModal({
      fromUser,
      fromName: nameMap.get(fromUser) ?? 'Friend',
      requestId: newRequestId(),
      editable,
    });
  }

  async function submitCash() {
    if (!cashModal || !cashValid || parsedCashPaise === null || recordCash.isPending) return;
    setCashError(null);
    try {
      await recordCash.mutateAsync({
        from_user: cashModal.fromUser,
        amount_paise: parsedCashPaise,
        client_request_id: cashModal.requestId,
      });
      setCashModal(null);
    } catch (e) {
      setCashError(dbErrorText(e));
    }
  }

  if (!ready || peopleLoading || balancesLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={c.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrapper}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {room ? `${room.emoji} ${room.name}` : 'Balances'}
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor={c.primary}
            />
          }
        >
          <View style={styles.heroCard}>
            <Text
              style={
                hero.kind === 'getBack'
                  ? styles.heroPositive
                  : hero.kind === 'owe'
                  ? styles.heroNegative
                  : styles.heroSettled
              }
            >
              {hero.kind === 'settled' ? 'All settled' : hero.text}
            </Text>
            {justSettled ? (
              <Text style={[styles.helper, { color: c.positive }]}>
                You're all settled up in this room.
              </Text>
            ) : null}
          </View>

          {waitingForYou.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Waiting for you</Text>
              {waitingForYou.map((p) => (
                <PaymentCard
                  key={p.id}
                  payment={p}
                  myUserId={userId}
                  fromName={nameMap.get(p.from_user) ?? 'Former member'}
                  toName={nameMap.get(p.to_user) ?? 'You'}
                  fullWidth
                />
              ))}
            </View>
          ) : null}

          {waitingForOthers.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Waiting for others</Text>
              {waitingForOthers.map((p) => (
                <PaymentCard
                  key={p.id}
                  payment={p}
                  myUserId={userId}
                  fromName={nameMap.get(p.from_user) ?? 'You'}
                  toName={nameMap.get(p.to_user) ?? 'Former member'}
                  fullWidth
                />
              ))}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Settle up</Text>
            <Text style={styles.helper}>
              This is the fewest payments that clears everything.
            </Text>

            {plan.length === 0 ? (
              <Text style={styles.heroSettled}>Everyone is settled up</Text>
            ) : (
              plan.map((t) => {
                const iPay = t.from === userId;
                const iReceive = t.to === userId;
                const fromName = iPay
                  ? 'You'
                  : nameMap.get(t.from) ?? 'Former member';
                const toName = iReceive
                  ? 'you'
                  : nameMap.get(t.to) ?? 'Former member';
                const verb = iPay ? 'pay' : 'pays';
                const involvesMe = iPay || iReceive;
                const pendingBetween = (pendingList ?? [])
                  .filter((p) => p.from_user === t.from && p.to_user === t.to)
                  .reduce((sum, p) => sum + p.amount_paise, 0);

                return (
                  <View key={`${t.from}-${t.to}`} style={styles.planRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={involvesMe ? styles.planTextMine : styles.planTextOther}>
                        {fromName} {verb} {toName} {formatINR(t.amountPaise)}
                      </Text>
                      {pendingBetween > 0 ? (
                        <Text style={styles.helper}>
                          {formatINR(pendingBetween)} waiting for confirmation
                        </Text>
                      ) : null}
                    </View>
                    {!isArchived && iPay ? (
                      <Pressable
                        style={{
                          backgroundColor: c.primary,
                          borderRadius: 12,
                          paddingHorizontal: 16,
                          height: 40,
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                        onPress={() =>
                          router.push({
                            pathname: '/pay',
                            params: {
                              roomId,
                              to: t.to,
                              amount: String(t.amountPaise),
                            },
                          })
                        }
                      >
                        <Text style={{ color: c.onPrimary, fontWeight: '600', fontSize: 14 }}>
                          Pay
                        </Text>
                      </Pressable>
                    ) : !isArchived && iReceive ? (
                      <Pressable
                        style={{
                          backgroundColor: c.surface,
                          borderWidth: 1,
                          borderColor: c.primary,
                          borderRadius: 12,
                          paddingHorizontal: 14,
                          height: 40,
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                        onPress={() => openCashDialog(t.from, t.amountPaise, false)}
                      >
                        <Text style={{ color: c.primary, fontWeight: '600', fontSize: 14 }}>
                          Got cash
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Everyone</Text>
            {sortedBalances.map((b) => {
              const isMe = b.user_id === userId;
              const name = isMe
                ? `${nameMap.get(b.user_id) ?? 'You'} (You)`
                : nameMap.get(b.user_id) ?? 'Former member';
              const settled = Math.abs(b.net_paise) < SETTLED_THRESHOLD_PAISE;
              const expanded = expandedId === b.user_id;
              const canRecordCash = !isArchived && !isMe && b.net_paise <= -SETTLED_THRESHOLD_PAISE && myNet > 0;

              return (
                <Pressable
                  key={b.user_id}
                  style={styles.personRow}
                  onPress={() => setExpandedId(expanded ? null : b.user_id)}
                >
                  <View style={styles.personTop}>
                    <Text style={styles.personName}>{name}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Text
                        style={
                          settled
                            ? styles.netSettled
                            : b.net_paise > 0
                            ? styles.netPositive
                            : styles.netNegative
                        }
                      >
                        {settled
                          ? 'Settled'
                          : b.net_paise > 0
                          ? `gets back ${formatINR(b.net_paise)}`
                          : `owes ${formatINR(-b.net_paise)}`}
                      </Text>
                      {canRecordCash ? (
                        <Pressable
                          style={{
                            borderWidth: 1,
                            borderColor: c.border,
                            borderRadius: 8,
                            paddingHorizontal: 10,
                            height: 32,
                            justifyContent: 'center',
                          }}
                          onPress={() =>
                            openCashDialog(b.user_id, Math.min(-b.net_paise, myNet), true)
                          }
                        >
                          <Text style={{ ...typography.caption, color: c.primary }}>
                            Record cash
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  {expanded ? (
                    <Text style={styles.personDetail}>
                      Paid {formatINR(b.paid_paise)} · Share {formatINR(b.share_paise)}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      <Modal
        visible={cashModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!recordCash.isPending) setCashModal(null);
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: c.overlay,
            justifyContent: 'center',
            alignItems: 'center',
            padding: spacing.lg,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 420,
              backgroundColor: c.surface,
              borderRadius: radius.card,
              padding: spacing.xl,
              gap: spacing.md,
            }}
          >
            <Text style={styles.sectionHeading}>
              {cashValid && parsedCashPaise !== null
                ? `Record ${formatINR(parsedCashPaise)} cash from ${cashModal?.fromName}?`
                : `Record cash from ${cashModal?.fromName}`}
            </Text>
            <Text style={styles.helper}>
              This counts as confirmed right away.
            </Text>

            {cashModal?.editable ? (
              <TextInput
                style={{
                  height: 48,
                  borderRadius: radius.input,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.bg,
                  paddingHorizontal: spacing.md,
                  ...typography.heading,
                  color: c.text,
                  fontVariant: ['tabular-nums'],
                }}
                value={cashAmountText}
                onChangeText={(t) => {
                  setCashAmountText(t);
                  if (cashError) setCashError(null);
                }}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="Amount in ₹"
                placeholderTextColor={c.textFaint}
              />
            ) : null}

            {!cashValid ? (
              <Text style={{ ...typography.caption, color: c.danger }}>
                Cash must be between ₹1 and ₹10,00,000.
              </Text>
            ) : null}

            {cashError ? (
              <Text style={{ ...typography.caption, color: c.danger }}>{cashError}</Text>
            ) : null}

            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <Pressable
                style={{
                  flex: 1,
                  height: 48,
                  borderRadius: radius.button,
                  borderWidth: 1,
                  borderColor: c.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onPress={() => setCashModal(null)}
                disabled={recordCash.isPending}
              >
                <Text style={{ ...typography.label, color: c.text }}>Cancel</Text>
              </Pressable>
              <Pressable
                style={{
                  flex: 1,
                  height: 48,
                  borderRadius: radius.button,
                  backgroundColor: c.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: !cashValid || recordCash.isPending ? 0.4 : 1,
                }}
                onPress={() => void submitCash()}
                disabled={!cashValid || recordCash.isPending}
              >
                {recordCash.isPending ? (
                  <ActivityIndicator color={c.onPrimary} />
                ) : (
                  <Text style={{ ...typography.label, color: c.onPrimary }}>
                    Record cash
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
