import { useAuth } from '@clerk/expo';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { formatINR } from '@/lib/money';
import { useDeleteExpense } from '@/lib/mutations';
import { useExpense, useRoom, useRoomPeople } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeBillDetailStyles } from '@/styles/billDetail';
import { colors } from '@/styles/theme';

const CATEGORY_LABELS: Record<string, string> = {
  food: 'Food',
  travel: 'Travel',
  stay: 'Stay',
  rent: 'Rent',
  utilities: 'Bills & utilities',
  groceries: 'Groceries',
  shopping: 'Shopping',
  fun: 'Fun',
  other: 'Other',
};

const SPLIT_LABELS: Record<string, string> = {
  equal: 'Equal split',
  exact: 'Exact amounts',
  percent: 'Percentage split',
  items: 'Item-wise split',
};

export default function BillDetailScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeBillDetailStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const supabase = useSupabase();
  const { id } = useLocalSearchParams<{ id: string }>();
  const expenseId = typeof id === 'string' ? id : '';
  const router = useRouter();

  const { data: expense, isLoading } = useExpense(expenseId);
  const roomId = expense?.room_id ?? '';
  const { data: room } = useRoom(roomId);
  const { data: people } = useRoomPeople(roomId);
  const deleteExpense = useDeleteExpense(roomId);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const path = expense?.receipt_path;
    if (!path) {
      setReceiptUrl(null);
      return;
    }
    supabase.storage
      .from('receipts')
      .createSignedUrl(path, 600)
      .then(({ data }) => {
        if (active && data?.signedUrl) setReceiptUrl(data.signedUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [expense?.receipt_path, supabase]);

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
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={c.primary} />
        </View>
        <Modal
        visible={receiptOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: c.overlay,
            justifyContent: 'center',
            alignItems: 'center',
            padding: 16,
          }}
        >
          <Pressable
            style={{
              position: 'absolute',
              top: 48,
              right: 20,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 12,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              zIndex: 2,
            }}
            onPress={() => setReceiptOpen(false)}
          >
            <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>Close</Text>
          </Pressable>
          {receiptUrl ? (
            <Image
              source={{ uri: receiptUrl }}
              style={{ width: '100%', height: '80%' }}
              contentFit="contain"
            />
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
    );
  }

  if (!expense) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <Text style={styles.sectionHeading}>Bill not found</Text>
          <Pressable style={styles.dialogKeepBtn} onPress={() => router.back()}>
            <Text style={styles.editBtnText}>Back</Text>
          </Pressable>
        </View>
        <Modal
        visible={receiptOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: c.overlay,
            justifyContent: 'center',
            alignItems: 'center',
            padding: 16,
          }}
        >
          <Pressable
            style={{
              position: 'absolute',
              top: 48,
              right: 20,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 12,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              zIndex: 2,
            }}
            onPress={() => setReceiptOpen(false)}
          >
            <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>Close</Text>
          </Pressable>
          {receiptUrl ? (
            <Image
              source={{ uri: receiptUrl }}
              style={{ width: '100%', height: '80%' }}
              contentFit="contain"
            />
          ) : null}
        </View>
      </Modal>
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

  const shares = expense.expense_shares ?? [];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrapper}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Bill details</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          {isDeleted ? (
            <View style={styles.deletedBanner}>
              <Text style={styles.deletedText}>This bill was deleted.</Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.title}>{expense.title}</Text>
            <Text style={styles.amount}>{formatINR(expense.amount_paise)}</Text>

            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Paid by</Text>
              <Text style={styles.metaValue}>{payerName}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Category</Text>
              <Text style={styles.metaValue}>
                {CATEGORY_LABELS[expense.category] ?? 'Other'}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Date</Text>
              <Text style={styles.metaValue}>{expense.spent_on}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Split</Text>
              <Text style={styles.metaValue}>
                {SPLIT_LABELS[expense.split_type] ?? expense.split_type}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Added by</Text>
              <Text style={styles.metaValue}>{creatorName}</Text>
            </View>

            {expense.note ? (
              <View style={{ paddingTop: 4 }}>
                <Text style={styles.metaLabel}>Note</Text>
                <Text style={styles.noteText}>{expense.note}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Shares</Text>
            {shares.map((s) => {
              const personName =
                s.user_id === userId
                  ? 'You'
                  : nameMap.get(s.user_id) ?? 'Former member';
              return (
                <View key={s.user_id} style={styles.shareRow}>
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

          {expense.split_type === 'items' && (expense.expense_items?.length ?? 0) > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Items</Text>
              {(expense.expense_items ?? []).map((it) => {
                const who = (it.expense_item_people ?? [])
                  .map((p) =>
                    p.user_id === userId
                      ? 'You'
                      : nameMap.get(p.user_id) ?? 'Former member'
                  )
                  .join(', ');
                return (
                  <View key={it.id} style={{ paddingVertical: 4, gap: 2 }}>
                    <View style={styles.shareRow}>
                      <Text style={styles.shareName}>{it.name}</Text>
                      <Text style={styles.shareAmt}>{formatINR(it.amount_paise)}</Text>
                    </View>
                    {who ? (
                      <Text style={[styles.metaLabel, { fontSize: 12 }]}>{who}</Text>
                    ) : null}
                  </View>
                );
              })}
              {expense.items_extra_paise !== 0 ? (
                <View style={styles.shareRow}>
                  <Text style={styles.metaLabel}>Tax, service or discount</Text>
                  <Text style={styles.shareAmt}>
                    {expense.items_extra_paise < 0
                      ? `-${formatINR(-expense.items_extra_paise)}`
                      : formatINR(expense.items_extra_paise)}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {receiptUrl ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Receipt</Text>
              <Pressable onPress={() => setReceiptOpen(true)}>
                <Image
                  source={{ uri: receiptUrl }}
                  style={{ width: '100%', height: 220, borderRadius: 10 }}
                  contentFit="cover"
                />
              </Pressable>
            </View>
          ) : null}

          {deleteError ? <Text style={styles.errorText}>{deleteError}</Text> : null}

          {canModify ? (
            <View style={styles.actionsRow}>
              <Pressable
                style={styles.editBtn}
                onPress={() =>
                  router.push({
                    pathname: '/bill/new',
                    params: { roomId: expense.room_id, editId: expense.id },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="Edit bill"
              >
                <Text style={styles.editBtnText}>Edit</Text>
              </Pressable>
              <Pressable
                style={styles.deleteBtn}
                onPress={() => setConfirmOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Delete bill"
              >
                <Text style={styles.deleteBtnText}>Delete</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
      </View>

      <Modal
        visible={confirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Delete this bill?</Text>
            <Text style={styles.dialogBody}>
              Delete this bill? Everyone's balances will change.
            </Text>
            <View style={styles.dialogButtons}>
              <Pressable
                style={styles.dialogKeepBtn}
                onPress={() => setConfirmOpen(false)}
                disabled={deleteExpense.isPending}
              >
                <Text style={styles.editBtnText}>Keep</Text>
              </Pressable>
              <Pressable
                style={styles.dialogDeleteBtn}
                onPress={() => void handleDelete()}
                disabled={deleteExpense.isPending}
              >
                {deleteExpense.isPending ? (
                  <ActivityIndicator color={c.onDanger} />
                ) : (
                  <Text style={styles.dialogDeleteText}>Delete bill</Text>
                )}
              </Pressable>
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
        <View
          style={{
            flex: 1,
            backgroundColor: c.overlay,
            justifyContent: 'center',
            alignItems: 'center',
            padding: 16,
          }}
        >
          <Pressable
            style={{
              position: 'absolute',
              top: 48,
              right: 20,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 12,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              zIndex: 2,
            }}
            onPress={() => setReceiptOpen(false)}
          >
            <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>Close</Text>
          </Pressable>
          {receiptUrl ? (
            <Image
              source={{ uri: receiptUrl }}
              style={{ width: '100%', height: '80%' }}
              contentFit="contain"
            />
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}
