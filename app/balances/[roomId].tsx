import { ErrorNote } from '@/components/ErrorNote';
import { LoadError } from '@/components/LoadError';
import { useAuth } from '@clerk/expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Banknote, Clock, ExternalLink, Users } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OutboxBanner } from '@/components/OutboxBanner';
import { PaymentCard } from '@/components/PaymentCard';
import {
  Avatar,
  BottomSheet,
  Button,
  EmptyState,
  HeroAmount,
  Money,
  ScreenHeader,
  Skeleton,
  TextField,
  Toast,
} from '@/components/ui';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { newRequestId } from '@/lib/ids';
import {
  formatINR,
  MAX_BILL_PAISE,
  parseRupeesToPaise,
  SETTLED_THRESHOLD_PAISE,
  settleUp,
  toUpiAmount,
  type Transfer,
} from '@/lib/money';
import { QUEUED, useRecordCashReceived } from '@/lib/mutations';
import { useOutbox } from '@/lib/outbox';
import { useBalances, usePending, useRoom, useRoomPeople } from '@/lib/queries';
import { shareText } from '@/lib/share';
import { makeBalancesStyles } from '@/styles/balances';
import { useTheme } from '@/styles/theme';

const MIN_CASH_PAISE = 100; // ₹1

type CashModalState = {
  fromUser: string;
  fromName: string;
  requestId: string;
  editable: boolean;
};

type PayCandidate = {
  userId: string;
  name: string;
  suggestedPaise: number;
};

type CashCandidate = {
  userId: string;
  name: string;
  defaultPaise: number;
  editable: boolean;
};

function netMeta(netPaise: number, isSelf: boolean): {
  words: string;
  tone: 'positive' | 'negative' | 'muted';
  direction: 'getBack' | 'owe' | 'settled';
} {
  if (netPaise >= SETTLED_THRESHOLD_PAISE) {
    return {
      words: isSelf ? 'You get back' : 'Gets back',
      tone: 'positive',
      direction: 'getBack',
    };
  }
  if (netPaise <= -SETTLED_THRESHOLD_PAISE) {
    return {
      words: isSelf ? 'You owe' : 'Owes',
      tone: 'negative',
      direction: 'owe',
    };
  }
  return { words: 'All settled', tone: 'muted', direction: 'settled' };
}

