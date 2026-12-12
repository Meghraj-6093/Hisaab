import { useAuth } from '@clerk/expo';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { ApiError, apiFetch } from '@/lib/api';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { newRequestId } from '@/lib/ids';
import {
  checkExact,
  formatINR,
  MAX_BILL_PAISE,
  parseRupeesToPaise,
  splitEqual,
  splitItems,
  splitPercent,
  toUpiAmount,
} from '@/lib/money';
import { useCreateExpense, useUpdateExpense, type ShareInput } from '@/lib/mutations';
import { useExpense, useMyPlan, useRoomPeople } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeBillNewStyles } from '@/styles/billNew';
import { colors } from '@/styles/theme';
import type { ExpenseCategory } from '@/types/db';

type ScanResult = {
  merchant: string | null;
  items: { name: string; qty: number; amount_paise: number }[];
  extra_paise: number;
  total_paise: number;
  warnings: string[];
};

type SplitTab = 'equal' | 'exact' | 'percent' | 'items';

type DraftItem = {
  id: string;
  name: string;
  amountText: string;
  userIds: string[];
};

function parseSignedRupeesToPaise(input: string): number | null {
  const s = input.trim();
  if (!s) return 0;
  if (s.startsWith('-')) {
    const p = parseRupeesToPaise(s.slice(1));
    return p === null ? null : -p;
  }
  return parseRupeesToPaise(s);
}

function formatSignedRupees(paise: number): string {
  if (paise === 0) return '';
  return paise < 0
    ? `-${toUpiAmount(-paise).replace(/\.00$/, '')}`
    : toUpiAmount(paise).replace(/\.00$/, '');
}

const CATEGORIES: { key: ExpenseCategory; label: string }[] = [
  { key: 'food', label: 'Food' },
  { key: 'travel', label: 'Travel' },
  { key: 'stay', label: 'Stay' },
  { key: 'rent', label: 'Rent' },
  { key: 'utilities', label: 'Bills & utilities' },
  { key: 'groceries', label: 'Groceries' },
  { key: 'shopping', label: 'Shopping' },
  { key: 'fun', label: 'Fun' },
  { key: 'other', label: 'Other' },
];

function todayIST(offsetDays = 0): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000 + offsetDays * 86_400_000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse up to 2 decimal places into basis points (12.5 -> 1250). Returns null if invalid. */
function parsePercentToBp(input: string): number | null {
  const s = input.replace(/[%\s]/g, '');
  if (!s) return 0;
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(s)) return null;
  const [w, frac = ''] = s.split('.');
  const bp = Number(w) * 100 + Number((frac + '00').slice(0, 2));
  return bp > 10000 ? null : bp;
}

function guessCategory(title: string): ExpenseCategory | null {
  const t = title.toLowerCase();
  if (/\b(uber|ola|petrol|diesel|cab|auto|train|flight|bus)\b/.test(t)) return 'travel';
  if (/\b(swiggy|zomato|dinner|lunch|breakfast|coffee|tea|chai|food)\b/.test(t)) return 'food';
  if (/\brent\b/.test(t)) return 'rent';
  if (/\b(wifi|electricity|water|gas|internet|broadband)\b/.test(t)) return 'utilities';
  if (/\b(blinkit|zepto|instamart|grocery|groceries|milk)\b/.test(t)) return 'groceries';
  return null;
}

