import { useAuth } from '@clerk/expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { checkExact, formatINR, MAX_BILL_PAISE, parseRupeesToPaise } from '@/lib/money';
import {
  useCreateRecurringBill,
  useDeleteRecurringBill,
  useSetRecurringBillActive,
} from '@/lib/mutations';
import { useRecurringBills, useRoomPeople } from '@/lib/queries';
import { makeRecurringStyles } from '@/styles/recurring';
import { colors } from '@/styles/theme';
import type { ExpenseCategory, RecurringBill } from '@/types/db';

const CATEGORIES: { key: ExpenseCategory; label: string }[] = [
  { key: 'rent', label: 'Rent' },
  { key: 'utilities', label: 'Bills & utilities' },
  { key: 'groceries', label: 'Groceries' },
  { key: 'food', label: 'Food' },
  { key: 'other', label: 'Other' },
];

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function pausedText(reason: string | null): string {
  switch (reason) {
    case 'pro_ended':
      return 'Paused because Pro ended';
    case 'member_left':
      return 'Paused because someone in it left the room';
    case 'room_archived':
      return 'Paused because the room is archived';
    case 'paused_by_user':
      return 'Paused';
    case 'error':
      return "Paused because the bill couldn't be added. Turn it on to try again.";
    default:
      return reason ? `Paused (${reason})` : 'Paused';
  }
}

