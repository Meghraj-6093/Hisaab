import { useAuth } from '@clerk/expo';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Bed,
  Car,
  Home,
  PartyPopper,
  Receipt,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Utensils,
  X,
  Zap,
} from 'lucide-react-native';
import type { ComponentType } from 'react';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  ScreenHeader,
  Skeleton,
} from '@/components/ui';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { formatINR } from '@/lib/money';
import { useDeleteExpense } from '@/lib/mutations';
import { useExpense, useRoom, useRoomPeople } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeBillDetailStyles } from '@/styles/billDetail';
import { useTheme } from '@/styles/theme';
import type { ExpenseCategory } from '@/types/db';

type IconComponent = ComponentType<{ size?: number; strokeWidth?: number; color?: string }>;

const CATEGORY_META: Record<ExpenseCategory, { Icon: IconComponent; label: string }> = {
  food: { Icon: Utensils, label: 'Food' },
  travel: { Icon: Car, label: 'Travel' },
  stay: { Icon: Bed, label: 'Stay' },
  rent: { Icon: Home, label: 'Rent' },
  utilities: { Icon: Zap, label: 'Bills & utilities' },
  groceries: { Icon: ShoppingBasket, label: 'Groceries' },
  shopping: { Icon: ShoppingBag, label: 'Shopping' },
  fun: { Icon: PartyPopper, label: 'Fun' },
  other: { Icon: Tag, label: 'Other' },
};

