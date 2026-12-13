import { ErrorNote } from '@/components/ErrorNote';
import { LoadError } from '@/components/LoadError';
import { useAuth } from '@clerk/expo';
import { useLocalSearchParams } from 'expo-router';
import { Check, Plus, Repeat } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  TextField,
} from '@/components/ui';
import { formatDay } from '@/lib/date';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import {
  checkExact,
  formatINR,
  MAX_BILL_PAISE,
  parseRupeesToPaise,
  toUpiAmount,
} from '@/lib/money';
import {
  useCreateRecurringBill,
  useDeleteRecurringBill,
  useSetRecurringBillActive,
  useUpdateRecurringBill,
} from '@/lib/mutations';
import { useRecurringBills, useRoomPeople } from '@/lib/queries';
import { makeRecurringStyles } from '@/styles/recurring';
import { useTheme } from '@/styles/theme';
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
      return 'Paused';
    case 'member_left':
      return 'Paused because someone in it left the room';
    case 'room_archived':
      return 'Paused because the room is archived';
    case 'paused_by_user':
      return 'Paused';
    case 'error':
      return 'Paused because the bill could not be added. Turn it on to try again.';
    default:
      return reason ? `Paused (${reason})` : 'Paused';
  }
}

export default function RecurringBillsScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeRecurringStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const { roomId: rawRoomId } = useLocalSearchParams<{ roomId?: string }>();
  const roomId = typeof rawRoomId === 'string' ? rawRoomId : '';

  const { data: bills, isLoading, error, refetch } = useRecurringBills(roomId);
  const { data: people } = useRoomPeople(roomId);
  const createBill = useCreateRecurringBill(roomId);
  const updateBill = useUpdateRecurringBill(roomId);
  const setActive = useSetRecurringBillActive(roomId);
  const deleteBill = useDeleteRecurringBill(roomId);

  const members = useMemo(
    () => (people ?? []).filter((p) => p.is_member),
    [people]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [paidByChoice, setPaidByChoice] = useState<string | null>(null);
  const [splitType, setSplitType] = useState<'equal' | 'exact'>('equal');
  const [selectedIdsChoice, setSelectedIdsChoice] = useState<string[] | null>(null);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [dayText, setDayText] = useState('1');
  const [category, setCategory] = useState<ExpenseCategory>('rent');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RecurringBill | null>(null);

  const paidBy = paidByChoice ?? userId ?? members[0]?.user_id ?? '';
  const selectedIds = selectedIdsChoice ?? members.map((m) => m.user_id);

  const amountPaise = parseRupeesToPaise(amountText);
  const amountValid =
    amountPaise !== null && amountPaise >= 1 && amountPaise <= MAX_BILL_PAISE;
  const dayNum = Number.parseInt(dayText.trim(), 10);
  const dayValid =
    Number.isInteger(dayNum) &&
    dayNum >= 1 &&
    dayNum <= 28 &&
    /^\d{1,2}$/.test(dayText.trim());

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

  const saving = createBill.isPending || updateBill.isPending;

  function closeForm() {
    setFormOpen(false);
    setFormError(null);
    if (!editingId) return;
    // Don't leave one bill's details in the next new bill.
    setEditingId(null);
    setTitle('');
    setAmountText('');
    setDayText('1');
    setPaidByChoice(null);
    setSplitType('equal');
    setSelectedIdsChoice(null);
    setExactInputs({});
    setCategory('rent');
  }

  function startEdit(bill: RecurringBill) {
    const shares = bill.recurring_bill_people ?? [];
    setEditingId(bill.id);
    setFormError(null);
    setTitle(bill.title);
    setAmountText(toUpiAmount(bill.amount_paise).replace(/\.00$/, ''));
    setDayText(String(bill.day_of_month));
    setPaidByChoice(bill.paid_by);
    setSplitType(bill.split_type);
    setSelectedIdsChoice(shares.map((s) => s.user_id));
    setExactInputs(
      Object.fromEntries(
        shares
          .filter((s) => s.share_paise !== null)
          .map((s) => [s.user_id, toUpiAmount(s.share_paise as number).replace(/\.00$/, '')])
      )
    );
    setCategory(bill.category);
    setFormOpen(true);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function handleSave() {
    if (!canSave || amountPaise === null || saving) return;
    setFormError(null);
    const peoplePayload =
      splitType === 'equal'
        ? selectedIds
            .filter((uid) => members.some((m) => m.user_id === uid))
            .map((uid) => ({ user_id: uid, share_paise: null }))
        : Object.entries(exactMap)
            .filter(([, v]) => v > 0)
            .map(([uid, v]) => ({ user_id: uid, share_paise: v }));

    const input = {
      title: title.trim(),
      amount_paise: amountPaise,
      paid_by: paidBy,
      split_type: splitType,
      people: peoplePayload,
      day_of_month: dayNum,
      category,
    };
    try {
      if (editingId) {
        await updateBill.mutateAsync({ ...input, billId: editingId });
      } else {
        await createBill.mutateAsync(input);
        setTitle('');
        setAmountText('');
        setDayText('1');
      }
      closeForm();
    } catch (e) {
      setFormError(dbErrorText(e));
    }
  }

  async function handleToggle(bill: RecurringBill, next: boolean) {
    setActionError(null);
    try {
      await setActive.mutateAsync({ billId: bill.id, active: next });
    } catch (e) {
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
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Monthly bills" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Skeleton width="100%" height={48} />
              <Card>
                <Skeleton width="60%" height={20} />
                <Skeleton width="80%" height={14} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Monthly bills" />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            {error ? (
              <LoadError message={dbErrorText(error)} onRetry={() => void refetch()} />
            ) : null}

            {actionError ? <ErrorNote>{actionError}</ErrorNote> : null}

            {!formOpen && ((bills ?? []).length > 0 || error) ? (
              <Button
                label="Add monthly bill"
                variant="primary"
                icon={<Plus size={20} strokeWidth={2} color={c.onPrimary} />}
                onPress={() => setFormOpen(true)}
                fullWidth
              />
            ) : null}

            {formOpen ? (
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={styles.billTitle}>
                    {editingId ? 'Edit monthly bill' : 'New monthly bill'}
                  </Text>
                  <Button label="Cancel" variant="ghost" onPress={closeForm} />
                </View>

                <TextField
                  label="Title"
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Rent"
                  maxLength={80}
                />

                <TextField
                  label="Amount (₹)"
                  value={amountText}
                  onChangeText={setAmountText}
                  placeholder="24000"
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                />

                <TextField
                  label="Day of month (1–28)"
                  value={dayText}
                  onChangeText={setDayText}
                  placeholder="1"
                  keyboardType="number-pad"
                  maxLength={2}
                  helper="29–31 are not allowed so every month works."
                />

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Paid by</Text>
                  <View style={styles.chipsRow}>
                    {members.map((m) => (
                      <Chip
                        key={m.user_id}
                        label={`${m.display_name}${m.user_id === userId ? ' (You)' : ''}`}
                        selected={paidBy === m.user_id}
                        onPress={() => setPaidByChoice(m.user_id)}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Category</Text>
                  <View style={styles.chipsRow}>
                    {CATEGORIES.map((cat) => (
                      <Chip
                        key={cat.key}
                        label={cat.label}
                        selected={category === cat.key}
                        onPress={() => setCategory(cat.key)}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Split</Text>
                  <SegmentedControl<'equal' | 'exact'>
                    options={[
                      { value: 'equal', label: 'Equal' },
                      { value: 'exact', label: 'Exact' },
                    ]}
                    value={splitType}
                    onChange={setSplitType}
                  />

                  {splitType === 'equal'
                    ? members.map((m) => {
                        const picked = selectedIds.includes(m.user_id);
                        return (
                          <Pressable
                            key={m.user_id}
                            style={styles.personRow}
                            onPress={() =>
                              setSelectedIdsChoice((prev) => {
                                const cur = prev ?? members.map((x) => x.user_id);
                                return cur.includes(m.user_id)
                                  ? cur.filter((x) => x !== m.user_id)
                                  : [...cur, m.user_id];
                              })
                            }
                          >
                            <View style={styles.personLeft}>
                              <View style={[styles.checkbox, picked && styles.checkboxChecked]}>
                                {picked ? (
                                  <Check size={16} strokeWidth={2.5} color={c.onPrimary} />
                                ) : null}
                              </View>
                              <Text style={styles.personName}>
                                {m.display_name}
                                {m.user_id === userId ? ' (You)' : ''}
                              </Text>
                            </View>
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
                    <ErrorNote>{exactCheck.leftPaise > 0
                        ? `${formatINR(exactCheck.leftPaise)} left to assign`
                        : `${formatINR(-exactCheck.leftPaise)} too much`}</ErrorNote>
                  ) : null}
                </View>

                {formError ? <ErrorNote>{formError}</ErrorNote> : null}

                <Button
                  label={editingId ? 'Save changes' : 'Save monthly bill'}
                  variant="primary"
                  loading={saving}
                  disabled={!canSave || saving}
                  onPress={() => void handleSave()}
                  fullWidth
                />
              </Card>
            ) : null}

            {(bills ?? []).length === 0 && !formOpen && !error ? (
              <EmptyState
                icon={<Repeat size={28} strokeWidth={2} color={c.textMuted} />}
                title="No monthly bills yet"
                body="Set up rent, Wi-Fi or utilities once and Hisaab adds them automatically each month."
                actionLabel="Add monthly bill"
                onAction={() => setFormOpen(true)}
              />
            ) : null}

            {(bills ?? []).map((b) => {
              const isCreator = b.created_by === userId;
              return (
                <Card key={b.id}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.billTitle}>{b.title}</Text>
                    <Text style={styles.billAmount}>{formatINR(b.amount_paise)}</Text>
                  </View>
                  <Text style={styles.meta}>
                    Every month on the {ordinal(b.day_of_month)}
                    {b.active ? ` · Next: ${formatDay(b.next_run_on)}` : ''}
                  </Text>
                  {!b.active ? (
                    <Text style={styles.pausedText}>{pausedText(b.paused_reason)}</Text>
                  ) : null}
                  {isCreator ? (
                    <View style={styles.rowBetween}>
                      <View style={styles.switchRow}>
                        <Switch
                          value={b.active}
                          onValueChange={(val) => void handleToggle(b, val)}
                          trackColor={{ false: c.border, true: c.primary }}
                          thumbColor={c.surface}
                        />
                        <Text style={styles.meta}>{b.active ? 'Active' : 'Paused'}</Text>
                      </View>
                      <View style={styles.switchRow}>
                        <Button label="Edit" variant="ghost" onPress={() => startEdit(b)} />
                        <Button
                          label="Delete"
                          variant="danger"
                          onPress={() => setConfirmDelete(b)}
                        />
                      </View>
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </ScrollView>
        </View>
      </View>

      <Modal
        visible={confirmDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDelete(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setConfirmDelete(null)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Stop {confirmDelete?.title}?</Text>
            <Text style={styles.modalBody}>
              Future monthly bills will stop. Bills already added to the room stay.
            </Text>
            <View style={styles.modalActions}>
              <View style={styles.modalSlot}>
                <Button
                  label="Keep"
                  variant="secondary"
                  disabled={deleteBill.isPending}
                  onPress={() => setConfirmDelete(null)}
                  fullWidth
                />
              </View>
              <View style={styles.modalSlot}>
                <Button
                  label="Stop bill"
                  variant="dangerSolid"
                  loading={deleteBill.isPending}
                  disabled={deleteBill.isPending}
                  onPress={() => void handleDelete()}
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
