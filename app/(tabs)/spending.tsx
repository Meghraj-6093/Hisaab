import { useAuth } from '@clerk/expo';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Crown, Download } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { useTabBarSpace } from '@/components/TabBar';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Money,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
} from '@/components/ui';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { exportRoomCsv, exportRoomPdf } from '@/lib/export';
import { useGuard } from '@/lib/guard';
import { formatINR } from '@/lib/money';
import { useMyPlan, useMyRooms } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeSpendingStyles } from '@/styles/spending';
import { fonts, useTheme } from '@/styles/theme';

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
    // Anchor on the 1st of the month. Carrying today's day-of-month into a shorter
    // target month (e.g. 31 Aug minus 2 months) overflows into the next month and
    // silently drops a whole month of bills.
    const ist = new Date(Date.now() + 330 * 60 * 1000);
    const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - 2, 1));
    return {
      from: fmtIso(start.getUTCFullYear(), start.getUTCMonth(), 1),
      to,
    };
  }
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
  const c = useTheme();
  const tabSpace = useTabBarSpace();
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
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        <ScreenHeader title="Spending" showBack={false} />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Card>
                <Skeleton width="100%" height={44} />
                <Skeleton width="70%" height={32} />
              </Card>
              <Card>
                <Skeleton width="55%" height={22} />
                <Skeleton width="100%" height={120} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const maxMonth = Math.max(1, ...byMonth.map((m) => m.paise));
  const maxCat = Math.max(1, ...byCategory.map((cat) => cat.paise));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScreenHeader title="Spending" showBack={false} />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabSpace }]}>
            {!isPro ? (
              <EmptyState
                icon={<Crown size={28} strokeWidth={2} color={c.primary} />}
                title="Hisaab Pro feature"
                body="See your monthly spending by category and export room history as CSV or PDF."
                actionLabel="Unlock with Pro · ₹10/month"
                onAction={() => setUpsellFeature('charts')}
              />
            ) : (
              <>
                <Card>
                  <SegmentedControl<RangeKey>
                    options={[
                      { value: '1m', label: '1 month' },
                      { value: '3m', label: '3 months' },
                      { value: '12m', label: '12 months' },
                    ]}
                    value={range}
                    onChange={setRange}
                  />

                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.chipsRow}>
                      <Chip
                        label="All rooms"
                        selected={selectedRoomId === null}
                        onPress={() => setSelectedRoomId(null)}
                      />
                      {(rooms ?? []).map((r) => (
                        <Chip
                          key={r.room_id}
                          label={r.name}
                          selected={selectedRoomId === r.room_id}
                          onPress={() => setSelectedRoomId(r.room_id)}
                        />
                      ))}
                    </View>
                  </ScrollView>
                </Card>

                {isLoading ? (
                  <Card>
                    <Skeleton width="65%" height={24} />
                    <Skeleton width="100%" height={130} />
                  </Card>
                ) : error ? (
                  <Card>
                    <Text style={styles.errorText}>{dbErrorText(error)}</Text>
                    <Button
                      label="Try again"
                      variant="secondary"
                      onPress={() => void refetch()}
                    />
                  </Card>
                ) : totalBills === 0 ? (
                  <EmptyState
                    icon={<BarChart3 size={28} strokeWidth={2} color={c.textMuted} />}
                    title="No spending yet"
                    body="No bills match this date range. Try picking 12 months or All rooms."
                    actionLabel={range !== '12m' ? 'Show last 12 months' : undefined}
                    onAction={range !== '12m' ? () => setRange('12m') : undefined}
                  />
                ) : (
                  <>
                    <Card>
                      <Text style={styles.eyebrow}>Total spent</Text>
                      <Money paise={totalPaise} size="display" />
                      <Text style={styles.helper}>
                        Across {totalBills} {totalBills === 1 ? 'bill' : 'bills'}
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
                                  rx={6}
                                  fill={c.primary}
                                  fillOpacity={i === byMonth.length - 1 ? 1 : 0.35}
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
                    </Card>

                    <Card>
                      <Text style={styles.sectionHeading}>By category</Text>
                      {byCategory.map((cat) => {
                        const pct = Math.max(4, Math.round((cat.paise / maxCat) * 100));
                        const share = totalPaise > 0 ? Math.round((cat.paise / totalPaise) * 100) : 0;
                        return (
                          <View key={cat.category} style={styles.catRow}>
                            <View style={styles.catHeader}>
                              <View style={styles.catLabelWrap}>
                                <View style={[styles.catDot, { backgroundColor: cat.meta.color }]} />
                                <Text style={styles.catLabel}>{cat.meta.label}</Text>
                              </View>
                              <Text style={styles.catAmount}>
                                {formatINR(cat.paise)}
                                <Text style={styles.catShare}>{`  ${share}%`}</Text>
                              </Text>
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
                    </Card>
                  </>
                )}

                {selectedRoom ? (
                  <Card>
                    <Text style={styles.sectionHeading}>Export {selectedRoom.name}</Text>
                    {exportError ? <Text style={styles.errorText}>{exportError}</Text> : null}
                    <View style={styles.rowBtns}>
                      <View style={styles.rowBtnSlot}>
                        <Button
                          label={exporting === 'csv' ? 'Exporting…' : 'Export CSV'}
                          variant="secondary"
                          icon={<Download size={18} strokeWidth={2} color={c.text} />}
                          loading={exporting === 'csv'}
                          disabled={exporting !== null}
                          onPress={() => void handleExport('csv')}
                          fullWidth
                        />
                      </View>
                      <View style={styles.rowBtnSlot}>
                        <Button
                          label={exporting === 'pdf' ? 'Exporting…' : 'Export PDF'}
                          variant="secondary"
                          icon={<Download size={18} strokeWidth={2} color={c.text} />}
                          loading={exporting === 'pdf'}
                          disabled={exporting !== null}
                          onPress={() => void handleExport('pdf')}
                          fullWidth
                        />
                      </View>
                    </View>
                  </Card>
                ) : null}
              </>
            )}
          </ScrollView>
        </View>
      </View>

      <ProUpsellSheet
        open={Boolean(upsellFeature)}
        feature={upsellFeature}
        onClose={() => setUpsellFeature(null)}
      />
    </SafeAreaView>
  );
}