const SPLIT_LABELS: Record<string, string> = {
  equal: 'Equal split',
  exact: 'Exact amounts',
  percent: 'Percentage split',
  items: 'Item-wise split',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// spent_on is a 'YYYY-MM-DD' calendar date, so format its parts directly to avoid timezone shifts.
function formatSpentOn(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return iso;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

export default function BillDetailScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeBillDetailStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const supabase = useSupabase();
  const { id } = useLocalSearchParams<{ id: string }>();
  const expenseId = typeof id === 'string' ? id : '';
  const router = useRouter();

  const {
    data: expense,
    isLoading,
    error: expenseError,
    refetch,
  } = useExpense(expenseId);
  const roomId = expense?.room_id ?? '';
  const { data: room } = useRoom(roomId);
  const { data: people } = useRoomPeople(roomId);
  const deleteExpense = useDeleteExpense(roomId);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const receiptPath = expense?.receipt_path ?? null;
  const { data: receiptUrl } = useQuery<string | null>({
    queryKey: ['receipt_url', receiptPath],
    enabled: Boolean(receiptPath),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (!receiptPath) return null;
      const { data } = await supabase.storage
        .from('receipts')
        .createSignedUrl(receiptPath, 600);
      return data?.signedUrl ?? null;
    },
  });

  const nameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of people ?? []) {
      map.set(p.user_id, p.display_name);
    }
    return map;
  }, [people]);

  async function handleDelete() {
    if (!expense || deleteExpense.isPending) return;
    setDeleteError(null);
    try {
      await deleteExpense.mutateAsync({ expenseId: expense.id });
      setConfirmOpen(false);
      router.back();
    } catch (e) {
      setConfirmOpen(false);
      setDeleteError(dbErrorText(e));
    }
  }

  if (!ready || isLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Bill details" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Card>
                <Skeleton width="40%" height={20} />
                <Skeleton width="75%" height={24} />
                <Skeleton width="45%" height={32} />
                <Skeleton width="100%" height={18} />
                <Skeleton width="100%" height={18} />
              </Card>
              <Card>
                <Skeleton width="35%" height={20} />
                <Skeleton width="100%" height={20} />
                <Skeleton width="100%" height={20} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (expenseError) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Bill details" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <Card>
                <Text style={styles.errorText}>{dbErrorText(expenseError)}</Text>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => void refetch()}
                />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!expense) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Bill details" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <EmptyState
                icon={<Receipt size={28} strokeWidth={2} color={c.textMuted} />}
                title="Bill not found"
                body="This bill may have been deleted or removed."
                actionLabel="Back"
                onAction={() => router.back()}
              />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const isDeleted = Boolean(expense.deleted_at);
  const canModify =
    !isDeleted && expense.created_by === userId && !room?.archived_at;
  const payerName =
    expense.paid_by === userId
      ? 'You'
      : nameMap.get(expense.paid_by) ?? 'Former member';
  const creatorName =
    expense.created_by === userId
      ? 'You'
      : nameMap.get(expense.created_by) ?? 'Former member';
  const catMeta = CATEGORY_META[expense.category] ?? CATEGORY_META.other;
  const CatIcon = catMeta.Icon;

  const shares = expense.expense_shares ?? [];
  const expenseItems = expense.expense_items ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Bill details" />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView contentContainerStyle={styles.scroll}>
            {isDeleted ? (
              <View style={styles.deletedBanner}>
                <Text style={styles.deletedText}>This bill was deleted.</Text>
              </View>
            ) : null}

            <View
              style={[
                styles.hero,
                { backgroundColor: c.categories[expense.category] ?? c.categories.other },
              ]}
            >
              <View style={styles.catBadge}>
                <CatIcon size={16} strokeWidth={2} color={c.onBright} />
                <Text style={styles.catText}>{catMeta.label}</Text>
              </View>
              <Text style={styles.title}>{expense.title}</Text>
              <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
                {formatINR(expense.amount_paise)}
              </Text>
            </View>

            <Card>
              <View style={styles.metaList}>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Paid by</Text>
                  <Text style={styles.metaValue}>{payerName}</Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Date</Text>
                  <Text style={styles.metaValue}>{formatSpentOn(expense.spent_on)}</Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={styles.metaLabel}>Split</Text>
                  <Text style={styles.metaValue}>
                    {SPLIT_LABELS[expense.split_type] ?? expense.split_type}
                  </Text>
                </View>
                <View style={[styles.metaRow, styles.metaRowLast]}>
                  <Text style={styles.metaLabel}>Added by</Text>
                  <Text style={styles.metaValue}>{creatorName}</Text>
                </View>
              </View>

              {expense.note ? (
                <View style={styles.noteWrap}>
                  <Text style={styles.metaLabel}>Note</Text>
                  <Text style={styles.noteText}>{expense.note}</Text>
                </View>
              ) : null}
            </Card>

            <Card>
              <Text style={styles.sectionHeading}>Shares</Text>
              <View>
                {shares.map((s, idx) => {
                  const personName =
                    s.user_id === userId
                      ? 'You'
                      : nameMap.get(s.user_id) ?? 'Former member';
                  const isLast = idx === shares.length - 1;
                  return (
                    <View
                      key={s.user_id}
                      style={[styles.shareRow, isLast && styles.shareRowLast]}
                    >
                      <Text style={styles.shareName}>{personName}</Text>
                      {expense.split_type === 'percent' && s.percent_bp !== null ? (
                        <Text style={styles.sharePct}>
                          {(s.percent_bp / 100).toFixed(2)}%
                        </Text>
                      ) : null}
                      <Text style={styles.shareAmt}>{formatINR(s.share_paise)}</Text>
                    </View>
                  );
                })}
              </View>
            </Card>

            {expense.split_type === 'items' && expenseItems.length > 0 ? (
              <Card>
                <Text style={styles.sectionHeading}>Items</Text>
                <View>
                  {expenseItems.map((it) => {
                    const who = (it.expense_item_people ?? [])
                      .map((p) =>
                        p.user_id === userId
                          ? 'You'
                          : nameMap.get(p.user_id) ?? 'Former member'
                      )
                      .join(', ');
                    return (
                      <View key={it.id} style={styles.itemBlock}>
                        <View style={styles.itemRow}>
                          <Text style={styles.shareName}>{it.name}</Text>
                          <Text style={styles.shareAmt}>{formatINR(it.amount_paise)}</Text>
                        </View>
                        {who ? <Text style={styles.metaLabel}>{who}</Text> : null}
                      </View>
                    );
                  })}
                  {expense.items_extra_paise !== 0 ? (
                    <View style={[styles.shareRow, styles.shareRowLast]}>
                      <Text style={styles.metaLabel}>Tax, service or discount</Text>
                      <Text style={styles.shareAmt}>
                        {expense.items_extra_paise < 0
                          ? `-${formatINR(-expense.items_extra_paise)}`
                          : formatINR(expense.items_extra_paise)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Card>
            ) : null}

            {receiptUrl ? (
              <Card>
                <Text style={styles.sectionHeading}>Receipt</Text>
                <Pressable
                  onPress={() => setReceiptOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="View full receipt image"
                >
                  <Image
                    source={{ uri: receiptUrl }}
                    style={styles.receiptThumb}
                    contentFit="cover"
                  />
                </Pressable>
              </Card>
            ) : null}

            {deleteError ? (
              <Text style={styles.errorText} accessibilityLiveRegion="polite">
                {deleteError}
              </Text>
            ) : null}

            {canModify ? (
              <View style={styles.actionsRow}>
                <Button
                  label="Edit bill"
                  variant="primary"
                  onPress={() =>
                    router.push({
                      pathname: '/bill/new',
                      params: { roomId: expense.room_id, editId: expense.id },
                    })
                  }
                  fullWidth
                />
                <Button
                  label="Delete bill"
                  variant="danger"
                  onPress={() => setConfirmOpen(true)}
                  fullWidth
                />
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>

      <Modal
        visible={confirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <View style={styles.dialogOverlay}>
          <Pressable
            style={styles.dialogBackdrop}
            onPress={() => setConfirmOpen(false)}
          />
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Delete this bill?</Text>
            <Text style={styles.dialogBody}>
              Everyone&apos;s balances in the room will update.
            </Text>
            <View style={styles.dialogButtons}>
              <View style={styles.actionSlot}>
                <Button
                  label="Keep"
                  variant="secondary"
                  disabled={deleteExpense.isPending}
                  onPress={() => setConfirmOpen(false)}
                  fullWidth
                />
              </View>
              <View style={styles.actionSlot}>
                <Button
                  label="Delete bill"
                  variant="dangerSolid"
                  loading={deleteExpense.isPending}
                  disabled={deleteExpense.isPending}
                  onPress={() => void handleDelete()}
                  fullWidth
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={receiptOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptOpen(false)}
      >
        <View style={styles.receiptModalOverlay}>
          <View style={styles.receiptCloseWrap}>
            <IconButton
              icon={<X size={24} strokeWidth={2} color={c.text} />}
              label="Close receipt preview"
              onPress={() => setReceiptOpen(false)}
            />
          </View>
          {receiptUrl ? (
            <Image
              source={{ uri: receiptUrl }}
              style={styles.receiptFull}
              contentFit="contain"
            />
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}
