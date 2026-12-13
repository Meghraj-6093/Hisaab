import { useAuth } from '@clerk/expo';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Bed,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronRight,
  Home,
  PartyPopper,
  Plus,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Users,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { useCallback, useMemo, useState, type ComponentType, type SetStateAction } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import {
  AmountDisplay,
  AmountPad,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  TextField,
} from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { evaluateAmount } from '@/lib/calc';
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
import { useTheme } from '@/styles/theme';
import type { Expense, ExpenseCategory, RoomPerson } from '@/types/db';

type IconComponent = ComponentType<{ size?: number; strokeWidth?: number; color?: string }>;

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

type Participant = RoomPerson & {
  isFormer: boolean;
};

const CATEGORIES: { key: ExpenseCategory; label: string; Icon: IconComponent }[] = [
  { key: 'food', label: 'Food', Icon: Utensils },
  { key: 'travel', label: 'Travel', Icon: Car },
  { key: 'stay', label: 'Stay', Icon: Bed },
  { key: 'rent', label: 'Rent', Icon: Home },
  { key: 'utilities', label: 'Bills & utilities', Icon: Zap },
  { key: 'groceries', label: 'Groceries', Icon: ShoppingBasket },
  { key: 'shopping', label: 'Shopping', Icon: ShoppingBag },
  { key: 'fun', label: 'Fun', Icon: PartyPopper },
  { key: 'other', label: 'Other', Icon: Tag },
];

const CATEGORY_BY_KEY = new Map(CATEGORIES.map((cat) => [cat.key, cat]));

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

function computeItemsSplit(items: DraftItem[], extraText: string) {
  const extraPaise = parseSignedRupeesToPaise(extraText);
  if (extraPaise === null) {
    return {
      ok: false as const,
      error: 'Enter a valid tax, service, or discount amount.',
      total: 0,
      shares: {},
      parsedItems: [],
    };
  }
  if (items.length === 0) {
    return {
      ok: false as const,
      error: 'Add at least one item.',
      total: 0,
      shares: {},
      parsedItems: [],
    };
  }
  const parsedItems: { name: string; amount_paise: number; user_ids: string[] }[] = [];
  for (const it of items) {
    const itemName = it.name.trim();
    if (!itemName || itemName.length > 80) {
      return {
        ok: false as const,
        error: 'Every item needs a name.',
        total: 0,
        shares: {},
        parsedItems: [],
      };
    }
    const amt = parseRupeesToPaise(it.amountText);
    if (amt === null || amt <= 0) {
      return {
        ok: false as const,
        error: `Enter an amount for "${itemName}".`,
        total: 0,
        shares: {},
        parsedItems: [],
      };
    }
    if (it.userIds.length === 0) {
      return {
        ok: false as const,
        error: `Pick who shared "${itemName}".`,
        total: 0,
        shares: {},
        parsedItems: [],
      };
    }
    parsedItems.push({ name: itemName, amount_paise: amt, user_ids: it.userIds });
  }
  try {
    const res = splitItems(
      parsedItems.map((i) => ({ name: i.name, amountPaise: i.amount_paise, userIds: i.user_ids })),
      extraPaise
    );
    if (res.total > MAX_BILL_PAISE) {
      return {
        ok: false as const,
        error: 'Total must be ₹10,00,000 or less.',
        total: 0,
        shares: {},
        parsedItems: [],
      };
    }
    return {
      ok: true as const,
      error: null,
      total: res.total,
      shares: res.shares,
      extraPaise,
      parsedItems,
    };
  } catch (e) {
    return {
      ok: false as const,
      error: e instanceof Error ? e.message : 'Check the items.',
      total: 0,
      shares: {},
      parsedItems: [],
    };
  }
}

type FormProps = {
  roomId: string;
  editId: string;
  isEdit: boolean;
  existing: Expense | null;
  people: RoomPerson[];
  userId: string;
  isPro: boolean;
};

