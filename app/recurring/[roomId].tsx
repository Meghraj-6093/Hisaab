import { useAuth } from '@clerk/expo';
import { useLocalSearchParams } from 'expo-router';
import { Check, Plus, Repeat } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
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
      return 'Paused because Pro ended';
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
  const setActive = useSetRecurringBillActive(roomId);
  const deleteBill = useDeleteRecurringBill(roomId);

  const members = useMemo(
    () => (people ?? []).filter((p) => p.is_member),
    [people]
  );

  const [formOpen, setFormOpen] = useState(false);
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
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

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
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {error ? (
              <Card>
                <Text style={styles.errorText}>{dbErrorText(error)}</Text>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => void refetch()}
                />
              </Card>
            ) : null}

            {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

            {!formOpen && ((bills ?? []).length > 0 || error) ? (
              <Button
                label="Add monthly bill"
                variant="primary"
                icon={<Plus size={20} strokeWidth={2} color={c.onPrimary} />}
                onPress={() => setFormOpen(true)}
                fullWidth
              />
            ) : (
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={styles.billTitle}>New monthly bill</Text>
                  <Button label="Cancel" variant="ghost" onPress={() => setFormOpen(false)} />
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
                    <Text style={styles.errorText}>
                      {exactCheck.leftPaise > 0
                        ? `${formatINR(exactCheck.leftPaise)} left to assign`
                        : `${formatINR(-exactCheck.leftPaise)} too much`}
                    </Text>
                  ) : null}
                </View>

                {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

                <Button
                  label="Save monthly bill"
                  variant="primary"
                  loading={createBill.isPending}
                  disabled={!canSave || createBill.isPending}
                  onPress={() => void handleCreate()}
                  fullWidth
                />
              </Card>
            )}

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
                    {b.active ? ` · Next: ${b.next_run_on}` : ''}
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
                      <Button
                        label="Delete"
                        variant="danger"
                        onPress={() => setConfirmDelete(b)}
                      />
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

      <ProUpsellSheet
        open={Boolean(upsellFeature)}
        feature={upsellFeature}
        onClose={() => setUpsellFeature(null)}
      />
    </SafeAreaView>
  );
}
