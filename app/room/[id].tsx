import { useAuth } from '@clerk/expo';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Plus,
  Receipt,
  SendHorizontal,
  UserPlus,
} from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillCard } from '@/components/BillCard';
import { InviteSheet } from '@/components/InviteSheet';
import { PaymentCard } from '@/components/PaymentCard';
import { RoomInfoSheet } from '@/components/RoomInfoSheet';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Money,
  ScreenHeader,
  Skeleton,
  Toast,
} from '@/components/ui';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { formatINR, SETTLED_THRESHOLD_PAISE } from '@/lib/money';
import { useSendMessage } from '@/lib/mutations';
import {
  useExpenses,
  useMessages,
  useMyRooms,
  usePayments,
  usePending,
  useRoom,
  useRoomMembers,
  useRoomPeople,
  type UiMessage,
} from '@/lib/queries';
import { useRoomChannel } from '@/lib/realtime';
import { makeRoomStyles } from '@/styles/room';
import { useTheme } from '@/styles/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function istDayKey(iso: string): string {
  const d = new Date(iso);
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDayLabel(dayKey: string, todayKey: string, yesterdayKey: string): string {
  if (dayKey === todayKey) return 'Today';
  if (dayKey === yesterdayKey) return 'Yesterday';
  const [y, m, d] = dayKey.split('-').map(Number);
  const currentYear = Number(todayKey.split('-')[0]);
  const month = MONTHS[(m ?? 1) - 1] ?? '';
  return y === currentYear ? `${d} ${month}` : `${d} ${month} ${y}`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export default function RoomChatScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeRoomStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const roomId = typeof id === 'string' ? id : '';
  const router = useRouter();

  const {
    data: room,
    isLoading: roomLoading,
    error: roomError,
    refetch: refetchRoom,
  } = useRoom(roomId);
  const { data: members } = useRoomMembers(roomId);
  const { data: people } = useRoomPeople(roomId);
  const { data: myRooms } = useMyRooms();
  const {
    data: messagesData,
    isLoading: messagesLoading,
    error: messagesError,
    refetch: refetchMessages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useMessages(roomId);

  useRoomChannel(roomId);
  const { send } = useSendMessage(roomId);

  const [text, setText] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [todayRefMs] = useState(() => Date.now());

  const memberNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members ?? []) {
      map.set(m.user_id, m.display_name);
    }
    for (const p of people ?? []) {
      map.set(p.user_id, p.display_name);
    }
    return map;
  }, [members, people]);

  const messages = useMemo(
    () => (messagesData?.pages ?? []).flat(),
    [messagesData]
  );

  const expenseIds = useMemo(
    () =>
      messages
        .filter((m) => m.kind === 'expense' && Boolean(m.expense_id))
        .map((m) => m.expense_id as string),
    [messages]
  );

  const paymentIds = useMemo(
    () =>
      messages
        .filter((m) => m.kind === 'payment' && Boolean(m.payment_id))
        .map((m) => m.payment_id as string),
    [messages]
  );

  const { data: expensesMap } = useExpenses(roomId, expenseIds);
  const { data: paymentsMap } = usePayments(roomId, paymentIds);
  const { data: pendingList } = usePending(roomId);
  const pendingForMe = useMemo(
    () => (pendingList ?? []).find((p) => p.to_user === userId),
    [pendingList, userId]
  );

  const myRoomRow = useMemo(
    () => (myRooms ?? []).find((r) => r.room_id === roomId),
    [myRooms, roomId]
  );

  const myNet = myRoomRow?.my_net_paise ?? 0;
  const netTone: 'positive' | 'negative' | 'muted' =
    myNet >= SETTLED_THRESHOLD_PAISE
      ? 'positive'
      : myNet <= -SETTLED_THRESHOLD_PAISE
      ? 'negative'
      : 'muted';
  const netDirection: 'getBack' | 'owe' | 'settled' =
    netTone === 'positive' ? 'getBack' : netTone === 'negative' ? 'owe' : 'settled';
  const netWords =
    netTone === 'positive'
      ? 'You get back'
      : netTone === 'negative'
      ? 'You owe'
      : 'All settled';

  const todayKey = istDayKey(new Date(todayRefMs).toISOString());
  const yesterdayKey = istDayKey(new Date(todayRefMs - 86_400_000).toISOString());

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 1800);
  }

  function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 2000) return;
    setText('');
    void send(trimmed);
  }

  if (!ready || roomLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader
          title="Room"
          onBack={() => router.replace('/rooms')}
          backLabel="Back to rooms"
        />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonList}>
              <Card style={styles.skeletonBubbleLeft}>
                <Skeleton width="40%" height={12} />
                <Skeleton width="85%" height={18} />
                <Skeleton width="55%" height={14} />
              </Card>
              <Card style={styles.skeletonBubbleRight}>
                <Skeleton width="50%" height={14} />
                <Skeleton width="90%" height={18} />
              </Card>
              <Card style={styles.skeletonBubbleLeft}>
                <Skeleton width="35%" height={12} />
                <Skeleton width="78%" height={18} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (roomError) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader
          title="Room"
          onBack={() => router.replace('/rooms')}
          backLabel="Back to rooms"
        />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <Card style={styles.errorCard}>
                <Text style={styles.errorText}>{dbErrorText(roomError)}</Text>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => void refetchRoom()}
                />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!room) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader
          title="Room"
          onBack={() => router.replace('/rooms')}
          backLabel="Back to rooms"
        />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <EmptyState
                title="You are not in this room"
                body="It may have been deleted or your invite access changed."
                actionLabel="Back to rooms"
                onAction={() => router.replace('/rooms')}
              />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const memberCount = members?.length ?? 1;
  const isArchived = Boolean(room.archived_at);
  const canSend = text.trim().length > 0 && text.trim().length <= 2000;

  function renderMessage({ item, index }: { item: UiMessage; index: number }) {
    const dayKey = istDayKey(item.created_at);
    const olderMsg = messages[index + 1];
    const showDaySeparator = !olderMsg || istDayKey(olderMsg.created_at) !== dayKey;

    let content: React.ReactNode;
    if (item.kind === 'expense' && item.expense_id) {
      const exp = expensesMap?.[item.expense_id];
      const mine = (exp?.created_by ?? item.sender_id) === userId;
      const payerName = exp ? memberNames.get(exp.paid_by) ?? 'Someone' : 'Someone';
      content = (
        <BillCard
          expense={exp}
          fallbackTitle={item.body}
          myUserId={userId}
          payerName={payerName}
          mine={mine}
          onPress={() =>
            router.push({ pathname: '/bill/[id]', params: { id: item.expense_id! } })
          }
        />
      );
    } else if (item.kind === 'payment' && item.payment_id) {
      const pay = paymentsMap?.[item.payment_id];
      const mine = (pay?.created_by ?? item.sender_id) === userId;
      const fromName = pay ? memberNames.get(pay.from_user) ?? 'Someone' : 'Someone';
      const toName = pay ? memberNames.get(pay.to_user) ?? 'Someone' : 'Someone';
      content = (
        <PaymentCard
          payment={pay}
          fallbackText={item.body}
          myUserId={userId}
          fromName={fromName}
          toName={toName}
          mine={mine}
        />
      );
    } else if (item.kind === 'system' || item.kind === 'expense' || item.kind === 'payment') {
      content = (
        <View style={styles.systemWrap}>
          <View style={styles.systemPill}>
            <Text style={styles.systemText}>{item.body}</Text>
          </View>
        </View>
      );
    } else {
      const mine = item.sender_id === userId;
      const senderName = item.sender_id
        ? memberNames.get(item.sender_id) ?? 'Former member'
        : 'Hisaab';
      const isError = item._status === 'error';
      const isSending = item._status === 'sending';

      content = (
        <View
          style={[
            styles.bubbleRow,
            mine ? styles.bubbleRowMine : styles.bubbleRowOther,
          ]}
        >
          {!mine ? <Text style={styles.senderName}>{senderName}</Text> : null}
          <Pressable
            style={[
              styles.bubble,
              mine ? styles.bubbleMine : styles.bubbleOther,
              isSending && styles.bubbleSending,
              isError && styles.bubbleError,
              Platform.OS === 'web' && isError && ({ cursor: 'pointer' } as object),
            ]}
            onPress={() => {
              if (isError) {
                void send(item.body, item.id);
              }
            }}
            onLongPress={() => {
              void Clipboard.setStringAsync(item.body);
              showToast('Copied message');
            }}
          >
            <Text style={styles.bubbleText}>{item.body}</Text>
          </Pressable>
          {isError ? (
            <Pressable
              onPress={() => void send(item.body, item.id)}
              accessibilityRole="button"
              accessibilityLabel="Retry sending message"
            >
              <Text style={styles.retryText}>Not sent. Tap to retry</Text>
            </Pressable>
          ) : (
            <Text style={styles.bubbleTime}>
              {isSending ? 'Sending…' : formatTime(item.created_at)}
            </Text>
          )}
        </View>
      );
    }

    return (
      <View>
        {showDaySeparator ? (
          <View style={styles.dayWrap}>
            <View style={styles.dayPill}>
              <Text style={styles.dayText}>
                {formatDayLabel(dayKey, todayKey, yesterdayKey)}
              </Text>
            </View>
          </View>
        ) : null}
        {content}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScreenHeader
          title={room.name}
          subtitle={`${memberCount} ${memberCount === 1 ? 'person' : 'people'} · Room info`}
          onBack={() => router.replace('/rooms')}
          backLabel="Back to rooms"
          onTitlePress={() => setInfoOpen(true)}
          right={
            <IconButton
              icon={<UserPlus size={24} strokeWidth={2} color={c.text} />}
              label="Invite friends"
              onPress={() => setInviteOpen(true)}
            />
          }
        />

        <View style={styles.balanceStripOuter}>
          <Pressable
            style={({ pressed }) => [
              styles.balanceStrip,
              pressed && { backgroundColor: c.surfaceAlt },
              Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
            ]}
            onPress={() =>
              router.push({ pathname: '/balances/[roomId]', params: { roomId } })
            }
            accessibilityRole="button"
            accessibilityLabel={`${netWords} ${formatINR(Math.abs(myNet))}. Open balances`}
          >
            <View style={styles.balanceLeft}>
              <Text
                style={
                  netTone === 'positive'
                    ? styles.balanceWordsPositive
                    : netTone === 'negative'
                    ? styles.balanceWordsNegative
                    : styles.balanceWordsSettled
                }
              >
                {netWords}
              </Text>
              {netDirection !== 'settled' ? (
                <Money
                  paise={myNet}
                  tone={netTone}
                  direction={netDirection}
                  size="label"
                />
              ) : (
                <CheckCircle2 size={16} strokeWidth={2} color={c.textMuted} />
              )}
            </View>
            <View style={styles.balanceAction}>
              <Text style={styles.balanceLink}>Balances</Text>
              <ChevronRight size={18} strokeWidth={2} color={c.primary} />
            </View>
          </Pressable>
        </View>

        {pendingForMe ? (
          <View style={styles.pendingBanner}>
            <Pressable
              style={({ pressed }) => [
                styles.pendingInner,
                pressed && { opacity: 0.8 },
                Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
              ]}
              onPress={() =>
                router.push({ pathname: '/balances/[roomId]', params: { roomId } })
              }
              accessibilityRole="button"
              accessibilityLabel="Review pending payment confirmation"
            >
              <Clock size={18} strokeWidth={2} color={c.warning} />
              <Text style={styles.pendingText}>
                {memberNames.get(pendingForMe.from_user) ?? 'Someone'} says they paid you{' '}
                {formatINR(pendingForMe.amount_paise)}. Check your bank app, then confirm.
              </Text>
              <Text style={styles.balanceLink}>Review</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            {messagesLoading ? (
              <View style={styles.skeletonList}>
                <Card style={styles.skeletonBubbleLeft}>
                  <Skeleton width="38%" height={12} />
                  <Skeleton width="82%" height={18} />
                </Card>
                <Card style={styles.skeletonBubbleRight}>
                  <Skeleton width="55%" height={14} />
                  <Skeleton width="90%" height={18} />
                </Card>
                <Card style={styles.skeletonBubbleLeft}>
                  <Skeleton width="42%" height={12} />
                  <Skeleton width="76%" height={18} />
                </Card>
              </View>
            ) : messagesError ? (
              <View style={styles.centerBox}>
                <Card style={styles.errorCard}>
                  <Text style={styles.errorText}>{dbErrorText(messagesError)}</Text>
                  <Button
                    label="Try again"
                    variant="secondary"
                    onPress={() => void refetchMessages()}
                  />
                </Card>
              </View>
            ) : messages.length === 0 ? (
              <View style={styles.centerBox}>
                <EmptyState
                  icon={<Receipt size={28} strokeWidth={2} color={c.textMuted} />}
                  title="No bills or messages yet"
                  body={
                    isArchived
                      ? 'This room is archived and has no messages.'
                      : 'Add the first bill to split, or send a message below.'
                  }
                  actionLabel={isArchived ? undefined : 'Add bill'}
                  onAction={
                    isArchived
                      ? undefined
                      : () => router.push({ pathname: '/bill/new', params: { roomId } })
                  }
                />
              </View>
            ) : (
              <FlatList
                inverted
                data={messages}
                keyExtractor={(item) => String(item.id)}
                renderItem={renderMessage}
                contentContainerStyle={styles.listContent}
                keyboardShouldPersistTaps="handled"
                onEndReachedThreshold={0.3}
                onEndReached={() => {
                  if (hasNextPage && !isFetchingNextPage) {
                    void fetchNextPage();
                  }
                }}
                ListFooterComponent={
                  isFetchingNextPage ? (
                    <ActivityIndicator color={c.primary} style={{ marginVertical: 12 }} />
                  ) : undefined
                }
              />
            )}

            {toast ? (
              <View style={styles.toastOverlay}>
                <Toast text={toast} />
              </View>
            ) : null}
          </View>

          <View style={styles.composerOuter}>
            <View style={styles.composerWrap}>
              {isArchived ? (
                <View style={styles.archivedNotice}>
                  <Text style={styles.systemText}>
                    This room is archived. You can read it but not add to it.
                  </Text>
                </View>
              ) : (
                <>
                  {text.length > 1800 ? (
                    <Text style={styles.counterText}>{text.length}/2000</Text>
                  ) : null}
                  <View style={styles.composerRow}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.addBillBtn,
                        pressed && styles.addBillBtnPressed,
                        Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                      ]}
                      onPress={() =>
                        router.push({ pathname: '/bill/new', params: { roomId } })
                      }
                      accessibilityRole="button"
                      accessibilityLabel="Add bill"
                    >
                      <Plus size={18} strokeWidth={2} color={c.primary} />
                      <Text style={styles.addBillBtnText}>Add bill</Text>
                    </Pressable>

                    <TextInput
                      style={styles.input}
                      value={text}
                      onChangeText={setText}
                      placeholder="Message"
                      placeholderTextColor={c.textFaint}
                      multiline
                      maxLength={2000}
                      {...(Platform.OS === 'web' ? { rows: 1 } : {})}
                    />

                    <Pressable
                      style={({ pressed }) => [
                        styles.sendIconBtn,
                        !canSend && styles.sendIconBtnDisabled,
                        pressed && canSend && { backgroundColor: c.primaryPressed },
                        Platform.OS === 'web' &&
                          ({ cursor: canSend ? 'pointer' : 'not-allowed' } as object),
                      ]}
                      onPress={handleSend}
                      disabled={!canSend}
                      accessibilityRole="button"
                      accessibilityLabel="Send message"
                    >
                      <SendHorizontal
                        size={20}
                        strokeWidth={2}
                        color={canSend ? c.onPrimary : c.textFaint}
                      />
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      <InviteSheet
        room={inviteOpen ? room : null}
        onClose={() => setInviteOpen(false)}
      />

      <RoomInfoSheet
        open={infoOpen}
        room={room}
        onClose={() => setInfoOpen(false)}
        onOpenInvite={() => setInviteOpen(true)}
        onLeft={() => {
          setInfoOpen(false);
          router.replace('/rooms');
        }}
      />
    </SafeAreaView>
  );
}