function BillForm({
  roomId,
  editId,
  isEdit,
  existing,
  people,
  userId,
  isPro,
}: FormProps) {
  const c = useTheme();
  const styles = useMemo(() => makeBillNewStyles(c), [c]);
  const { getToken } = useAuth();
  const supabase = useSupabase();
  const router = useRouter();

  const createExpense = useCreateExpense(roomId);
  const updateExpense = useUpdateExpense(editId, roomId);
  const saving = createExpense.isPending || updateExpense.isPending;

  const members = useMemo(
    () => people.filter((p) => p.is_member),
    [people]
  );

  // When editing an older bill, include departed members who appear on the bill so edits keep their shares.
  const participants = useMemo<Participant[]>(() => {
    const out: Participant[] = members.map((m) => ({ ...m, isFormer: false }));
    if (!isEdit || !existing) return out;
    const seen = new Set(out.map((p) => p.user_id));
    const needed = new Set<string>([
      existing.paid_by,
      ...(existing.expense_shares ?? []).map((s) => s.user_id),
    ]);
    for (const p of people) {
      if (!seen.has(p.user_id) && needed.has(p.user_id)) {
        seen.add(p.user_id);
        out.push({ ...p, isFormer: true });
      }
    }
    return out;
  }, [members, isEdit, existing, people]);

  const [todayStr] = useState(() => todayIST());
  const [yesterdayStr] = useState(() => todayIST(-1));
  const [requestId] = useState(() => newRequestId());

  const [amountText, setAmountText] = useState(() =>
    isEdit && existing ? toUpiAmount(existing.amount_paise).replace(/\.00$/, '') : ''
  );
  const [title, setTitle] = useState(() => (isEdit && existing ? existing.title : ''));
  const [paidBy, setPaidBy] = useState(() =>
    isEdit && existing ? existing.paid_by : userId || members[0]?.user_id || ''
  );
  const [category, setCategory] = useState<ExpenseCategory>(() =>
    isEdit && existing ? existing.category : 'other'
  );
  const [categoryManual, setCategoryManual] = useState(() => isEdit && Boolean(existing));
  const [spentOn, setSpentOn] = useState(() =>
    isEdit && existing ? existing.spent_on : todayStr
  );
  const [note, setNote] = useState(() => (isEdit && existing ? existing.note ?? '' : ''));
  const [splitType, setSplitType] = useState<SplitTab>(() =>
    isEdit && existing ? existing.split_type : 'equal'
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (isEdit && existing && existing.split_type === 'equal') {
      return (existing.expense_shares ?? [])
        .filter((s) => s.share_paise > 0)
        .map((s) => s.user_id);
    }
    return members.map((m) => m.user_id);
  });

  const [exactInputs, setExactInputs] = useState<Record<string, string>>(() => {
    if (isEdit && existing && existing.split_type === 'exact') {
      const next: Record<string, string> = {};
      for (const s of existing.expense_shares ?? []) {
        next[s.user_id] = toUpiAmount(s.share_paise).replace(/\.00$/, '');
      }
      return next;
    }
    return {};
  });

  const [percentInputs, setPercentInputs] = useState<Record<string, string>>(() => {
    if (isEdit && existing && existing.split_type === 'percent') {
      const next: Record<string, string> = {};
      for (const s of existing.expense_shares ?? []) {
        if (s.percent_bp !== null) {
          next[s.user_id] = String(s.percent_bp / 100);
        }
      }
      return next;
    }
    return {};
  });

  const [items, setItems] = useState<DraftItem[]>(() => {
    if (isEdit && existing && existing.split_type === 'items') {
      return (existing.expense_items ?? []).map((it) => ({
        id: it.id,
        name: it.name,
        amountText: toUpiAmount(it.amount_paise).replace(/\.00$/, ''),
        userIds: (it.expense_item_people ?? []).map((p) => p.user_id),
      }));
    }
    return [];
  });

  const [extraText, setExtraText] = useState(() =>
    isEdit && existing && existing.split_type === 'items'
      ? formatSignedRupees(existing.items_extra_paise ?? 0)
      : ''
  );

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [padOpen, setPadOpen] = useState(() => !isEdit);
  const [payerSheetOpen, setPayerSheetOpen] = useState(false);
  const [categorySheetOpen, setCategorySheetOpen] = useState(false);
  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [splitSheetOpen, setSplitSheetOpen] = useState(false);
  const [scanSourceOpen, setScanSourceOpen] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

  const changeAmount = useCallback((next: SetStateAction<string>) => {
    setAmountText(next);
    setSubmitError(null);
  }, []);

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

  const itemsComputed = useMemo(
    () => computeItemsSplit(items, extraText),
    [items, extraText]
  );

  const amountPaise =
    splitType === 'items'
      ? itemsComputed.ok
        ? itemsComputed.total
        : null
      : evaluateAmount(amountText);
  const amountValid =
    amountPaise !== null && amountPaise >= 1 && amountPaise <= MAX_BILL_PAISE;
  const trimmedTitle = title.trim();
  const titleValid = trimmedTitle.length >= 1 && trimmedTitle.length <= 80;
  const dateValid = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn) || spentOn > todayStr) return false;
    const [y, m, d] = spentOn.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, [spentOn, todayStr]);

  const amountError =
    splitType === 'items'
      ? itemsComputed.ok
        ? null
        : itemsComputed.error
      : amountPaise !== null && amountPaise > MAX_BILL_PAISE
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
    for (const p of participants) {
      const paise = parseRupeesToPaise(exactInputs[p.user_id] ?? '');
      out[p.user_id] = paise ?? 0;
    }
    return out;
  }, [participants, exactInputs]);

  const exactCheck = useMemo(() => {
    if (!amountValid || amountPaise === null) return null;
    return checkExact(amountPaise, exactSharesMap);
  }, [amountValid, amountPaise, exactSharesMap]);

  const percentBpMap = useMemo(() => {
    const out: Record<string, number> = {};
    let validAll = true;
    for (const p of participants) {
      const bp = parsePercentToBp(percentInputs[p.user_id] ?? '');
      if (bp === null) {
        validAll = false;
        out[p.user_id] = 0;
      } else {
        out[p.user_id] = bp;
      }
    }
    const totalBp = Object.values(out).reduce((a, b) => a + b, 0);
    return { map: out, totalBp, validAll };
  }, [participants, percentInputs]);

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

  const payerPerson = participants.find((p) => p.user_id === paidBy);
  const payerName =
    paidBy === userId ? 'You' : payerPerson?.display_name ?? 'Select payer';

  const catMeta = CATEGORY_BY_KEY.get(category) ?? CATEGORIES[CATEGORIES.length - 1];
  const CatIcon = catMeta.Icon;

  const dateDisplay = !dateValid
    ? 'Invalid date'
    : spentOn === todayStr
    ? 'Today'
    : spentOn === yesterdayStr
    ? 'Yesterday'
    : spentOn;

  let splitSummary = '';
  if (splitType === 'equal') {
    splitSummary =
      selectedIds.length === 0
        ? 'Pick people'
        : `Equal · ${selectedIds.length} ${selectedIds.length === 1 ? 'person' : 'people'}`;
  } else if (splitType === 'exact') {
    if (!exactCheck) splitSummary = 'Exact · Enter amount first';
    else if (exactCheck.ok) splitSummary = 'Exact · Adds up';
    else if (exactCheck.leftPaise > 0) splitSummary = `Exact · ${formatINR(exactCheck.leftPaise)} left`;
    else splitSummary = `Exact · ${formatINR(-exactCheck.leftPaise)} over`;
  } else if (splitType === 'percent') {
    if (!percentBpMap.validAll) splitSummary = 'Percent · Fix values';
    else if (percentBpMap.totalBp === 10000) splitSummary = 'Percent · 100%';
    else if (percentBpMap.totalBp < 10000) {
      splitSummary = `Percent · ${((10000 - percentBpMap.totalBp) / 100).toFixed(2)}% left`;
    } else {
      splitSummary = `Percent · ${((percentBpMap.totalBp - 10000) / 100).toFixed(2)}% over`;
    }
  } else {
    splitSummary = itemsComputed.ok
      ? `Items · ${items.length} ${items.length === 1 ? 'item' : 'items'}`
      : 'Items · Needs details';
  }

  let saveButtonLabel = isEdit ? 'Save changes' : 'Save bill';
  if (!amountValid) {
    saveButtonLabel =
      splitType === 'items'
        ? 'Finish items to save'
        : amountPaise !== null && amountPaise > MAX_BILL_PAISE
        ? 'Amount over ₹10,00,000'
        : 'Enter an amount to save';
  } else if (!titleValid) {
    saveButtonLabel = 'Add a title to save';
  } else if (!dateValid) {
    saveButtonLabel = 'Fix date to save';
  } else if (!paidBy) {
    saveButtonLabel = 'Pick who paid to save';
  } else if (!splitValid) {
    if (splitType === 'equal') {
      saveButtonLabel = 'Pick people in Split';
    } else if (splitType === 'exact' && exactCheck && !exactCheck.ok) {
      saveButtonLabel =
        exactCheck.leftPaise > 0
          ? `${formatINR(exactCheck.leftPaise)} left in Split`
          : `${formatINR(-exactCheck.leftPaise)} over in Split`;
    } else if (splitType === 'percent') {
      saveButtonLabel = !percentBpMap.validAll
        ? 'Fix split percentages'
        : percentBpMap.totalBp < 10000
        ? `${((10000 - percentBpMap.totalBp) / 100).toFixed(2)}% left in Split`
        : `${((percentBpMap.totalBp - 10000) / 100).toFixed(2)}% over in Split`;
    } else {
      saveButtonLabel = 'Finish items to save';
    }
  }

  const displayedAmount =
    splitType === 'items'
      ? itemsComputed.ok
        ? toUpiAmount(itemsComputed.total).replace(/\.00$/, '')
        : '0'
      : amountText;
  const showPad = padOpen && splitType !== 'items';
  const sheetOpen =
    payerSheetOpen || categorySheetOpen || dateSheetOpen || splitSheetOpen || scanSourceOpen;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScreenHeader
          title={isEdit ? 'Edit bill' : 'Add bill'}
          backLabel="Cancel"
        />

        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <ScrollView
              contentContainerStyle={styles.scroll}
              keyboardShouldPersistTaps="handled"
            >
              {/* 1. Large amount first, typed on the number pad below */}
              <View style={styles.amountBlock}>
                <Text style={styles.amountLabel}>Amount</Text>
                <AmountDisplay
                  expression={displayedAmount}
                  label="Bill amount"
                  onPress={
                    splitType === 'items'
                      ? undefined
                      : () => {
                          Keyboard.dismiss();
                          setPadOpen(true);
                        }
                  }
                />
                {splitType === 'items' ? (
                  <Text style={styles.amountHint}>Calculated from items split</Text>
                ) : null}
                {amountError ? (
                  <Text style={styles.errorText}>{amountError}</Text>
                ) : null}
              </View>

              {/* 2. Title */}
              <Card>
                <TextField
                  label="Title"
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    if (!categoryManual) {
                      const guessed = guessCategory(t);
                      if (guessed) setCategory(guessed);
                    }
                  }}
                  placeholder="Dinner at Thalassa"
                  onFocus={() => setPadOpen(false)}
                  maxLength={80}
                  editable={!saving}
                />
              </Card>

              {/* 3. Four compact rows: Paid by, Category, Date, Split (each opens a sheet) */}
              <Card style={styles.rowsCard}>
                <Pressable
                  style={({ pressed }) => [
                    styles.compactRow,
                    styles.compactRowBorder,
                    pressed && { backgroundColor: c.surfaceAlt },
                    Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                  ]}
                  onPress={() => setPayerSheetOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Paid by ${payerName}`}
                >
                  <View style={styles.compactLeft}>
                    <Wallet size={20} strokeWidth={2} color={c.textMuted} />
                    <Text style={styles.compactLabel}>Paid by</Text>
                  </View>
                  <View style={styles.compactRight}>
                    <Text style={styles.compactValue} numberOfLines={1}>
                      {payerName}
                    </Text>
                    <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                  </View>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.compactRow,
                    styles.compactRowBorder,
                    pressed && { backgroundColor: c.surfaceAlt },
                    Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                  ]}
                  onPress={() => setCategorySheetOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Category ${catMeta.label}`}
                >
                  <View style={styles.compactLeft}>
                    <CatIcon size={20} strokeWidth={2} color={c.textMuted} />
                    <Text style={styles.compactLabel}>Category</Text>
                  </View>
                  <View style={styles.compactRight}>
                    <Text style={styles.compactValue} numberOfLines={1}>
                      {catMeta.label}
                    </Text>
                    <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                  </View>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.compactRow,
                    styles.compactRowBorder,
                    pressed && { backgroundColor: c.surfaceAlt },
                    Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                  ]}
                  onPress={() => setDateSheetOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Date ${dateDisplay}`}
                >
                  <View style={styles.compactLeft}>
                    <Calendar size={20} strokeWidth={2} color={c.textMuted} />
                    <Text style={styles.compactLabel}>Date</Text>
                  </View>
                  <View style={styles.compactRight}>
                    <Text
                      style={[
                        styles.compactValue,
                        !dateValid && { color: c.danger },
                      ]}
                      numberOfLines={1}
                    >
                      {dateDisplay}
                    </Text>
                    <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                  </View>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.compactRow,
                    pressed && { backgroundColor: c.surfaceAlt },
                    Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                  ]}
                  onPress={() => setSplitSheetOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Split ${splitSummary}`}
                >
                  <View style={styles.compactLeft}>
                    <Users size={20} strokeWidth={2} color={c.textMuted} />
                    <Text style={styles.compactLabel}>Split</Text>
                  </View>
                  <View style={styles.compactRight}>
                    <Text
                      style={[
                        styles.compactValue,
                        amountValid && !splitValid && { color: c.warning },
                      ]}
                      numberOfLines={1}
                    >
                      {splitSummary}
                    </Text>
                    <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                  </View>
                </Pressable>
              </Card>

              {/* 4. Optional receipt scan + Note */}
              {!isEdit ? (
                <Card>
                  <Pressable
                    style={({ pressed }) => [
                      styles.compactRow,
                      { paddingHorizontal: 0, paddingVertical: 0, minHeight: 40 },
                      pressed && { opacity: 0.8 },
                      Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                    ]}
                    onPress={() => {
                      if (!isPro) {
                        setUpsellFeature('receipt_scan');
                        return;
                      }
                      if (!scanning) setScanSourceOpen(true);
                    }}
                    disabled={scanning}
                    accessibilityRole="button"
                    accessibilityLabel="Scan receipt"
                  >
                    <View style={styles.compactLeft}>
                      <Camera size={20} strokeWidth={2} color={c.textMuted} />
                      <Text style={[styles.compactValue, { textAlign: 'left' }]}>
                        {scanning ? 'Reading your receipt…' : 'Scan receipt'}
                      </Text>
                    </View>
                    <View style={styles.compactRight}>
                      {scanning ? (
                        <ActivityIndicator color={c.primary} />
                      ) : (
                        <>
                          {!isPro ? (
                            <Text style={styles.scanMetaPill}>Pro</Text>
                          ) : (
                            <Text style={styles.helper}>Camera / Photo</Text>
                          )}
                          <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                        </>
                      )}
                    </View>
                  </Pressable>

                  {scanError ? <Text style={styles.errorText}>{scanError}</Text> : null}

                  {scanResult ? (
                    <View style={styles.scanSummaryBox}>
                      {scanResult.warnings.includes('totals_differ') ? (
                        <Text style={styles.errorText}>
                          Totals differ. Open Split above to double check the items.
                        </Text>
                      ) : null}
                      {scanResult.items.map((it, idx) => (
                        <View key={`${it.name}-${idx}`} style={styles.scanLine}>
                          <Text style={styles.scanLineText} numberOfLines={1}>
                            {it.qty !== 1 ? `${it.qty} × ` : ''}
                            {it.name}
                          </Text>
                          <Text style={styles.scanLineAmt}>
                            {formatINR(it.amount_paise)}
                          </Text>
                        </View>
                      ))}
                      {scanResult.extra_paise !== 0 ? (
                        <View style={styles.scanLine}>
                          <Text style={styles.helper}>Tax / service / discount</Text>
                          <Text style={styles.scanLineAmt}>
                            {formatINR(scanResult.extra_paise)}
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.scanTotalRow}>
                        <Text style={styles.scanTotalLabel}>Scanned total</Text>
                        <Text style={styles.scanLineAmt}>
                          {formatINR(scanResult.total_paise)}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </Card>
              ) : null}

              <Card>
                <TextField
                  label="Note (optional)"
                  value={note}
                  onChangeText={setNote}
                  placeholder="Anything to remember"
                  onFocus={() => setPadOpen(false)}
                  multiline
                  maxLength={500}
                />
              </Card>
            </ScrollView>
          </View>

          <View style={styles.footerOuter}>
            <View style={styles.footer}>
              {submitError ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {submitError}
                </Text>
              ) : null}
              {showPad ? <AmountPad onChange={changeAmount} disabled={saving || sheetOpen} /> : null}
              <Button
                label={saveButtonLabel}
                variant="primary"
                onPress={() => void handleSave()}
                disabled={!canSave || saving}
                loading={saving}
                fullWidth
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Paid by sheet */}
      <BottomSheet
        open={payerSheetOpen}
        onClose={() => setPayerSheetOpen(false)}
        title="Who paid?"
        scrollable
      >
        <View style={styles.sheetList}>
          {participants.map((p) => {
            const active = p.user_id === paidBy;
            return (
              <Pressable
                key={p.user_id}
                style={({ pressed }) => [
                  styles.sheetRow,
                  active && styles.sheetRowActive,
                  pressed && !active && { backgroundColor: c.surfaceAlt },
                  Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                ]}
                onPress={() => {
                  setPaidBy(p.user_id);
                  setPayerSheetOpen(false);
                }}
              >
                <View style={styles.sheetRowLeft}>
                  <Text style={styles.sheetRowTitle} numberOfLines={2}>
                    {p.display_name}
                    {p.user_id === userId ? ' (You)' : ''}
                    {p.isFormer ? ' · Left room' : ''}
                  </Text>
                </View>
                {active ? <Check size={20} strokeWidth={2} color={c.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      {/* Category sheet */}
      <BottomSheet
        open={categorySheetOpen}
        onClose={() => setCategorySheetOpen(false)}
        title="Category"
        scrollable
      >
        <View style={styles.sheetList}>
          {CATEGORIES.map((cat) => {
            const active = cat.key === category;
            const RowIcon = cat.Icon;
            return (
              <Pressable
                key={cat.key}
                style={({ pressed }) => [
                  styles.sheetRow,
                  active && styles.sheetRowActive,
                  pressed && !active && { backgroundColor: c.surfaceAlt },
                  Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                ]}
                onPress={() => {
                  setCategory(cat.key);
                  setCategoryManual(true);
                  setCategorySheetOpen(false);
                }}
              >
                <View style={styles.sheetRowLeft}>
                  <RowIcon
                    size={20}
                    strokeWidth={2}
                    color={active ? c.primary : c.textMuted}
                  />
                  <Text style={styles.sheetRowTitle}>{cat.label}</Text>
                </View>
                {active ? <Check size={20} strokeWidth={2} color={c.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      {/* Date sheet */}
      <BottomSheet
        open={dateSheetOpen}
        onClose={() => setDateSheetOpen(false)}
        title="Date"
      >
        <View style={styles.chipsRow}>
          <Chip
            label="Today"
            selected={spentOn === todayStr}
            onPress={() => {
              setSpentOn(todayStr);
              setDateSheetOpen(false);
            }}
          />
          <Chip
            label="Yesterday"
            selected={spentOn === yesterdayStr}
            onPress={() => {
              setSpentOn(yesterdayStr);
              setDateSheetOpen(false);
            }}
          />
        </View>
        <TextField
          label="Or enter date (YYYY-MM-DD)"
          value={spentOn}
          onChangeText={setSpentOn}
          placeholder="YYYY-MM-DD"
          maxLength={10}
          error={!dateValid ? 'Use YYYY-MM-DD, not in the future.' : undefined}
        />
        <Button label="Done" onPress={() => setDateSheetOpen(false)} fullWidth />
      </BottomSheet>

      {/* Split sheet */}
      <BottomSheet
        open={splitSheetOpen}
        onClose={() => setSplitSheetOpen(false)}
        title="Split bill"
        scrollable
      >
        <SegmentedControl<SplitTab>
          options={[
            { value: 'equal', label: 'Equal' },
            { value: 'exact', label: 'Exact' },
            { value: 'percent', label: 'Percent' },
            { value: 'items', label: 'Items', locked: !isPro },
          ]}
          value={splitType}
          onChange={(tab) => {
            if (tab === 'items' && !isPro) {
              setSplitSheetOpen(false);
              setUpsellFeature('item_split');
              return;
            }
            if (tab === 'items' && items.length === 0) {
              addDraftItem();
            }
            setSplitType(tab);
          }}
        />

        {splitType === 'equal' ? (
          <View>
            {participants.map((p) => {
              const checked = selectedIds.includes(p.user_id);
              const share = equalShares[p.user_id] ?? 0;
              const isMe = p.user_id === userId;
              return (
                <Pressable
                  key={p.user_id}
                  style={styles.personRow}
                  onPress={() => toggleEqualMember(p.user_id)}
                >
                  <View style={styles.personLeft}>
                    <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                      {checked ? <Check size={16} strokeWidth={2.5} color={c.onPrimary} /> : null}
                    </View>
                    <View style={styles.personCol}>
                      <Text style={styles.personName} numberOfLines={2}>
                        {p.display_name}
                        {isMe ? ' (You)' : ''}
                        {p.isFormer ? ' · Left room' : ''}
                      </Text>
                      {isMe && checked && amountValid ? (
                        <Text style={styles.personSub}>Your share</Text>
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
            {participants.map((p) => {
              const isMe = p.user_id === userId;
              return (
                <View key={p.user_id} style={styles.personRow}>
                  <View style={styles.personLeft}>
                    <View style={styles.personCol}>
                      <Text style={styles.personName} numberOfLines={2}>
                        {p.display_name}
                        {isMe ? ' (You)' : ''}
                        {p.isFormer ? ' · Left room' : ''}
                      </Text>
                      {isMe ? <Text style={styles.personSub}>Your share</Text> : null}
                    </View>
                  </View>
                  <TextInput
                    style={styles.smallInput}
                    value={exactInputs[p.user_id] ?? ''}
                    onChangeText={(t) =>
                      setExactInputs((prev) => ({ ...prev, [p.user_id]: t }))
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
              <Text style={exactCheck.ok ? styles.splitStatusOk : styles.splitStatusWarn}>
                {exactCheck.ok
                  ? 'Adds up'
                  : exactCheck.leftPaise > 0
                  ? `${formatINR(exactCheck.leftPaise)} left to assign`
                  : `${formatINR(-exactCheck.leftPaise)} too much`}
              </Text>
            ) : (
              <Text style={styles.helper}>Enter bill amount first to check totals.</Text>
            )}
          </View>
        ) : null}

        {splitType === 'percent' ? (
          <View>
            {participants.map((p) => {
              const isMe = p.user_id === userId;
              const rupeeShare = percentShares[p.user_id];
              return (
                <View key={p.user_id} style={styles.personRow}>
                  <View style={styles.personLeft}>
                    <View style={styles.personCol}>
                      <Text style={styles.personName} numberOfLines={2}>
                        {p.display_name}
                        {isMe ? ' (You)' : ''}
                        {p.isFormer ? ' · Left room' : ''}
                      </Text>
                      {rupeeShare !== undefined ? (
                        <Text style={isMe ? styles.personSub : styles.helper}>
                          {isMe ? 'Your share: ' : ''}
                          {formatINR(rupeeShare)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <TextInput
                    style={styles.smallInput}
                    value={percentInputs[p.user_id] ?? ''}
                    onChangeText={(t) =>
                      setPercentInputs((prev) => ({ ...prev, [p.user_id]: t }))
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
          <View style={styles.sheetList}>
            {items.map((it, idx) => (
              <View key={it.id} style={styles.itemCard}>
                <View style={styles.itemTopRow}>
                  <View style={styles.itemNameWrap}>
                    <TextField
                      label={`Item ${idx + 1}`}
                      value={it.name}
                      onChangeText={(t) =>
                        setItems((prev) =>
                          prev.map((row) => (row.id === it.id ? { ...row, name: t } : row))
                        )
                      }
                      placeholder="Item name"
                      maxLength={80}
                    />
                  </View>
                  <TextInput
                    style={styles.itemAmtInput}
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

                <View style={styles.chipsRow}>
                  {participants.map((p) => {
                    const picked = it.userIds.includes(p.user_id);
                    return (
                      <Chip
                        key={p.user_id}
                        label={`${p.display_name}${p.user_id === userId ? ' (You)' : ''}`}
                        selected={picked}
                        onPress={() => toggleItemMember(it.id, p.user_id)}
                      />
                    );
                  })}
                </View>

                {items.length > 1 ? (
                  <Button
                    label="Remove item"
                    variant="danger"
                    onPress={() =>
                      setItems((prev) => prev.filter((row) => row.id !== it.id))
                    }
                  />
                ) : null}
              </View>
            ))}

            <Button
              label="Add item"
              variant="secondary"
              icon={<Plus size={18} strokeWidth={2} color={c.text} />}
              onPress={addDraftItem}
              fullWidth
            />

            <TextField
              label="Tax, service or discount (optional)"
              value={extraText}
              onChangeText={setExtraText}
              placeholder="0 (or -50 for discount)"
              keyboardType="numbers-and-punctuation"
            />

            {!itemsComputed.ok ? (
              <Text style={styles.splitStatusWarn}>{itemsComputed.error}</Text>
            ) : (
              <View style={styles.scanSummaryBox}>
                <Text style={styles.splitStatusOk}>
                  Total: {formatINR(itemsComputed.total)}
                </Text>
                {participants.map((p) => {
                  const share = itemsComputed.shares[p.user_id] ?? 0;
                  if (share === 0) return null;
                  return (
                    <View key={p.user_id} style={styles.scanLine}>
                      <Text style={styles.helper}>
                        {p.display_name}
                        {p.user_id === userId ? ' (You)' : ''}
                      </Text>
                      <Text style={styles.scanLineAmt}>{formatINR(share)}</Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        <Button label="Done" onPress={() => setSplitSheetOpen(false)} fullWidth />
      </BottomSheet>

      {/* Receipt scan source sheet */}
      <BottomSheet
        open={scanSourceOpen}
        onClose={() => setScanSourceOpen(false)}
        title="Scan receipt"
      >
        <View style={styles.sheetList}>
          <Button
            label="Take photo"
            variant="secondary"
            onPress={() => void pickAndScan('camera')}
            fullWidth
          />
          <Button
            label="Choose from library"
            variant="secondary"
            onPress={() => void pickAndScan('gallery')}
            fullWidth
          />
        </View>
      </BottomSheet>

      <ProUpsellSheet
        open={Boolean(upsellFeature)}
        feature={upsellFeature}
        onClose={() => setUpsellFeature(null)}
      />
    </SafeAreaView>
  );
}

export default function NewBillScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeBillNewStyles(c), [c]);

  const { ready } = useGuard();
  const { userId } = useAuth();
  const { roomId: rawRoomId, editId: rawEditId } = useLocalSearchParams<{
    roomId?: string;
    editId?: string;
  }>();
  const roomId = typeof rawRoomId === 'string' ? rawRoomId : '';
  const editId = typeof rawEditId === 'string' ? rawEditId : '';
  const isEdit = Boolean(editId);
  const router = useRouter();

  const {
    data: people,
    isLoading: peopleLoading,
    error: peopleError,
    refetch: refetchPeople,
  } = useRoomPeople(roomId);
  const {
    data: existing,
    isLoading: existingLoading,
    error: existingError,
    refetch: refetchExpense,
  } = useExpense(editId);
  const { data: plan } = useMyPlan();

  if (!ready || peopleLoading || (isEdit && existingLoading)) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title={isEdit ? 'Edit bill' : 'Add bill'} backLabel="Cancel" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Card style={styles.amountBlock}>
                <Skeleton width={60} height={14} />
                <Skeleton width={140} height={36} />
              </Card>
              <Card>
                <Skeleton width="35%" height={14} />
                <Skeleton width="100%" height={48} />
              </Card>
              <Card style={{ gap: 16 }}>
                <Skeleton width="100%" height={32} />
                <Skeleton width="100%" height={32} />
                <Skeleton width="100%" height={32} />
                <Skeleton width="100%" height={32} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const loadError = peopleError ?? (isEdit ? existingError : null);
  if (loadError) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title={isEdit ? 'Edit bill' : 'Add bill'} backLabel="Cancel" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <Card style={{ gap: 12 }}>
                <Text style={styles.errorText}>{dbErrorText(loadError)}</Text>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => {
                    void refetchPeople();
                    if (isEdit) void refetchExpense();
                  }}
                />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (isEdit && !existing) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Edit bill" backLabel="Back" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <EmptyState
                title="Bill not found"
                body="This bill may have been deleted or you no longer have access."
                actionLabel="Back"
                onAction={() => router.back()}
              />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <BillForm
      key={editId || `new-${roomId}`}
      roomId={roomId}
      editId={editId}
      isEdit={isEdit}
      existing={existing ?? null}
      people={people ?? []}
      userId={userId ?? ''}
      isPro={Boolean(plan?.is_pro)}
    />
  );
}
