import { useAuth } from '@clerk/expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Banknote, ChevronDown, ChevronUp, ExternalLink, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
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
import { PaymentCard } from '@/components/PaymentCard';
import {
  Avatar,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  Money,
  ScreenHeader,
  Skeleton,
  TextField,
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
import { useRecordCashReceived } from '@/lib/mutations';
import { useBalances, usePending, useRoom, useRoomPeople } from '@/lib/queries';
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

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [payPickerOpen, setPayPickerOpen] = useState(false);
  const [cashPickerOpen, setCashPickerOpen] = useState(false);
  const [cashModal, setCashModal] = useState<CashModalState | null>(null);
  const [cashAmountText, setCashAmountText] = useState('');
  const [cashError, setCashError] = useState<string | null>(null);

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
    return m;
  }, [waitingForOthers]);

  const pendingInFrom = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of waitingForYou) {
      m.set(p.from_user, (m.get(p.from_user) ?? 0) + p.amount_paise);
    }
    return m;
  }, [waitingForYou]);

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

  // Blank until the room loads, so the title doesn't swap from a placeholder.
  const headerTitle = room ? room.name : '';

  if (!ready || peopleLoading || balancesLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Card tone="structure">
                <Skeleton width="45%" height={14} />
                <Skeleton width="55%" height={32} />
                <Skeleton width="100%" height={48} />
              </Card>
              <Card>
                <Skeleton width="35%" height={20} />
                <Skeleton width="100%" height={56} />
                <Skeleton width="100%" height={56} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const loadError = peopleError ?? balancesError;
  if (loadError) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title={headerTitle || 'Balances'} />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <Card>
                <Text style={styles.errorText}>{dbErrorText(loadError)}</Text>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => {
                    void refetchPeople();
                    void refetchBalances();
                  }}
                />
              </Card>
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
            {/* Your total on top, then Pay & Got cash actions */}
            <Card tone="structure" style={styles.heroCard}>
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
                paise={myNet}
                tone={heroMeta.tone}
                direction={heroMeta.direction}
                size="display"
              />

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
            </Card>

            {waitingForYou.length > 0 ? (
              <Card>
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
              </Card>
            ) : null}

            {waitingForOthers.length > 0 ? (
              <Card>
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
              </Card>
            ) : null}

            {/* Merged Settle up + Everyone list (each person listed once) */}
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
              <Card>
                <Text style={styles.sectionHeading}>People in this room</Text>
                <Text style={styles.helper}>
                  Tap anyone for paid and share totals.
                </Text>

                <View style={styles.peopleList}>
                  {sortedBalances.map((b, idx) => {
                    const isMe = b.user_id === userId;
                    const baseName = nameMap.get(b.user_id) ?? 'Former member';
                    const displayName = isMe ? `${baseName} (You)` : baseName;
                    const meta = netMeta(b.net_paise, isMe);
                    const expanded = expandedId === b.user_id;
                    const isLast = idx === sortedBalances.length - 1;

                    const relatedTransfers = plan.filter(
                      (t) => t.from === b.user_id || t.to === b.user_id
                    );
                    const transferHint =
                      relatedTransfers.length === 0
                        ? null
                        : relatedTransfers
                            .map((t) => {
                              const fromLabel =
                                t.from === userId
                                  ? 'You'
                                  : nameMap.get(t.from) ?? 'Former member';
                              const toLabel =
                                t.to === userId
                                  ? 'you'
                                  : nameMap.get(t.to) ?? 'Former member';
                              return `${fromLabel} ${
                                t.from === userId ? 'pay' : 'pays'
                              } ${toLabel} ${formatINR(t.amountPaise)}`;
                            })
                            .join(' · ');

                    const pendingToThem = (pendingList ?? [])
                      .filter((p) => p.from_user === userId && p.to_user === b.user_id)
                      .reduce((sum, p) => sum + p.amount_paise, 0);
                    const pendingFromThem = (pendingList ?? [])
                      .filter((p) => p.from_user === b.user_id && p.to_user === userId)
                      .reduce((sum, p) => sum + p.amount_paise, 0);

                    const transferToPay = !isArchived
                      ? plan.find((t) => t.from === userId && t.to === b.user_id)
                      : undefined;
                    const transferToReceive = !isArchived
                      ? plan.find((t) => t.from === b.user_id && t.to === userId)
                      : undefined;
                    const canPayPerson =
                      !isArchived &&
                      !isMe &&
                      (Boolean(transferToPay) ||
                        (myNet <= -SETTLED_THRESHOLD_PAISE &&
                          b.net_paise >= SETTLED_THRESHOLD_PAISE));
                    const canRecordCash =
                      !isArchived &&
                      !isMe &&
                      b.net_paise <= -SETTLED_THRESHOLD_PAISE &&
                      myNet >= SETTLED_THRESHOLD_PAISE;

                    return (
                      <View
                        key={b.user_id}
                        style={[styles.personRow, isLast && styles.personRowLast]}
                      >
                        <Pressable
                          onPress={() => setExpandedId(expanded ? null : b.user_id)}
                          accessibilityRole="button"
                          accessibilityLabel={`${displayName}, ${meta.words} ${formatINR(
                            Math.abs(b.net_paise)
                          )}. Tap for details`}
                          style={Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : undefined}
                        >
                          <View style={styles.personTop}>
                            <Avatar userId={b.user_id} name={baseName} size={36} />
                            <View style={styles.personNameCol}>
                              <Text style={styles.personName}>{displayName}</Text>
                              <Text
                                style={[
                                  styles.personNetWords,
                                  meta.tone === 'positive' && { color: c.positive },
                                  meta.tone === 'negative' && { color: c.negative },
                                ]}
                              >
                                {meta.words}
                              </Text>
                              {transferHint ? (
                                <Text style={styles.personSubNote}>{transferHint}</Text>
                              ) : null}
                              {pendingToThem > 0 ? (
                                <Text style={styles.personPendingNote}>
                                  {formatINR(pendingToThem)} waiting for confirmation
                                </Text>
                              ) : null}
                              {pendingFromThem > 0 ? (
                                <Text style={styles.personPendingNote}>
                                  {formatINR(pendingFromThem)} waiting for you
                                </Text>
                              ) : null}
                            </View>
                            <Money
                              paise={b.net_paise}
                              tone={meta.tone}
                              direction={meta.direction}
                              size="label"
                            />
                            {expanded ? (
                              <ChevronUp size={20} strokeWidth={2} color={c.textMuted} />
                            ) : (
                              <ChevronDown size={20} strokeWidth={2} color={c.textMuted} />
                            )}
                          </View>
                        </Pressable>

                        {expanded ? (
                          <View style={styles.expandedDrawer}>
                            <Text style={styles.breakdownText}>
                              Paid {formatINR(b.paid_paise)} · Share {formatINR(b.share_paise)}
                              {b.sent_paise > 0
                                ? ` · Sent ${formatINR(b.sent_paise)}`
                                : ''}
                              {b.received_paise > 0
                                ? ` · Received ${formatINR(b.received_paise)}`
                                : ''}
                            </Text>

                            {canPayPerson || canRecordCash ? (
                              <View style={styles.drawerActions}>
                                {canPayPerson ? (
                                  <Button
                                    label="Pay"
                                    variant="primary"
                                    onPress={() =>
                                      openPayScreen(
                                        b.user_id,
                                        transferToPay?.amountPaise ??
                                          Math.min(-myNet, b.net_paise)
                                      )
                                    }
                                  />
                                ) : null}
                                {canRecordCash ? (
                                  <Button
                                    label="Got cash"
                                    variant="secondary"
                                    onPress={() =>
                                      openCashDialog(
                                        b.user_id,
                                        transferToReceive?.amountPaise ??
                                          Math.min(-b.net_paise, myNet),
                                        !transferToReceive
                                      )
                                    }
                                  />
                                ) : null}
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </Card>
            )}
          </ScrollView>
        </View>
      </View>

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
              <Text style={styles.errorText}>
                Cash must be between ₹1 and ₹10,00,000.
              </Text>
            ) : null}

            {cashError ? <Text style={styles.errorText}>{cashError}</Text> : null}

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