export default function NewBillScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeBillNewStyles(c), [c]);

  const { ready } = useGuard();
  const { userId, getToken } = useAuth();
  const supabase = useSupabase();
  const { roomId: rawRoomId, editId: rawEditId } = useLocalSearchParams<{
    roomId?: string;
    editId?: string;
  }>();
  const roomId = typeof rawRoomId === 'string' ? rawRoomId : '';
  const editId = typeof rawEditId === 'string' ? rawEditId : '';
  const isEdit = Boolean(editId);
  const router = useRouter();

  const { data: people, isLoading: peopleLoading } = useRoomPeople(roomId);
  const { data: existing, isLoading: existingLoading } = useExpense(editId);
  const { data: plan } = useMyPlan();
  const isPro = Boolean(plan?.is_pro);
  const createExpense = useCreateExpense(roomId);
  const updateExpense = useUpdateExpense(editId, roomId);
  const saving = createExpense.isPending || updateExpense.isPending;

  const members = useMemo(
    () => (people ?? []).filter((p) => p.is_member),
    [people]
  );

  const [requestId] = useState(() => newRequestId());
  const [amountText, setAmountText] = useState('');
  const [title, setTitle] = useState('');
  const [paidBy, setPaidBy] = useState(userId ?? '');
  const [payerSheetOpen, setPayerSheetOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('other');
  const [categoryManual, setCategoryManual] = useState(false);
  const [spentOn, setSpentOn] = useState(() => todayIST());
  const [note, setNote] = useState('');
  const [splitType, setSplitType] = useState<SplitTab>('equal');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({});
  const [items, setItems] = useState<DraftItem[]>([]);
  const [extraText, setExtraText] = useState('');
  const [prefilled, setPrefilled] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [scanSourceOpen, setScanSourceOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

  async function pickAndScan(source: 'camera' | 'gallery') {
    setScanSourceOpen(false);
    if (!roomId || scanning) return;
    setScanError(null);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setScanError('Camera permission is needed to take a receipt photo.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setScanError('Photo library permission is needed to pick a receipt.');
          return;
        }
      }

      const picked =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (picked.canceled || !picked.assets?.[0]) return;

      const asset = picked.assets[0];
      setScanning(true);

      const actions: ImageManipulator.Action[] = [];
      if (asset.width && asset.height && (asset.width > 1600 || asset.height > 1600)) {
        actions.push(
          asset.width >= asset.height ? { resize: { width: 1600 } } : { resize: { height: 1600 } }
        );
      }
      const manipulated = await ImageManipulator.manipulateAsync(asset.uri, actions, {
        compress: 0.8,
        format: ImageManipulator.SaveFormat.JPEG,
      });

      const fileRes = await fetch(manipulated.uri);
      const buffer = await fileRes.arrayBuffer();
      if (buffer.byteLength > 5 * 1024 * 1024) {
        setScanError('That photo is over 5 MB. Try a clearer, closer shot.');
        return;
      }

      const path = `${roomId}/${newRequestId()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('receipts')
        .upload(path, buffer, { contentType: 'image/jpeg', upsert: false });
      if (upErr) {
        const feat = proFeatureFromError(upErr);
        if (feat) {
          setUpsellFeature(feat);
          return;
        }
        setScanError(dbErrorText(upErr));
        return;
      }

      const res = await apiFetch<ScanResult>('/api/receipt/scan', getToken, {
        method: 'POST',
        body: { room_id: roomId, path },
        timeoutMs: 30_000,
      });

      setReceiptPath(path);
      setScanResult(res);
      const allIds = members.map((m) => m.user_id);
      setItems(
        res.items.map((it) => ({
          id: newRequestId(),
          name: it.name,
          amountText: toUpiAmount(it.amount_paise).replace(/\.00$/, ''),
          userIds: allIds,
        }))
      );
      setExtraText(formatSignedRupees(res.extra_paise));
      setSplitType('items');
      if (res.merchant && !title.trim()) {
        setTitle(res.merchant);
        if (!categoryManual) {
          const guessed = guessCategory(res.merchant);
          if (guessed) setCategory(guessed);
        }
      }
      setAmountText(toUpiAmount(res.total_paise));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'pro_required') {
        setUpsellFeature('receipt_scan');
        return;
      }
      const feat = proFeatureFromError(e);
      if (feat) {
        setUpsellFeature(feat);
        return;
      }
      if (e instanceof ApiError) {
        setScanError(e.message);
      } else {
        setScanError(dbErrorText(e));
      }
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => {
    if (!paidBy && userId) setPaidBy(userId);
  }, [paidBy, userId]);

  const equalInitRef = useRef(false);
  useEffect(() => {
    if (!isEdit && !equalInitRef.current && members.length > 0) {
      equalInitRef.current = true;
      setSelectedIds(members.map((m) => m.user_id));
    }
  }, [isEdit, members]);

  useEffect(() => {
    if (!isEdit || prefilled || !existing) return;
    setAmountText(toUpiAmount(existing.amount_paise).replace(/\.00$/, ''));
    setTitle(existing.title);
    setPaidBy(existing.paid_by);
    setCategory(existing.category);
    setCategoryManual(true);
    setSpentOn(existing.spent_on);
    setNote(existing.note ?? '');
    const st = existing.split_type;
    setSplitType(st);

    const shares = existing.expense_shares ?? [];
    if (st === 'equal') {
      setSelectedIds(shares.filter((s) => s.share_paise > 0).map((s) => s.user_id));
    } else if (st === 'exact') {
      const nextExact: Record<string, string> = {};
      for (const s of shares) {
        nextExact[s.user_id] = toUpiAmount(s.share_paise).replace(/\.00$/, '');
      }
      setExactInputs(nextExact);
    } else if (st === 'percent') {
      const nextPct: Record<string, string> = {};
      for (const s of shares) {
        if (s.percent_bp !== null) {
          nextPct[s.user_id] = String(s.percent_bp / 100);
        }
      }
      setPercentInputs(nextPct);
    } else if (st === 'items') {
      setItems(
        (existing.expense_items ?? []).map((it) => ({
          id: it.id,
          name: it.name,
          amountText: toUpiAmount(it.amount_paise).replace(/\.00$/, ''),
          userIds: (it.expense_item_people ?? []).map((p) => p.user_id),
        }))
      );
      setExtraText(formatSignedRupees(existing.items_extra_paise ?? 0));
    }
    setPrefilled(true);
  }, [isEdit, prefilled, existing]);

  const itemsComputed = useMemo(() => {
    const extraPaise = parseSignedRupeesToPaise(extraText);
    if (extraPaise === null) {
      return { ok: false as const, error: 'Enter a valid tax, service, or discount amount.', total: 0, shares: {}, parsedItems: [] };
    }
    if (items.length === 0) {
      return { ok: false as const, error: 'Add at least one item.', total: 0, shares: {}, parsedItems: [] };
    }
    const parsedItems: { name: string; amount_paise: number; user_ids: string[] }[] = [];
    for (const it of items) {
      const name = it.name.trim();
      if (!name || name.length > 80) {
        return { ok: false as const, error: 'Every item needs a name.', total: 0, shares: {}, parsedItems: [] };
      }
      const amt = parseRupeesToPaise(it.amountText);
      if (amt === null || amt <= 0) {
        return { ok: false as const, error: `Enter an amount for "${name}".`, total: 0, shares: {}, parsedItems: [] };
      }
      if (it.userIds.length === 0) {
        return { ok: false as const, error: `Pick who shared "${name}".`, total: 0, shares: {}, parsedItems: [] };
      }
      parsedItems.push({ name, amount_paise: amt, user_ids: it.userIds });
    }
    try {
      const res = splitItems(
        parsedItems.map((i) => ({ name: i.name, amountPaise: i.amount_paise, userIds: i.user_ids })),
        extraPaise
      );
      if (res.total > MAX_BILL_PAISE) {
        return { ok: false as const, error: 'Total must be ₹10,00,000 or less.', total: 0, shares: {}, parsedItems: [] };
      }
      return { ok: true as const, error: null, total: res.total, shares: res.shares, extraPaise, parsedItems };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : 'Check the items.', total: 0, shares: {}, parsedItems: [] };
    }
  }, [items, extraText]);

  const amountPaise =
    splitType === 'items'
      ? itemsComputed.ok
        ? itemsComputed.total
        : null
      : parseRupeesToPaise(amountText);
  const amountValid =
    amountPaise !== null && amountPaise >= 1 && amountPaise <= MAX_BILL_PAISE;
  const trimmedTitle = title.trim();
  const titleValid = trimmedTitle.length >= 1 && trimmedTitle.length <= 80;
  const todayStr = todayIST();
  const dateValid = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn) || spentOn > todayStr) return false;
    const [y, m, d] = spentOn.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, [spentOn, todayStr]);

  const amountError =
    amountPaise !== null && amountPaise > MAX_BILL_PAISE
      ? 'Enter an amount up to ₹10,00,000'
      : amountText.trim().length > 0 && !amountValid
      ? 'Enter an amount from ₹0.01 to ₹10,00,000'
      : null;

  const equalShares = useMemo(() => {
    if (!amountValid || amountPaise === null || selectedIds.length === 0) return {};
    return splitEqual(amountPaise, selectedIds);
  }, [amountValid, amountPaise, selectedIds]);

  const exactSharesMap = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of members) {
      const p = parseRupeesToPaise(exactInputs[m.user_id] ?? '');
      out[m.user_id] = p ?? 0;
    }
    return out;
  }, [members, exactInputs]);

  const exactCheck = useMemo(() => {
    if (!amountValid || amountPaise === null) return null;
    return checkExact(amountPaise, exactSharesMap);
  }, [amountValid, amountPaise, exactSharesMap]);

  const percentBpMap = useMemo(() => {
    const out: Record<string, number> = {};
    let validAll = true;
    for (const m of members) {
      const bp = parsePercentToBp(percentInputs[m.user_id] ?? '');
      if (bp === null) {
        validAll = false;
        out[m.user_id] = 0;
      } else {
        out[m.user_id] = bp;
      }
    }
    const totalBp = Object.values(out).reduce((a, b) => a + b, 0);
    return { map: out, totalBp, validAll };
  }, [members, percentInputs]);

  const percentShares = useMemo(() => {
    if (!amountValid || amountPaise === null || percentBpMap.totalBp !== 10000) return {};
    return splitPercent(amountPaise, percentBpMap.map);
  }, [amountValid, amountPaise, percentBpMap]);

  const splitValid = useMemo(() => {
    if (!amountValid) return false;
    if (splitType === 'equal') return selectedIds.length > 0;
    if (splitType === 'exact') return Boolean(exactCheck?.ok);
    if (splitType === 'items') return itemsComputed.ok;
    return percentBpMap.validAll && percentBpMap.totalBp === 10000;
  }, [amountValid, splitType, selectedIds.length, exactCheck, itemsComputed.ok, percentBpMap]);

  const canSave = titleValid && amountValid && dateValid && splitValid && Boolean(paidBy);

  function toggleEqualMember(uid: string) {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  }

  function addDraftItem() {
    setItems((prev) => [
      ...prev,
      { id: newRequestId(), name: '', amountText: '', userIds: [] },
    ]);
  }

  function toggleItemMember(itemId: string, uid: string) {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              userIds: it.userIds.includes(uid)
                ? it.userIds.filter((x) => x !== uid)
                : [...it.userIds, uid],
            }
          : it
      )
    );
  }

  async function handleSave() {
    if (!canSave || amountPaise === null || saving) return;
    setSubmitError(null);

    let shares: ShareInput[] = [];
    if (splitType === 'equal') {
      shares = Object.entries(equalShares).map(([user_id, share_paise]) => ({
        user_id,
        share_paise,
      }));
    } else if (splitType === 'exact') {
      shares = Object.entries(exactSharesMap)
        .filter(([, v]) => v > 0)
        .map(([user_id, share_paise]) => ({ user_id, share_paise }));
    } else if (splitType === 'items') {
      if (!itemsComputed.ok) return;
      shares = Object.entries(itemsComputed.shares)
        .filter(([, v]) => v > 0)
        .map(([user_id, share_paise]) => ({ user_id, share_paise }));
    } else {
      shares = Object.entries(percentShares)
        .filter(([uid]) => (percentBpMap.map[uid] ?? 0) > 0)
        .map(([user_id, share_paise]) => ({
          user_id,
          share_paise,
          percent_bp: percentBpMap.map[user_id],
        }));
    }

    try {
      if (isEdit) {
        await updateExpense.mutateAsync({
          title: trimmedTitle,
          amount_paise: amountPaise,
          paid_by: paidBy,
          split_type: splitType,
          shares,
          category,
          spent_on: spentOn,
          note: note.trim() ? note.trim() : null,
          items: splitType === 'items' && itemsComputed.ok ? itemsComputed.parsedItems : null,
          items_extra_paise:
            splitType === 'items' && itemsComputed.ok ? itemsComputed.extraPaise : 0,
        });
      } else {
        await createExpense.mutateAsync({
          title: trimmedTitle,
          amount_paise: amountPaise,
          paid_by: paidBy,
          split_type: splitType,
          shares,
          category,
          spent_on: spentOn,
          note: note.trim() ? note.trim() : null,
          items: splitType === 'items' && itemsComputed.ok ? itemsComputed.parsedItems : null,
          items_extra_paise:
            splitType === 'items' && itemsComputed.ok ? itemsComputed.extraPaise : 0,
          receipt_path: receiptPath,
          client_request_id: requestId,
        });
      }
      router.back();
    } catch (e) {
      const feat = proFeatureFromError(e);
      if (feat) {
        setUpsellFeature(feat);
        return;
      }
      setSubmitError(dbErrorText(e));
    }
  }

  if (!ready || peopleLoading || (isEdit && existingLoading)) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </SafeAreaView>
    );
  }

  const payerName =
    paidBy === userId
      ? 'You'
      : members.find((m) => m.user_id === paidBy)?.display_name ?? 'Select';

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.wrapper}>
          <View style={styles.header}>
            <Pressable style={styles.backBtn} onPress={() => router.back()}>
              <Text style={styles.backText}>Cancel</Text>
            </Pressable>
            <Text style={styles.headerTitle}>{isEdit ? 'Edit bill' : 'Add bill'}</Text>
          </View>

          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {!isEdit ? (
              <View style={styles.card}>
                <Pressable
                  style={styles.pickerRow}
                  onPress={() => {
                    if (!isPro) {
                      setUpsellFeature('receipt_scan');
                      return;
                    }
                    if (!scanning) setScanSourceOpen(true);
                  }}
                  disabled={scanning}
                >
                  <Text style={styles.pickerValue}>
                    {scanning ? 'Reading your receipt…' : 'Scan receipt'}
                  </Text>
                  {scanning ? (
                    <ActivityIndicator color={c.primary} />
                  ) : (
                    <Text style={styles.pickerAction}>{isPro ? 'Camera / Photo' : 'Pro'}</Text>
                  )}
                </Pressable>
                {scanError ? <Text style={styles.errorText}>{scanError}</Text> : null}
                {scanResult ? (
                  <View style={{ gap: 6, marginTop: 4 }}>
                    {scanResult.warnings.includes('totals_differ') ? (
                      <Text style={styles.errorText}>Totals don't match. Check the items.</Text>
                    ) : null}
                    {scanResult.items.map((it, idx) => (
                      <View
                        key={`${it.name}-${idx}`}
                        style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}
                      >
                        <Text style={{ flex: 1, color: c.text, fontSize: 13 }} numberOfLines={1}>
                          {it.qty !== 1 ? `${it.qty} × ` : ''}
                          {it.name}
                        </Text>
                        <Text style={{ color: c.textMuted, fontSize: 13 }}>
                          {formatINR(it.amount_paise)}
                        </Text>
                      </View>
                    ))}
                    {scanResult.extra_paise !== 0 ? (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ color: c.textMuted, fontSize: 13 }}>
                          Tax / service / discount
                        </Text>
                        <Text style={{ color: c.textMuted, fontSize: 13 }}>
                          {formatINR(scanResult.extra_paise)}
                        </Text>
                      </View>
                    ) : null}
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 4,
                        borderTopWidth: 1,
                        borderTopColor: c.border,
                      }}
                    >
                      <Text style={{ color: c.text, fontWeight: '600', fontSize: 13 }}>
                        Scanned total
                      </Text>
                      <Text style={{ color: c.text, fontWeight: '600', fontSize: 13 }}>
                        {formatINR(scanResult.total_paise)}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.amountCard}>
              <Text style={styles.label}>Amount</Text>
              <View style={styles.amountRow}>
                <Text style={styles.rupeePrefix}>₹</Text>
                <TextInput
                  style={styles.amountInput}
                  value={
                    splitType === 'items'
                      ? itemsComputed.ok
                        ? toUpiAmount(itemsComputed.total).replace(/\.00$/, '')
                        : '0'
                      : amountText
                  }
                  onChangeText={(t) => {
                    if (splitType === 'items') return;
                    setAmountText(t);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="0"
                  placeholderTextColor={c.textFaint}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  editable={!createExpense.isPending && splitType !== 'items'}
                />
              </View>
              {amountError ? (
                <Text style={styles.errorText}>{amountError}</Text>
              ) : null}
            </View>

            <View style={styles.card}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>What was it for?</Text>
                <TextInput
                  style={styles.input}
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    if (!categoryManual) {
                      const guessed = guessCategory(t);
                      if (guessed) setCategory(guessed);
                    }
                  }}
                  placeholder="Dinner at Thalassa"
                  placeholderTextColor={c.textFaint}
                  maxLength={80}
                  editable={!createExpense.isPending}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Paid by</Text>
                <Pressable style={styles.pickerRow} onPress={() => setPayerSheetOpen(true)}>
                  <Text style={styles.pickerValue}>{payerName}</Text>
                  <Text style={styles.pickerAction}>Change</Text>
                </Pressable>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipsRow}>
                    {CATEGORIES.map((cat) => {
                      const selected = category === cat.key;
                      return (
                        <Pressable
                          key={cat.key}
                          style={[styles.chip, selected && styles.chipSelected]}
                          onPress={() => {
                            setCategory(cat.key);
                            setCategoryManual(true);
                          }}
                        >
                          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                            {cat.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Date</Text>
                <View style={styles.chipsRow}>
                  <Pressable
                    style={[styles.chip, spentOn === todayStr && styles.chipSelected]}
                    onPress={() => setSpentOn(todayStr)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        spentOn === todayStr && styles.chipTextSelected,
                      ]}
                    >
                      Today
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.chip, spentOn === todayIST(-1) && styles.chipSelected]}
                    onPress={() => setSpentOn(todayIST(-1))}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        spentOn === todayIST(-1) && styles.chipTextSelected,
                      ]}
                    >
                      Yesterday
                    </Text>
                  </Pressable>
                </View>
                <TextInput
                  style={styles.input}
                  value={spentOn}
                  onChangeText={setSpentOn}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={c.textFaint}
                  maxLength={10}
                />
                {!dateValid ? (
                  <Text style={styles.errorText}>Use YYYY-MM-DD, not in the future.</Text>
                ) : null}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.label}>Split</Text>
              <View style={styles.segmented}>
                {(['equal', 'exact', 'percent', 'items'] as SplitTab[]).map((tab) => {
                  const active = splitType === tab;
                  const label =
                    tab === 'equal'
                      ? 'Equal'
                      : tab === 'exact'
                      ? 'Exact'
                      : tab === 'percent'
                      ? 'Percent'
                      : isPro
                      ? 'Items'
                      : 'Items 🔒';
                  return (
                    <Pressable
                      key={tab}
                      style={[styles.segment, active && styles.segmentActive]}
                      onPress={() => {
                        if (tab === 'items' && !isPro) {
                          setUpsellFeature('item_split');
                          return;
                        }
                        if (tab === 'items' && items.length === 0) {
                          addDraftItem();
                        }
                        setSplitType(tab);
                      }}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {splitType === 'equal' ? (
                <View>
                  {members.map((m) => {
                    const checked = selectedIds.includes(m.user_id);
                    const share = equalShares[m.user_id] ?? 0;
                    const isMe = m.user_id === userId;
                    return (
                      <Pressable
                        key={m.user_id}
                        style={styles.personRow}
                        onPress={() => toggleEqualMember(m.user_id)}
                      >
                        <View style={styles.personLeft}>
                          <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                            {checked ? <Text style={styles.checkmark}>✓</Text> : null}
                          </View>
                          <View>
                            <Text style={styles.personName}>
                              {m.display_name}
                              {isMe ? ' (You)' : ''}
                            </Text>
                            {isMe && checked && amountValid ? (
                              <Text style={styles.personMine}>Your share</Text>
                            ) : null}
                          </View>
                        </View>
                        <Text style={styles.shareAmount}>
                          {checked && amountValid ? formatINR(share) : '—'}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {selectedIds.length === 0 ? (
                    <Text style={styles.errorText}>Pick at least one person</Text>
                  ) : null}
                </View>
              ) : null}

              {splitType === 'exact' ? (
                <View>
                  {members.map((m) => {
                    const isMe = m.user_id === userId;
                    return (
                      <View key={m.user_id} style={styles.personRow}>
                        <View style={styles.personLeft}>
                          <View>
                            <Text style={styles.personName}>
                              {m.display_name}
                              {isMe ? ' (You)' : ''}
                            </Text>
                            {isMe ? <Text style={styles.personMine}>Your share</Text> : null}
                          </View>
                        </View>
                        <TextInput
                          style={styles.smallInput}
                          value={exactInputs[m.user_id] ?? ''}
                          onChangeText={(t) =>
                            setExactInputs((prev) => ({ ...prev, [m.user_id]: t }))
                          }
                          placeholder="0"
                          placeholderTextColor={c.textFaint}
                          keyboardType="decimal-pad"
                          inputMode="decimal"
                        />
                      </View>
                    );
                  })}
                  {exactCheck ? (
                    <Text
                      style={exactCheck.ok ? styles.splitStatusOk : styles.splitStatusWarn}
                    >
                      {exactCheck.ok
                        ? 'Adds up'
                        : exactCheck.leftPaise > 0
                        ? `${formatINR(exactCheck.leftPaise)} left to assign`
                        : `${formatINR(-exactCheck.leftPaise)} too much`}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {splitType === 'percent' ? (
                <View>
                  {members.map((m) => {
                    const isMe = m.user_id === userId;
                    const rupeeShare = percentShares[m.user_id];
                    return (
                      <View key={m.user_id} style={styles.personRow}>
                        <View style={styles.personLeft}>
                          <View>
                            <Text style={styles.personName}>
                              {m.display_name}
                              {isMe ? ' (You)' : ''}
                            </Text>
                            {rupeeShare !== undefined ? (
                              <Text style={isMe ? styles.personMine : styles.helper}>
                                {isMe ? 'Your share: ' : ''}
                                {formatINR(rupeeShare)}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                        <TextInput
                          style={styles.smallInput}
                          value={percentInputs[m.user_id] ?? ''}
                          onChangeText={(t) =>
                            setPercentInputs((prev) => ({ ...prev, [m.user_id]: t }))
                          }
                          placeholder="0%"
                          placeholderTextColor={c.textFaint}
                          keyboardType="decimal-pad"
                          inputMode="decimal"
                        />
                      </View>
                    );
                  })}
                  <Text
                    style={
                      percentBpMap.validAll && percentBpMap.totalBp === 10000
                        ? styles.splitStatusOk
                        : styles.splitStatusWarn
                    }
                  >
                    {!percentBpMap.validAll
                      ? 'Enter percentages up to 2 decimals.'
                      : percentBpMap.totalBp === 10000
                      ? '100% — adds up'
                      : percentBpMap.totalBp < 10000
                      ? `${((10000 - percentBpMap.totalBp) / 100).toFixed(2)}% left`
                      : `${((percentBpMap.totalBp - 10000) / 100).toFixed(2)}% too much`}
                  </Text>
                </View>
              ) : null}

              {splitType === 'items' ? (
                <View style={{ gap: 12 }}>
                  {items.map((it, idx) => (
                    <View
                      key={it.id}
                      style={{
                        borderWidth: 1,
                        borderColor: c.border,
                        borderRadius: 10,
                        padding: 10,
                        gap: 8,
                        backgroundColor: c.surfaceAlt,
                      }}
                    >
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={it.name}
                          onChangeText={(t) =>
                            setItems((prev) =>
                              prev.map((row) => (row.id === it.id ? { ...row, name: t } : row))
                            )
                          }
                          placeholder={`Item ${idx + 1}`}
                          placeholderTextColor={c.textFaint}
                          maxLength={80}
                        />
                        <TextInput
                          style={styles.smallInput}
                          value={it.amountText}
                          onChangeText={(t) =>
                            setItems((prev) =>
                              prev.map((row) =>
                                row.id === it.id ? { ...row, amountText: t } : row
                              )
                            )
                          }
                          placeholder="₹0"
                          placeholderTextColor={c.textFaint}
                          keyboardType="decimal-pad"
                          inputMode="decimal"
                        />
                      </View>

                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {members.map((m) => {
                          const picked = it.userIds.includes(m.user_id);
                          return (
                            <Pressable
                              key={m.user_id}
                              style={[styles.chip, picked && styles.chipSelected]}
                              onPress={() => toggleItemMember(it.id, m.user_id)}
                            >
                              <Text style={[styles.chipText, picked && styles.chipTextSelected]}>
                                {m.display_name}
                                {m.user_id === userId ? ' (You)' : ''}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      {items.length > 1 ? (
                        <Pressable
                          onPress={() =>
                            setItems((prev) => prev.filter((row) => row.id !== it.id))
                          }
                        >
                          <Text style={{ fontSize: 13, color: c.danger }}>Remove item</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}

                  <Pressable
                    style={[styles.pickerRow, { justifyContent: 'center' }]}
                    onPress={addDraftItem}
                  >
                    <Text style={styles.pickerAction}>+ Add item</Text>
                  </Pressable>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>Tax, service or discount (optional)</Text>
                    <TextInput
                      style={styles.input}
                      value={extraText}
                      onChangeText={setExtraText}
                      placeholder="0 (or -50 for discount)"
                      placeholderTextColor={c.textFaint}
                      keyboardType="numbers-and-punctuation"
                    />
                  </View>

                  {!itemsComputed.ok ? (
                    <Text style={styles.splitStatusWarn}>{itemsComputed.error}</Text>
                  ) : (
                    <View style={{ gap: 4 }}>
                      <Text style={styles.splitStatusOk}>
                        Total: {formatINR(itemsComputed.total)}
                      </Text>
                      {members.map((m) => {
                        const share = itemsComputed.shares[m.user_id] ?? 0;
                        if (share === 0) return null;
                        return (
                          <View
                            key={m.user_id}
                            style={{ flexDirection: 'row', justifyContent: 'space-between' }}
                          >
                            <Text style={styles.helper}>
                              {m.display_name}
                              {m.user_id === userId ? ' (You)' : ''}
                            </Text>
                            <Text style={styles.helper}>{formatINR(share)}</Text>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              ) : null}
            </View>

            <View style={styles.card}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Note (optional)</Text>
                <TextInput
                  style={styles.noteInput}
                  value={note}
                  onChangeText={setNote}
                  placeholder="Anything to remember"
                  placeholderTextColor={c.textFaint}
                  multiline
                  maxLength={500}
                />
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            {submitError ? (
              <Text style={styles.errorText}>{submitError}</Text>
            ) : !canSave ? (
              <Text style={styles.helper}>
                Enter an amount, title, and a valid split to save.
              </Text>
            ) : null}
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
                (!canSave || saving) && styles.disabled,
              ]}
              onPress={() => void handleSave()}
              disabled={!canSave || saving}
              accessibilityRole="button"
              accessibilityLabel="Save bill"
            >
              {saving ? (
                <ActivityIndicator color={c.onPrimary} />
              ) : (
                <Text style={styles.primaryButtonText}>Save bill</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={payerSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPayerSheetOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setPayerSheetOpen(false)}
          />
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Who paid?</Text>
            {members.map((m) => {
              const active = m.user_id === paidBy;
              return (
                <Pressable
                  key={m.user_id}
                  style={[styles.modalRow, active && styles.modalRowActive]}
                  onPress={() => {
                    setPaidBy(m.user_id);
                    setPayerSheetOpen(false);
                  }}
                >
                  <Text style={styles.personName}>
                    {m.display_name}
                    {m.user_id === userId ? ' (You)' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>

      <Modal
        visible={scanSourceOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setScanSourceOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setScanSourceOpen(false)}
          />
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Scan receipt</Text>
            <Pressable style={styles.modalRow} onPress={() => void pickAndScan('camera')}>
              <Text style={styles.personName}>Take photo</Text>
            </Pressable>
            <Pressable style={styles.modalRow} onPress={() => void pickAndScan('gallery')}>
              <Text style={styles.personName}>Choose from library</Text>
            </Pressable>
            <Pressable style={styles.modalRow} onPress={() => setScanSourceOpen(false)}>
              <Text style={[styles.personName, { color: c.textMuted }]}>Cancel</Text>
            </Pressable>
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