export default function RecurringBillsScreen() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = colors[scheme];
  const styles = useMemo(() => makeRecurringStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const router = useRouter();
  const { roomId: rawRoomId } = useLocalSearchParams<{ roomId?: string }>();
  const roomId = typeof rawRoomId === 'string' ? rawRoomId : '';

  const { data: bills, isLoading, error, refetch } = useRecurringBills(roomId);
  const { data: people } = useRoomPeople(roomId);
  const createBill = useCreateRecurringBill(roomId);
  const setActive = useSetRecurringBillActive(roomId);
  const deleteBill = useDeleteRecurringBill(roomId);

  const members = useMemo(
    () => (people ?? []).filter((p) => p.is_member),
    [people]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [paidBy, setPaidBy] = useState(userId ?? '');
  const [splitType, setSplitType] = useState<'equal' | 'exact'>('equal');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [dayText, setDayText] = useState('1');
  const [category, setCategory] = useState<ExpenseCategory>('rent');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RecurringBill | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

  useEffect(() => {
    if (!paidBy && userId) setPaidBy(userId);
  }, [paidBy, userId]);

  const equalInitRef = useRef(false);
  useEffect(() => {
    if (!equalInitRef.current && members.length > 0) {
      equalInitRef.current = true;
      setSelectedIds(members.map((m) => m.user_id));
    }
  }, [members]);

  const amountPaise = parseRupeesToPaise(amountText);
  const amountValid =
    amountPaise !== null && amountPaise >= 1 && amountPaise <= MAX_BILL_PAISE;
  const dayNum = Number.parseInt(dayText.trim(), 10);
  const dayValid = Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 28 && /^\d{1,2}$/.test(dayText.trim());

  const exactMap = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of members) {
      out[m.user_id] = parseRupeesToPaise(exactInputs[m.user_id] ?? '') ?? 0;
    }
    return out;
  }, [members, exactInputs]);

  const exactCheck = useMemo(() => {
    if (!amountValid || amountPaise === null) return null;
    return checkExact(amountPaise, exactMap);
  }, [amountValid, amountPaise, exactMap]);

  const canSave =
    title.trim().length >= 1 &&
    title.trim().length <= 80 &&
    amountValid &&
    dayValid &&
    Boolean(paidBy) &&
    (splitType === 'equal' ? selectedIds.length > 0 : Boolean(exactCheck?.ok));

  async function handleCreate() {
    if (!canSave || amountPaise === null || createBill.isPending) return;
    setFormError(null);
    const peoplePayload =
      splitType === 'equal'
        ? selectedIds.map((uid) => ({ user_id: uid, share_paise: null }))
        : Object.entries(exactMap)
            .filter(([, v]) => v > 0)
            .map(([uid, v]) => ({ user_id: uid, share_paise: v }));

    try {
      await createBill.mutateAsync({
        title: title.trim(),
        amount_paise: amountPaise,
        paid_by: paidBy,
        split_type: splitType,
        people: peoplePayload,
        day_of_month: dayNum,
        category,
      });
      setTitle('');
      setAmountText('');
      setDayText('1');
      setFormOpen(false);
    } catch (e) {
      const feat = proFeatureFromError(e);
      if (feat) {
        setUpsellFeature(feat);
        return;
      }
      setFormError(dbErrorText(e));
    }
  }

  async function handleToggle(bill: RecurringBill, next: boolean) {
    setActionError(null);
    try {
      await setActive.mutateAsync({ billId: bill.id, active: next });
    } catch (e) {
      const feat = proFeatureFromError(e);
      if (feat) {
        setUpsellFeature(feat);
        return;
      }
      setActionError(dbErrorText(e));
    }
  }

  async function handleDelete() {
    if (!confirmDelete || deleteBill.isPending) return;
    setActionError(null);
    try {
      await deleteBill.mutateAsync({ billId: confirmDelete.id });
      setConfirmDelete(null);
    } catch (e) {
      setConfirmDelete(null);
      setActionError(dbErrorText(e));
    }
  }

  if (!ready || isLoading) {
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
          <Text style={styles.headerTitle}>Monthly bills</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {error ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>{dbErrorText(error)}</Text>
              <Pressable style={styles.outlineBtn} onPress={() => void refetch()}>
                <Text style={styles.outlineBtnText}>Try again</Text>
              </Pressable>
            </View>
          ) : null}

          {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

          {!formOpen ? (
            <Pressable style={styles.primaryBtn} onPress={() => setFormOpen(true)}>
              <Text style={styles.primaryBtnText}>Add monthly bill</Text>
            </Pressable>
          ) : (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.billTitle}>New monthly bill</Text>
                <Pressable onPress={() => setFormOpen(false)}>
                  <Text style={styles.backText}>Cancel</Text>
                </Pressable>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={styles.label}>Title</Text>
                <TextInput
                  style={styles.input}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Rent"
                  placeholderTextColor={c.textFaint}
                  maxLength={80}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={styles.label}>Amount (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={amountText}
                  onChangeText={setAmountText}
                  placeholder="24000"
                  placeholderTextColor={c.textFaint}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={styles.label}>Day of month (1–28)</Text>
                <TextInput
                  style={styles.input}
                  value={dayText}
                  onChangeText={setDayText}
                  placeholder="1"
                  placeholderTextColor={c.textFaint}
                  keyboardType="number-pad"
                  maxLength={2}
                />
                <Text style={styles.helper}>
                  29–31 aren't allowed so every month works.
                </Text>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={styles.label}>Paid by</Text>
                <View style={styles.chipsRow}>
                  {members.map((m) => {
                    const selected = paidBy === m.user_id;
                    return (
                      <Pressable
                        key={m.user_id}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => setPaidBy(m.user_id)}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {m.display_name}
                          {m.user_id === userId ? ' (You)' : ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={styles.label}>Category</Text>
                <View style={styles.chipsRow}>
                  {CATEGORIES.map((cat) => {
                    const selected = category === cat.key;
                    return (
                      <Pressable
                        key={cat.key}
                        style={[styles.chip, selected && styles.chipSelected]}
                        onPress={() => setCategory(cat.key)}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {cat.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: 8 }}>
                <Text style={styles.label}>Split</Text>
                <View style={styles.segmented}>
                  {(['equal', 'exact'] as const).map((t) => (
                    <Pressable
                      key={t}
                      style={[styles.segment, splitType === t && styles.segmentActive]}
                      onPress={() => setSplitType(t)}
                    >
                      <Text
                        style={[styles.segmentText, splitType === t && styles.segmentTextActive]}
                      >
                        {t === 'equal' ? 'Equal' : 'Exact'}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {splitType === 'equal'
                  ? members.map((m) => {
                      const picked = selectedIds.includes(m.user_id);
                      return (
                        <Pressable
                          key={m.user_id}
                          style={styles.personRow}
                          onPress={() =>
                            setSelectedIds((prev) =>
                              prev.includes(m.user_id)
                                ? prev.filter((x) => x !== m.user_id)
                                : [...prev, m.user_id]
                            )
                          }
                        >
                          <Text style={styles.personName}>
                            {picked ? '✓ ' : '○ '}
                            {m.display_name}
                            {m.user_id === userId ? ' (You)' : ''}
                          </Text>
                        </Pressable>
                      );
                    })
                  : members.map((m) => (
                      <View key={m.user_id} style={styles.personRow}>
                        <Text style={styles.personName}>
                          {m.display_name}
                          {m.user_id === userId ? ' (You)' : ''}
                        </Text>
                        <TextInput
                          style={styles.smallInput}
                          value={exactInputs[m.user_id] ?? ''}
                          onChangeText={(v) =>
                            setExactInputs((prev) => ({ ...prev, [m.user_id]: v }))
                          }
                          placeholder="0"
                          placeholderTextColor={c.textFaint}
                          keyboardType="decimal-pad"
                          inputMode="decimal"
                        />
                      </View>
                    ))}

                {splitType === 'exact' && exactCheck && !exactCheck.ok ? (
                  <Text style={styles.errorText}>
                    {exactCheck.leftPaise > 0
                      ? `${formatINR(exactCheck.leftPaise)} left to assign`
                      : `${formatINR(-exactCheck.leftPaise)} too much`}
                  </Text>
                ) : null}
              </View>

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <Pressable
                style={[styles.primaryBtn, (!canSave || createBill.isPending) && styles.disabled]}
                onPress={() => void handleCreate()}
                disabled={!canSave || createBill.isPending}
              >
                {createBill.isPending ? (
                  <ActivityIndicator color={c.onPrimary} />
                ) : (
                  <Text style={styles.primaryBtnText}>Save monthly bill</Text>
                )}
              </Pressable>
            </View>
          )}

          {(bills ?? []).length === 0 && !formOpen ? (
            <View style={styles.card}>
              <Text style={styles.helper}>
                No monthly bills in this room yet. Set up rent, Wi-Fi or utilities once and Hisaab adds them automatically.
              </Text>
            </View>
          ) : null}

          {(bills ?? []).map((b) => {
            const isCreator = b.created_by === userId;
            return (
              <View key={b.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.billTitle}>{b.title}</Text>
                  <Text style={styles.billAmount}>{formatINR(b.amount_paise)}</Text>
                </View>
                <Text style={styles.meta}>
                  Every month on the {ordinal(b.day_of_month)}
                  {b.active ? ` · Next: ${b.next_run_on}` : ''}
                </Text>
                {!b.active ? (
                  <Text style={styles.pausedText}>{pausedText(b.paused_reason)}</Text>
                ) : null}
                {isCreator ? (
                  <View style={styles.rowBetween}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Switch
                        value={b.active}
                        onValueChange={(val) => void handleToggle(b, val)}
                      />
                      <Text style={styles.meta}>{b.active ? 'Active' : 'Paused'}</Text>
                    </View>
                    <Pressable onPress={() => setConfirmDelete(b)}>
                      <Text style={styles.dangerText}>Delete</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>

        <Modal
          visible={confirmDelete !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setConfirmDelete(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Stop {confirmDelete?.title}?</Text>
              <Text style={styles.modalBody}>
                Future monthly bills will stop. Bills already added to the room stay.
              </Text>
              <View style={styles.modalActions}>
                <Pressable
                  style={styles.outlineBtn}
                  onPress={() => setConfirmDelete(null)}
                  disabled={deleteBill.isPending}
                >
                  <Text style={styles.outlineBtnText}>Keep</Text>
                </Pressable>
                <Pressable
                  style={styles.outlineBtn}
                  onPress={() => void handleDelete()}
                  disabled={deleteBill.isPending}
                >
                  <Text style={styles.dangerText}>Stop bill</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        <ProUpsellSheet
          open={Boolean(upsellFeature)}
          feature={upsellFeature}
          onClose={() => setUpsellFeature(null)}
        />
      </View>
    </SafeAreaView>
  );
}