export default function BalancesScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeBalancesStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const { roomId: rawRoomId } = useLocalSearchParams<{ roomId: string }>();
  const roomId = typeof rawRoomId === 'string' ? rawRoomId : '';
  const router = useRouter();

  const { data: room } = useRoom(roomId);
  const isArchived = Boolean(room?.archived_at);
  const {
    data: people,
    isLoading: peopleLoading,
    error: peopleError,
    refetch: refetchPeople,
  } = useRoomPeople(roomId);
  const {
    data: balances,
    isLoading: balancesLoading,
    error: balancesError,
    isRefetching,
    refetch: refetchBalances,
  } = useBalances(roomId);
  const { data: pendingList } = usePending(roomId);
  const recordCash = useRecordCashReceived(roomId);
  const queued = useOutbox(userId).filter((i) => i.roomId === roomId);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payPickerOpen, setPayPickerOpen] = useState(false);
  const [cashPickerOpen, setCashPickerOpen] = useState(false);
  const [cashModal, setCashModal] = useState<CashModalState | null>(null);
  const [cashAmountText, setCashAmountText] = useState('');
  const [cashError, setCashError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const heroMeta = netMeta(myNet, true);

  const waitingForYou = useMemo(
    () => (pendingList ?? []).filter((p) => p.to_user === userId),
    [pendingList, userId]
  );
  const waitingForOthers = useMemo(
    () => (pendingList ?? []).filter((p) => p.from_user === userId),
    [pendingList, userId]
  );

  // Money already reported as sent (pending) to / from each person. It still
  // needs confirming, but it must not be asked for again, or a second tap sends
  // the same money twice.
  const pendingOutTo = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of waitingForOthers) {
      m.set(p.to_user, (m.get(p.to_user) ?? 0) + p.amount_paise);
    }
    // Payments still waiting to be sent count too.
    for (const q of queued) {
      if (q.fn === 'record_payment' && q.otherId) {
        m.set(q.otherId, (m.get(q.otherId) ?? 0) + q.amountPaise);
      }
    }
    return m;
  }, [waitingForOthers, queued]);

  const pendingInFrom = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of waitingForYou) {
      m.set(p.from_user, (m.get(p.from_user) ?? 0) + p.amount_paise);
    }
    for (const q of queued) {
      if (q.fn === 'record_cash_received' && q.otherId) {
        m.set(q.otherId, (m.get(q.otherId) ?? 0) + q.amountPaise);
      }
    }
    return m;
  }, [waitingForYou, queued]);

  const plan = useMemo<Transfer[]>(() => {
    const rows = balances ?? [];
    if (rows.length === 0) return [];
    const nets = Object.fromEntries(rows.map((r) => [r.user_id, r.net_paise]));
    return settleUp(nets);
  }, [balances]);

  const payCandidates = useMemo<PayCandidate[]>(() => {
    const mine = plan.filter((t) => t.from === userId);
    if (mine.length > 0) {
      return mine
        .map((t) => ({
          userId: t.to,
          name: nameMap.get(t.to) ?? 'Former member',
          suggestedPaise: t.amountPaise - (pendingOutTo.get(t.to) ?? 0),
        }))
        .filter((c) => c.suggestedPaise > 0);
    }
    if (myNet <= -SETTLED_THRESHOLD_PAISE) {
      return (balances ?? [])
        .filter((b) => b.user_id !== userId && b.net_paise >= SETTLED_THRESHOLD_PAISE)
        .map((b) => ({
          userId: b.user_id,
          name: nameMap.get(b.user_id) ?? 'Former member',
          suggestedPaise: Math.min(-myNet, b.net_paise) - (pendingOutTo.get(b.user_id) ?? 0),
        }))
        .filter((c) => c.suggestedPaise > 0);
    }
    return [];
  }, [plan, userId, nameMap, myNet, balances, pendingOutTo]);

  const cashCandidates = useMemo<CashCandidate[]>(() => {
    if (myNet < SETTLED_THRESHOLD_PAISE) return [];
    const byId = new Map<string, CashCandidate>();
    const covered = new Set<string>();
    for (const t of plan) {
      if (t.to === userId) {
        covered.add(t.from);
        const remaining = t.amountPaise - (pendingInFrom.get(t.from) ?? 0);
        if (remaining > 0) {
          byId.set(t.from, {
            userId: t.from,
            name: nameMap.get(t.from) ?? 'Former member',
            defaultPaise: remaining,
            editable: false,
          });
        }
      }
    }
    for (const b of balances ?? []) {
      if (
        b.user_id !== userId &&
        b.net_paise <= -SETTLED_THRESHOLD_PAISE &&
        !covered.has(b.user_id)
      ) {
        const remaining =
          Math.min(-b.net_paise, myNet) - (pendingInFrom.get(b.user_id) ?? 0);
        if (remaining > 0) {
          byId.set(b.user_id, {
            userId: b.user_id,
            name: nameMap.get(b.user_id) ?? 'Former member',
            defaultPaise: remaining,
            editable: true,
          });
        }
      }
    }
    return Array.from(byId.values());
  }, [myNet, plan, userId, nameMap, balances, pendingInFrom]);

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

  function openPayScreen(toUser: string, amountPaise: number) {
    setPayPickerOpen(false);
    router.push({
      pathname: '/pay',
      params: {
        roomId,
        to: toUser,
        amount: String(amountPaise),
      },
    });
  }

  function handlePrimaryPay() {
    if (payCandidates.length === 1) {
      const only = payCandidates[0];
      openPayScreen(only.userId, only.suggestedPaise);
    } else if (payCandidates.length > 1) {
      setPayPickerOpen(true);
    }
  }

  function openCashDialog(fromUser: string, defaultPaise: number, editable: boolean) {
    setCashPickerOpen(false);
    setCashError(null);
    setCashAmountText(toUpiAmount(defaultPaise).replace(/\.00$/, ''));
    setCashModal({
      fromUser,
      fromName: nameMap.get(fromUser) ?? 'Friend',
      requestId: newRequestId(),
      editable,
    });
  }

  function handlePrimaryGotCash() {
    if (cashCandidates.length === 1) {
      const only = cashCandidates[0];
      openCashDialog(only.userId, only.defaultPaise, only.editable);
    } else if (cashCandidates.length > 1) {
      setCashPickerOpen(true);
    }
  }

  async function submitCash() {
    if (!cashModal || !cashValid || parsedCashPaise === null || recordCash.isPending) return;
    setCashError(null);
    try {
      const result = await recordCash.mutateAsync({
        from_user: cashModal.fromUser,
        amount_paise: parsedCashPaise,
        client_request_id: cashModal.requestId,
      });
      setCashModal(null);
      if (result === QUEUED) {
        setToast("You're offline. We'll send it later.");
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 2500);
      }
    } catch (e) {
      setCashError(dbErrorText(e));
    }
  }

  // Money they still owe me that they haven't already reported as sent.
  function remindablePaise(theirId: string): number {
    if (isArchived || theirId === userId) return 0;
    const transfer = plan.find((t) => t.from === theirId && t.to === userId);
    return Math.max(0, (transfer?.amountPaise ?? 0) - (pendingInFrom.get(theirId) ?? 0));
  }

  async function remind(theirId: string, amountPaise: number) {
    const name = nameMap.get(theirId) ?? 'there';
    const where = room ? ` for ${room.name}` : '';
    const message = `Hi ${name}, a reminder from Hisaab: you owe me ${formatINR(amountPaise)}${where}. You can pay from the room.`;
    try {
      if ((await shareText(message)) === 'copied') {
        setToast('Reminder copied. Paste it in WhatsApp.');
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 2500);
      }
    } catch {
      // The share sheet was closed.
    }
  }

  // Everything the person sheet shows about whoever was tapped.
  const selected = (balances ?? []).find((b) => b.user_id === selectedId);
  const selectedIsMe = selected?.user_id === userId;
  const selectedName = selected ? nameMap.get(selected.user_id) ?? 'Former member' : '';
  const selectedMeta = selected ? netMeta(selected.net_paise, selectedIsMe) : null;
  const pendingToThem = selected ? pendingOutTo.get(selected.user_id) ?? 0 : 0;
  const pendingFromThem = selected ? pendingInFrom.get(selected.user_id) ?? 0 : 0;
  const transferToPay = plan.find((t) => t.from === userId && t.to === selected?.user_id);
  const transferToReceive = plan.find((t) => t.from === selected?.user_id && t.to === userId);
  const canPayPerson = Boolean(
    selected &&
      !isArchived &&
      !selectedIsMe &&
      (transferToPay ||
        (myNet <= -SETTLED_THRESHOLD_PAISE && selected.net_paise >= SETTLED_THRESHOLD_PAISE))
  );
  const canRecordCash = Boolean(
    selected &&
      !isArchived &&
      !selectedIsMe &&
      selected.net_paise <= -SETTLED_THRESHOLD_PAISE &&
      myNet >= SETTLED_THRESHOLD_PAISE
  );

  const remindSelected = selected ? remindablePaise(selected.user_id) : 0;

  // Blank until the room loads, so the title doesn't swap from a placeholder.
  const headerTitle = room ? room.name : '';

  if (!ready || peopleLoading || balancesLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Skeleton width="30%" height={14} />
              <Skeleton width="60%" height={48} />
              <Skeleton width="100%" height={50} borderRadius={25} />
              <Skeleton width="100%" height={120} borderRadius={22} />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Saved data is shown even when refreshing it fails (for example offline).
  const loadError = (people ? null : peopleError) ?? (balances ? null : balancesError);
  if (loadError) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title={headerTitle || 'Balances'} />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <LoadError message={dbErrorText(loadError)} onRetry={() => {
                    void refetchPeople();
                    void refetchBalances();
                  }} />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const showPayAction = !isArchived && payCandidates.length > 0;
  const showCashAction = !isArchived && cashCandidates.length > 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title={headerTitle} subtitle="Balances" />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => void refetchBalances()}
                tintColor={c.primary}
              />
            }
          >
            <OutboxBanner roomId={roomId} />

            {/* Your total on top, then Pay & Got cash actions */}
            <View style={styles.hero}>
              <Text
                style={[
                  styles.heroWords,
                  heroMeta.tone === 'positive' && { color: c.positive },
                  heroMeta.tone === 'negative' && { color: c.negative },
                ]}
              >
                {heroMeta.words}
              </Text>
              <HeroAmount paise={myNet} />

              {showPayAction || showCashAction ? (
                <View style={styles.heroActions}>
                  {showPayAction ? (
                    <View style={styles.heroActionSlot}>
                      <Button
                        label={
                          payCandidates.length === 1
                            ? `Pay ${payCandidates[0].name}`
                            : 'Pay'
                        }
                        variant="primary"
                        onPress={handlePrimaryPay}
                        fullWidth
                      />
                    </View>
                  ) : null}
                  {showCashAction ? (
                    <View style={styles.heroActionSlot}>
                      <Button
                        label="Got cash"
                        variant={showPayAction ? 'secondary' : 'primary'}
                        onPress={handlePrimaryGotCash}
                        fullWidth
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            {waitingForYou.length > 0 ? (
              <View style={styles.section}>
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
              <View style={styles.section}>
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

            {sortedBalances.length === 0 ? (
              <EmptyState
                icon={<Users size={28} strokeWidth={2} color={c.textMuted} />}
                title="No balances yet"
                body="Add a bill in this room to start tracking who owes what."
                actionLabel={isArchived ? undefined : 'Add bill'}
                onAction={
                  isArchived
                    ? undefined
                    : () => router.push({ pathname: '/bill/new', params: { roomId } })
                }
              />
            ) : (
              <View style={styles.section}>
                <Text style={styles.sectionHeading}>People</Text>
                <View style={styles.grid}>
                  {sortedBalances.map((b) => {
                    const isMe = b.user_id === userId;
                    const name = nameMap.get(b.user_id) ?? 'Former member';
                    const meta = netMeta(b.net_paise, isMe);
                    const waiting =
                      (pendingOutTo.get(b.user_id) ?? 0) + (pendingInFrom.get(b.user_id) ?? 0) > 0;
                    const amount =
                      meta.direction === 'settled' ? '' : formatINR(Math.abs(b.net_paise));

                    return (
                      <Pressable
                        key={b.user_id}
                        onPress={() => setSelectedId(b.user_id)}
                        accessibilityRole="button"
                        accessibilityLabel={`${isMe ? 'You' : name}, ${meta.words} ${amount}${
                          waiting ? ', waiting for confirmation' : ''
                        }. Tap for details`}
                        style={({ pressed }) => [
                          styles.person,
                          pressed && styles.personPressed,
                          Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                        ]}
                      >
                        <View>
                          <Avatar userId={b.user_id} name={name} size={56} />
                          {waiting ? (
                            <View style={styles.waitingDot}>
                              <Clock size={12} strokeWidth={3} color={c.onBright} />
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.personName} numberOfLines={1}>
                          {isMe ? 'You' : name}
                        </Text>
                        <Text
                          style={[
                            styles.personNet,
                            meta.tone === 'positive' && { color: c.positive },
                            meta.tone === 'negative' && { color: c.negative },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                        >
                          {amount || 'Settled'}
                        </Text>
                        <Text style={styles.personWords} numberOfLines={1}>
                          {amount ? meta.words : ' '}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {plan.length > 0 ? (
              <View style={styles.planSheet}>
                <Text style={styles.planHeading}>Who pays whom</Text>
                {plan.map((t, index) => {
                  const from = t.from === userId ? 'You' : nameMap.get(t.from) ?? 'Former member';
                  const to = t.to === userId ? 'you' : nameMap.get(t.to) ?? 'Former member';
                  const due = t.to === userId ? remindablePaise(t.from) : 0;
                  return (
                    <View
                      key={`${t.from}-${t.to}`}
                      style={[styles.planRow, index < plan.length - 1 && styles.planRowDivider]}
                      accessible={due === 0}
                      accessibilityLabel={`${from} ${t.from === userId ? 'pay' : 'pays'} ${to} ${formatINR(t.amountPaise)}`}
                    >
                      <Avatar userId={t.from} name={nameMap.get(t.from) ?? 'Former member'} size={36} />
                      <ArrowRight size={16} strokeWidth={2} color={c.onSheetMuted} />
                      <Avatar userId={t.to} name={nameMap.get(t.to) ?? 'Former member'} size={36} />
                      <Text style={styles.planText} numberOfLines={2}>
                        {from} {t.from === userId ? 'pay' : 'pays'} {to}
                      </Text>
                      <Text style={styles.planAmount}>{formatINR(t.amountPaise)}</Text>
                      {due > 0 ? (
                        <Pressable
                          onPress={() => void remind(t.from, due)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remind ${from} on WhatsApp`}
                          hitSlop={8}
                          style={({ pressed }) => [
                            styles.remindBtn,
                            pressed && { opacity: 0.8 },
                            Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                          ]}
                        >
                          <Text style={styles.remindText}>Remind</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>

      {toast ? (
        <View style={styles.toastWrap}>
          <Toast text={toast} />
        </View>
      ) : null}

      {/* One person's totals and actions */}
      <BottomSheet
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selectedIsMe ? `${selectedName} (You)` : selectedName}
        scrollable
      >
        {selected && selectedMeta ? (
          <View style={styles.detail}>
            <View style={styles.detailTop}>
              <Avatar userId={selected.user_id} name={selectedName} size={56} />
              <View style={styles.detailCol}>
                <Text style={styles.personWords}>{selectedMeta.words}</Text>
                <Money
                  paise={selected.net_paise}
                  tone={selectedMeta.tone}
                  direction={selectedMeta.direction}
                  size="title"
                />
              </View>
            </View>

            <Text style={styles.breakdownText}>
              Paid {formatINR(selected.paid_paise)} · Share {formatINR(selected.share_paise)}
              {selected.sent_paise > 0 ? ` · Sent ${formatINR(selected.sent_paise)}` : ''}
              {selected.received_paise > 0 ? ` · Received ${formatINR(selected.received_paise)}` : ''}
            </Text>

            {pendingToThem > 0 ? (
              <Text style={styles.pendingNote}>
                {formatINR(pendingToThem)} waiting for confirmation
              </Text>
            ) : null}
            {pendingFromThem > 0 ? (
              <Text style={styles.pendingNote}>{formatINR(pendingFromThem)} waiting for you</Text>
            ) : null}

            {canPayPerson ? (
              <Button
                label="Pay"
                variant="primary"
                onPress={() => {
                  setSelectedId(null);
                  openPayScreen(
                    selected.user_id,
                    transferToPay?.amountPaise ?? Math.min(-myNet, selected.net_paise)
                  );
                }}
                fullWidth
              />
            ) : null}
            {canRecordCash ? (
              <Button
                label="Got cash"
                variant="secondary"
                onPress={() => {
                  setSelectedId(null);
                  openCashDialog(
                    selected.user_id,
                    transferToReceive?.amountPaise ?? Math.min(-selected.net_paise, myNet),
                    !transferToReceive
                  );
                }}
                fullWidth
              />
            ) : null}
            {remindSelected > 0 ? (
              <Button
                label="Remind on WhatsApp"
                variant="secondary"
                onPress={() => {
                  const theirId = selected.user_id;
                  setSelectedId(null);
                  void remind(theirId, remindSelected);
                }}
                fullWidth
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheet>

      {/* Choose who to pay when multiple transfers */}
      <BottomSheet
        open={payPickerOpen}
        onClose={() => setPayPickerOpen(false)}
        title="Who do you want to pay?"
        scrollable
      >
        <View style={styles.sheetList}>
          {payCandidates.map((cand) => (
            <Pressable
              key={cand.userId}
              style={({ pressed }) => [
                styles.sheetRow,
                pressed && { backgroundColor: c.surface },
                Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
              ]}
              onPress={() => openPayScreen(cand.userId, cand.suggestedPaise)}
            >
              <View style={styles.sheetRowLeft}>
                <Avatar userId={cand.userId} name={cand.name} size={36} />
                <Text style={styles.sheetRowName}>{cand.name}</Text>
              </View>
              <Money paise={cand.suggestedPaise} tone="negative" direction="owe" size="label" />
              <ExternalLink size={18} strokeWidth={2} color={c.primary} />
            </Pressable>
          ))}
        </View>
      </BottomSheet>

      {/* Choose who gave cash when multiple people owe you */}
      <BottomSheet
        open={cashPickerOpen}
        onClose={() => setCashPickerOpen(false)}
        title="Who gave you cash?"
        scrollable
      >
        <View style={styles.sheetList}>
          {cashCandidates.map((cand) => (
            <Pressable
              key={cand.userId}
              style={({ pressed }) => [
                styles.sheetRow,
                pressed && { backgroundColor: c.surface },
                Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
              ]}
              onPress={() => openCashDialog(cand.userId, cand.defaultPaise, cand.editable)}
            >
              <View style={styles.sheetRowLeft}>
                <Avatar userId={cand.userId} name={cand.name} size={36} />
                <Text style={styles.sheetRowName}>{cand.name}</Text>
              </View>
              <Money
                paise={cand.defaultPaise}
                tone="positive"
                direction="getBack"
                size="label"
              />
              <Banknote size={18} strokeWidth={2} color={c.primary} />
            </Pressable>
          ))}
        </View>
      </BottomSheet>

      {/* Cash confirmation dialog */}
      <Modal
        visible={cashModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!recordCash.isPending) setCashModal(null);
        }}
      >
        <View style={styles.dialogOverlay}>
          <Pressable
            style={styles.dialogBackdrop}
            onPress={() => {
              if (!recordCash.isPending) setCashModal(null);
            }}
          />
          <View style={styles.dialogCard}>
            <Text style={styles.sectionHeading}>
              {cashValid && parsedCashPaise !== null
                ? `Record ${formatINR(parsedCashPaise)} cash from ${cashModal?.fromName}?`
                : `Record cash from ${cashModal?.fromName}`}
            </Text>
            <Text style={styles.helper}>
              This counts as confirmed right away.
            </Text>

            {cashModal?.editable ? (
              <TextField
                label="Amount (₹)"
                value={cashAmountText}
                onChangeText={(t) => {
                  setCashAmountText(t);
                  if (cashError) setCashError(null);
                }}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="Amount in ₹"
                error={
                  !cashValid
                    ? 'Cash must be between ₹1 and ₹10,00,000.'
                    : undefined
                }
              />
            ) : !cashValid ? (
              <ErrorNote>Cash must be between ₹1 and ₹10,00,000.</ErrorNote>
            ) : null}

            {cashError ? <ErrorNote>{cashError}</ErrorNote> : null}

            <View style={styles.dialogBtns}>
              <View style={styles.heroActionSlot}>
                <Button
                  label="Cancel"
                  variant="secondary"
                  disabled={recordCash.isPending}
                  onPress={() => setCashModal(null)}
                  fullWidth
                />
              </View>
              <View style={styles.heroActionSlot}>
                <Button
                  label="Record cash"
                  variant="primary"
                  loading={recordCash.isPending}
                  disabled={!cashValid || recordCash.isPending}
                  onPress={() => void submitCash()}
                  fullWidth
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
