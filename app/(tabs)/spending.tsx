import { ErrorNote } from '@/components/ErrorNote';
import { LoadError } from '@/components/LoadError';
import { type Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { BarChart3, Download } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';
import { BudgetsView } from '@/components/BudgetsView';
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
import { useSpending } from '@/lib/budgets';
import { dbErrorText } from '@/lib/errors';
import { exportRoomCsv, exportRoomPdf } from '@/lib/export';
import { useGuard } from '@/lib/guard';
import { formatINR } from '@/lib/money';
import { useMyRooms } from '@/lib/queries';
import {
  CATEGORY_LABELS,
  categoryTotals,
  dateRange,
  monthlyTotals,
  monthName,
  todayInIndia,
  type RangeKey,
} from '@/lib/spending';
import { useSupabase } from '@/lib/supabase';
import { makeSpendingStyles } from '@/styles/spending';
import { fonts, useTheme } from '@/styles/theme';

export default function SpendingScreen() {
  const c = useTheme();
  const tabSpace = useTabBarSpace();
  const styles = useMemo(() => makeSpendingStyles(c), [c]);

  const { ready } = useGuard();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  // Kept in the address, so the budget line on Home can open the right half.
  const tab = params.tab === 'budgets' ? 'budgets' : 'charts';
  const supabase = useSupabase();
  const { data: rooms } = useMyRooms();

  const [range, setRange] = useState<RangeKey>('3m');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const today = todayInIndia();
  const { from, to } = dateRange(range, today);
  const { data: summary, isLoading, error, refetch } = useSpending(from, to, selectedRoomId, ready);

  // The tab stays mounted, so ask again for bills added since the last visit.
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch])
  );

  const { totalPaise, totalBills, byMonth, byCategory } = useMemo(() => {
    const rows = summary ?? [];
    return {
      totalPaise: rows.reduce((sum, r) => sum + r.my_share_paise, 0),
      totalBills: rows.reduce((sum, r) => sum + r.bills, 0),
      byMonth: monthlyTotals(rows, range, today),
      byCategory: categoryTotals(rows),
    };
  }, [summary, range, today]);

  const selectedRoom = (rooms ?? []).find((r) => r.room_id === selectedRoomId) ?? null;

  async function handleExport(kind: 'csv' | 'pdf') {
    if (!selectedRoom || exporting) return;
    setExporting(kind);
    setExportError(null);
    try {
      if (kind === 'csv') {
        await exportRoomCsv(supabase, selectedRoom.room_id, selectedRoom.name);
      } else {
        await exportRoomPdf(supabase, selectedRoom.room_id, selectedRoom.name);
      }
    } catch (e) {
      setExportError(dbErrorText(e));
    } finally {
      setExporting(null);
    }
  }

  if (!ready) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        <ScreenHeader title="Spending" onBack={() => router.navigate('/profile' as Href)} />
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
  const chartWidth = Math.max(240, byMonth.length * 48);
  const average = byMonth.length > 0 ? Math.round(totalPaise / byMonth.length) : 0;
  const top = byCategory[0];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScreenHeader title="Spending" onBack={() => router.navigate('/profile' as Href)} />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabSpace }]}>
              <>
                <SegmentedControl<'charts' | 'budgets'>
                  options={[
                    { value: 'charts', label: 'Charts' },
                    { value: 'budgets', label: 'Budgets' },
                  ]}
                  value={tab}
                  onChange={(value) => router.setParams({ tab: value })}
                />

                {tab === 'budgets' ? <BudgetsView /> : (
                <>
                <Card>
                  <SegmentedControl<RangeKey>
                    options={[
                      { value: '1m', label: '1M' },
                      { value: '3m', label: '3M' },
                      { value: '6m', label: '6M' },
                      { value: '12m', label: '1Y' },
                      { value: 'all', label: 'All' },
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
                  <LoadError message={dbErrorText(error)} onRetry={() => void refetch()} />
                ) : totalBills === 0 ? (
                  <EmptyState
                    icon={<BarChart3 size={28} strokeWidth={2} color={c.textMuted} />}
                    title="No spending yet"
                    body="No bills match this date range. Try picking All or All rooms."
                    actionLabel={range !== 'all' ? 'Show all time' : undefined}
                    onAction={range !== 'all' ? () => setRange('all') : undefined}
                  />
                ) : (
                  <>
                    <Card>
                      <Text style={styles.eyebrow}>Total spent</Text>
                      <Money paise={totalPaise} size="display" />
                      <Text style={styles.helper}>
                        Across {totalBills} {totalBills === 1 ? 'bill' : 'bills'}
                      </Text>

                      <View style={styles.statsRow}>
                        <View style={styles.stat}>
                          <Text style={styles.eyebrow}>Average a month</Text>
                          <Text style={styles.statValue}>{formatINR(average)}</Text>
                        </View>
                        {top ? (
                          <View style={styles.stat}>
                            <Text style={styles.eyebrow}>Top category</Text>
                            <Text style={styles.statValue}>{CATEGORY_LABELS[top.category]}</Text>
                          </View>
                        ) : null}
                      </View>

                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chart}>
                        <Svg width={chartWidth} height={140}>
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
                                  {monthName(m.month)}
                                </SvgText>
                              </G>
                            );
                          })}
                        </Svg>
                      </ScrollView>
                    </Card>

                    <Card>
                      <Text style={styles.sectionHeading}>By category</Text>
                      {byCategory.map((cat) => {
                        const pct = Math.max(4, Math.round((cat.paise / maxCat) * 100));
                        const share = totalPaise > 0 ? Math.round((cat.paise / totalPaise) * 100) : 0;
                        const color = c.categories[cat.category];
                        return (
                          <View key={cat.category} style={styles.catRow}>
                            <View style={styles.catHeader}>
                              <View style={styles.catLabelWrap}>
                                <View style={[styles.catDot, { backgroundColor: color }]} />
                                <Text style={styles.catLabel}>{CATEGORY_LABELS[cat.category]}</Text>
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
                                  { width: `${pct}%`, backgroundColor: color },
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
                    {exportError ? <ErrorNote>{exportError}</ErrorNote> : null}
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
              </>
          </ScrollView>
        </View>
      </View>

    </SafeAreaView>
  );
}
