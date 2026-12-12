import { useAuth } from '@clerk/expo';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { exportRoomCsv, exportRoomPdf } from '@/lib/export';
import { useGuard } from '@/lib/guard';
import { formatINR } from '@/lib/money';
import { useMyPlan, useMyRooms } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeSpendingStyles } from '@/styles/spending';
import { colors, fonts, tabularNums } from '@/styles/theme';

type RangeKey = '1m' | '3m' | '12m';

type SummaryRow = {
  month: string;
  category: string;
  my_share_paise: number;
  bills: number;
};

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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function istDateParts(offsetMonths = 0): { y: number; m: number; d: number } {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  const dt = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + offsetMonths, ist.getUTCDate()));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() };
}

function fmtIso(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function dateRangeFor(range: RangeKey): { from: string; to: string } {
  const today = istDateParts(0);
  const to = fmtIso(today.y, today.m, today.d);
  if (range === '1m') {
    return { from: fmtIso(today.y, today.m, 1), to };
  }
  if (range === '3m') {
    const start = istDateParts(-2);
    return { from: fmtIso(start.y, start.m, 1), to };
  }
  // Last 12 months, capped at 365 days so p_to - p_from <= 366 always holds.
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  const yearAgo = new Date(istNow.getTime() - 365 * 86_400_000);
  const from = fmtIso(yearAgo.getUTCFullYear(), yearAgo.getUTCMonth(), yearAgo.getUTCDate());
  return { from, to };
}

function monthLabel(isoMonth: string): string {
  const idx = Number(isoMonth.slice(5, 7)) - 1;
  return MONTHS[idx] ?? isoMonth.slice(5, 7);
}

export default function SpendingScreen() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = colors[scheme];
  const styles = useMemo(() => makeSpendingStyles(c), [c]);

  const { ready } = useGuard();
  const { isSignedIn } = useAuth();
  const supabase = useSupabase();
  const { data: plan, isLoading: planLoading } = useMyPlan();
  const { data: rooms } = useMyRooms();

  const isPro = Boolean(plan?.is_pro);

  const [range, setRange] = useState<RangeKey>('3m');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

  const { from, to } = useMemo(() => dateRangeFor(range), [range]);

  const {
    data: summary,
    isLoading,
    error,
    refetch,
  } = useQuery<SummaryRow[]>({
    queryKey: ['spending_summary', from, to, selectedRoomId],
    enabled: Boolean(ready && isSignedIn && isPro),
    queryFn: async () => {
      const { data, error: rpcErr } = await supabase.rpc('get_spending_summary', {
        p_from: from,
        p_to: to,
        p_room_id: selectedRoomId,
      });
      if (rpcErr) throw rpcErr;
      return ((data ?? []) as SummaryRow[]).map((r) => ({
        ...r,
        my_share_paise: Number(r.my_share_paise),
        bills: Number(r.bills),
      }));
    },
  });

  const { totalPaise, totalBills, byMonth, byCategory } = useMemo(() => {
    const rows = summary ?? [];
    let tPaise = 0;
    let tBills = 0;
    const mMap = new Map<string, number>();
    const cMap = new Map<string, number>();

    for (const r of rows) {
      tPaise += r.my_share_paise;
      tBills += r.bills;
      mMap.set(r.month, (mMap.get(r.month) ?? 0) + r.my_share_paise);
      cMap.set(r.category, (cMap.get(r.category) ?? 0) + r.my_share_paise);
    }

    const months = [...mMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, paise]) => ({ month, label: monthLabel(month), paise }));

    const categories = [...cMap.entries()]
      .sort(([, a], [, b]) => b - a)
      .map(([category, paise]) => {
        const key = (category in c.categories ? category : 'other') as keyof typeof c.categories;
        return {
          category,
          paise,
          meta: {
            label: CATEGORY_LABELS[category] ?? CATEGORY_LABELS.other,
            color: c.categories[key],
          },
        };
      });

    return { totalPaise: tPaise, totalBills: tBills, byMonth: months, byCategory: categories };
  }, [summary, c]);

  const selectedRoom = (rooms ?? []).find((r) => r.room_id === selectedRoomId) ?? null;

  async function handleExport(kind: 'csv' | 'pdf') {
    if (!selectedRoom || exporting) return;
    if (!isPro) {
      setUpsellFeature('export');
      return;
    }
    setExporting(kind);
    setExportError(null);
    try {
      if (kind === 'csv') {
        await exportRoomCsv(supabase, selectedRoom.room_id, selectedRoom.name);
      } else {
        await exportRoomPdf(supabase, selectedRoom.room_id, selectedRoom.name);
      }
    } catch (e) {
      const feat = proFeatureFromError(e);
      if (feat) {
        setUpsellFeature(feat);
        return;
      }
      setExportError(dbErrorText(e));
    } finally {
      setExporting(null);
    }
  }

  if (!ready || planLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={c.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const maxMonth = Math.max(1, ...byMonth.map((m) => m.paise));
  const maxCat = Math.max(1, ...byCategory.map((cat) => cat.paise));

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrapper}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Spending</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          {!isPro ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Hisaab Pro feature</Text>
              <Text style={styles.helper}>
                See your monthly spending by category and export room history as CSV or PDF.
              </Text>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => setUpsellFeature('charts')}
              >
                <Text style={styles.secondaryBtnText}>Unlock with Pro · ₹10/month</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.card}>
                <View style={styles.chipsRow}>
                  {(
                    [
                      { key: '1m', label: 'This month' },
                      { key: '3m', label: 'Last 3 months' },
                      { key: '12m', label: 'Last 12 months' },
                    ] as const
                  ).map((opt) => {
                    const active = range === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        style={[styles.chip, active && styles.chipSelected]}
                        onPress={() => setRange(opt.key)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextSelected]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipsRow}>
                    <Pressable
                      style={[styles.chip, selectedRoomId === null && styles.chipSelected]}
                      onPress={() => setSelectedRoomId(null)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selectedRoomId === null && styles.chipTextSelected,
                        ]}
                      >
                        All rooms
                      </Text>
                    </Pressable>
                    {(rooms ?? []).map((r) => {
                      const active = selectedRoomId === r.room_id;
                      return (
                        <Pressable
                          key={r.room_id}
                          style={[styles.chip, active && styles.chipSelected]}
                          onPress={() => setSelectedRoomId(r.room_id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextSelected]}>
                            {r.emoji} {r.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>

              {isLoading ? (
                <View style={styles.card}>
                  <ActivityIndicator color={c.primary} />
                </View>
              ) : error ? (
                <View style={styles.card}>
                  <Text style={styles.errorText}>{dbErrorText(error)}</Text>
                  <Pressable style={styles.secondaryBtn} onPress={() => void refetch()}>
                    <Text style={styles.secondaryBtnText}>Try again</Text>
                  </Pressable>
                </View>
              ) : totalBills === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.sectionHeading}>No spending yet</Text>
                  <Text style={styles.helper}>
                    No bills match this date range. Try picking Last 12 months or All rooms.
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.card}>
                    <Text style={styles.totalText}>
                      You spent {formatINR(totalPaise)} across {totalBills}{' '}
                      {totalBills === 1 ? 'bill' : 'bills'}
                    </Text>

                    {byMonth.length > 0 ? (
                      <Svg
                        width="100%"
                        height={140}
                        viewBox={`0 0 ${Math.max(240, byMonth.length * 48)} 140`}
                      >
                        {byMonth.map((m, i) => {
                          const barH = Math.max(4, Math.round((m.paise / maxMonth) * 90));
                          const x = i * 48 + 12;
                          const y = 108 - barH;
                          return (
                            <G key={m.month}>
                              <Rect
                                x={x}
                                y={y}
                                width={24}
                                height={barH}
                                rx={4}
                                fill={c.primary}
                              />
                              <SvgText
                                x={x + 12}
                                y={128}
                                fontSize={11}
                                fontFamily={fonts.medium}
                                fill={c.textMuted}
                                textAnchor="middle"
                              >
                                {m.label}
                              </SvgText>
                            </G>
                          );
                        })}
                      </Svg>
                    ) : null}
                  </View>

                  <View style={styles.card}>
                    <Text style={styles.sectionHeading}>By category</Text>
                    {byCategory.map((cat) => {
                      const pct = Math.max(4, Math.round((cat.paise / maxCat) * 100));
                      return (
                        <View key={cat.category} style={styles.catRow}>
                          <View style={styles.catHeader}>
                            <Text style={styles.catLabel}>{cat.meta.label}</Text>
                            <Text style={[styles.catAmount, tabularNums]}>{formatINR(cat.paise)}</Text>
                          </View>
                          <View style={styles.barTrack}>
                            <View
                              style={[
                                styles.barFill,
                                { width: `${pct}%`, backgroundColor: cat.meta.color },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </>
              )}

              {selectedRoom ? (
                <View style={styles.card}>
                  <Text style={styles.sectionHeading}>Export {selectedRoom.name}</Text>
                  {exportError ? <Text style={styles.errorText}>{exportError}</Text> : null}
                  <View style={styles.rowBtns}>
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() => void handleExport('csv')}
                      disabled={exporting !== null}
                    >
                      <Text style={styles.secondaryBtnText}>
                        {exporting === 'csv' ? 'Exporting…' : 'Export CSV'}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() => void handleExport('pdf')}
                      disabled={exporting !== null}
                    >
                      <Text style={styles.secondaryBtnText}>
                        {exporting === 'pdf' ? 'Exporting…' : 'Export PDF'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>

        <ProUpsellSheet
          open={Boolean(upsellFeature)}
          feature={upsellFeature}
          onClose={() => setUpsellFeature(null)}
        />
      </View>
    </SafeAreaView>
  );
}
