import { useAuth } from '@clerk/expo';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillCard } from '@/components/BillCard';
import { InviteSheet } from '@/components/InviteSheet';
import { PaymentCard } from '@/components/PaymentCard';
import { RoomInfoSheet } from '@/components/RoomInfoSheet';
import { useGuard } from '@/lib/guard';
import { formatINR, netLabel } from '@/lib/money';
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
import { colors } from '@/styles/theme';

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
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeRoomStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const roomId = typeof id === 'string' ? id : '';
  const router = useRouter();

  const { data: room, isLoading: roomLoading } = useRoom(roomId);
  const { data: members } = useRoomMembers(roomId);
  const { data: people } = useRoomPeople(roomId);
  const { data: myRooms } = useMyRooms();
  const {
    data: messagesData,
    isLoading: messagesLoading,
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
  const netInfo = netLabel(myRoomRow?.my_net_paise ?? 0);

  const nowMs = Date.now();
  const todayKey = istDayKey(new Date(nowMs).toISOString());
  const yesterdayKey = istDayKey(new Date(nowMs - 86_400_000).toISOString());

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  }

  function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 2000) return;
    setText('');
    void send(trimmed);
  }

  if (!ready || roomLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={c.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!room) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <Text style={styles.notMemberTitle}>You're not in this room</Text>
          <Pressable style={styles.backCardBtn} onPress={() => router.replace('/rooms')}>
            <Text style={styles.headerBtnText}>Back to rooms</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const memberCount = members?.length ?? 1;
  const isArchived = Boolean(room.archived_at);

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
            ]}
            onPress={() => {
              if (isError) {
                void send(item.body, item.id);
              }
            }}
            onLongPress={() => {
              void Clipboard.setStringAsync(item.body);
              showToast('Copied');
            }}
          >
            <Text style={styles.bubbleText}>{item.body}</Text>
          </Pressable>
          {isError ? (
            <Pressable onPress={() => void send(item.body, item.id)}>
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
        <View style={styles.wrapper}>
          <View style={styles.header}>
            <Pressable
              style={styles.headerBtn}
              onPress={() => router.replace('/rooms')}
              accessibilityRole="button"
              accessibilityLabel="Back to rooms"
            >
              <Text style={styles.headerBtnText}>Back</Text>
            </Pressable>

            <Pressable
              style={styles.headerCenter}
              onPress={() => setInfoOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Room info"
            >
              <Text style={styles.headerTitle} numberOfLines={1}>
                {room.emoji} {room.name}
              </Text>
              <Text style={styles.headerSub}>
                {memberCount} {memberCount === 1 ? 'member' : 'members'} · Info
              </Text>
            </Pressable>

            <Pressable
              style={styles.headerBtn}
              onPress={() => setInviteOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Invite friends"
            >
              <Text style={styles.headerBtnText}>Invite</Text>
            </Pressable>
          </View>

          <Pressable
            style={styles.balanceStrip}
            onPress={() =>
              router.push({ pathname: '/balances/[roomId]', params: { roomId } })
            }
            accessibilityRole="button"
            accessibilityLabel={`${netInfo.text}. Open balances`}
          >
            <Text
              style={
                netInfo.kind === 'getBack'
                  ? styles.balanceTextPositive
                  : netInfo.kind === 'owe'
                  ? styles.balanceTextNegative
                  : styles.balanceTextSettled
              }
            >
              {netInfo.kind === 'settled' ? 'All settled ✓' : netInfo.text}
            </Text>
            <Text style={styles.balanceLink}>Balances →</Text>
          </Pressable>

          {pendingForMe ? (
            <Pressable
              style={[styles.balanceStrip, { backgroundColor: c.surfaceAlt }]}
              onPress={() =>
                router.push({ pathname: '/balances/[roomId]', params: { roomId } })
              }
            >
              <Text style={[styles.headerSub, { color: c.warning, flex: 1 }]}>
                {memberNames.get(pendingForMe.from_user) ?? 'Someone'} says they paid you{' '}
                {formatINR(pendingForMe.amount_paise)}. Check your bank app, then confirm.
              </Text>
              <Text style={styles.balanceLink}>Review</Text>
            </Pressable>
          ) : null}

          {messagesLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={c.primary} />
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
            <View style={styles.toast}>
              <Text style={styles.toastText}>{toast}</Text>
            </View>
          ) : null}

          {isArchived ? (
            <View style={styles.composerWrap}>
              <Text style={styles.systemText}>
                This room is archived. You can read it but not add to it.
              </Text>
            </View>
          ) : (
            <View style={styles.composerWrap}>
              {text.length > 1800 ? (
                <Text style={styles.counterText}>{text.length}/2000</Text>
              ) : null}
              <View style={styles.composerRow}>
                <Pressable
                  style={styles.addBillBtn}
                  onPress={() => router.push({ pathname: '/bill/new', params: { roomId } })}
                  accessibilityRole="button"
                  accessibilityLabel="Add bill"
                >
                  <Text style={styles.addBillBtnText}>+ Bill</Text>
                </Pressable>
                <TextInput
                  style={styles.input}
                  value={text}
                  onChangeText={setText}
                  placeholder="Message"
                  placeholderTextColor={c.textFaint}
                  multiline
                  maxLength={2000}
                />
                <Pressable
                  style={({ pressed }) => [
                    styles.sendBtn,
                    pressed && styles.sendBtnPressed,
                    (!text.trim() || text.trim().length > 2000) && styles.sendBtnDisabled,
                  ]}
                  onPress={handleSend}
                  disabled={!text.trim() || text.trim().length > 2000}
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                >
                  <Text style={styles.sendBtnText}>Send</Text>
                </Pressable>
              </View>
            </View>
          )}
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
