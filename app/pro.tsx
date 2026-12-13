import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Crown } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ScreenHeader, Skeleton } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { useMyPlan } from '@/lib/queries';
import { makeProStyles } from '@/styles/pro';
import { useTheme } from '@/styles/theme';

const PLAN_ROWS: { feature: string; free: string; pro: string }[] = [
  { feature: 'Active rooms', free: 'Free: 3 rooms', pro: 'Unlimited' },
  { feature: 'Bills, chat & UPI pay', free: 'Free: Included', pro: 'Included' },
  { feature: 'Receipt photo scan', free: 'Pro only', pro: '30 / day' },
  { feature: 'Item-by-item split', free: 'Pro only', pro: 'Included' },
  { feature: 'Monthly recurring bills', free: 'Pro only', pro: 'Included' },
  { feature: 'Auto payment reminders', free: 'Pro only', pro: 'Included' },
  { feature: 'Spending charts & export', free: 'Pro only', pro: 'Included' },
];

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function ProScreen() {
  const { ready } = useGuard();
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const c = useTheme();
  const styles = useMemo(() => makeProStyles(c), [c]);

  const { data: plan, isLoading, isRefetching, refetch, error } = useMyPlan();

  const [subscribing, setSubscribing] = useState(false);
  const [polling, setPolling] = useState(false);
  const [justActivated, setJustActivated] = useState(false);
  const [timeoutNotice, setTimeoutNotice] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function pollForPro() {
    setPolling(true);
    setTimeoutNotice(false);
    const deadline = Date.now() + 60_000;
    try {
      while (mountedRef.current && Date.now() < deadline) {
        const res = await refetch();
        if (res.data?.is_pro) {
          setJustActivated(true);
          void queryClient.invalidateQueries({ queryKey: ['rooms'] });
          return;
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (mountedRef.current) {
        setTimeoutNotice(true);
      }
    } finally {
      if (mountedRef.current) {
        setPolling(false);
      }
    }
  }

  async function handleGetPro() {
    if (subscribing || polling) return;
    setSubscribing(true);
    setActionError(null);
    setTimeoutNotice(false);
    try {
      const res = await apiFetch<{ short_url: string; subscription_id: string }>(
        '/api/pro/subscribe',
        getToken,
        { method: 'POST', body: {} }
      );
      if (!res.short_url) {
        setActionError('Could not open payment page. Try again.');
        return;
      }
      await WebBrowser.openBrowserAsync(res.short_url);
      if (!mountedRef.current) return;
      await pollForPro();
    } catch (e) {
      if (e instanceof ApiError) {
        setActionError(e.message);
      } else {
        setActionError(dbErrorText(e));
      }
    } finally {
      if (mountedRef.current) {
        setSubscribing(false);
      }
    }
  }

  async function handleCancelPro() {
    if (cancelling) return;
    setCancelling(true);
    setActionError(null);
    try {
      await apiFetch<{ ok: boolean; pro_until: string | null }>('/api/pro/cancel', getToken, {
        method: 'POST',
        body: {},
      });
      setConfirmCancel(false);
      await refetch();
    } catch (e) {
      setConfirmCancel(false);
      if (e instanceof ApiError) {
        setActionError(e.message);
      } else {
        setActionError(dbErrorText(e));
      }
    } finally {
      if (mountedRef.current) {
        setCancelling(false);
      }
    }
  }

  if (!ready || isLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Hisaab Pro" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Card tone="structure">
                <Skeleton width="35%" height={16} />
                <Skeleton width="65%" height={28} />
                <Skeleton width="50%" height={18} />
                <Skeleton width="100%" height={48} />
              </Card>
              <Card>
                <Skeleton width="100%" height={40} />
                <Skeleton width="100%" height={40} />
                <Skeleton width="100%" height={40} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const isPro = Boolean(plan?.is_pro);
  const endsDate = formatDate(plan?.pro_until ?? null);
  const isCancelling = Boolean(plan?.cancel_at_period_end || plan?.status === 'cancelled');

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Hisaab Pro" />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => {
                  setTimeoutNotice(false);
                  void refetch();
                }}
                tintColor={c.primary}
              />
            }
          >
            {error ? (
              <Card>
                <Text style={styles.subtitle}>
                  Could not load your plan. Check your internet and try again.
                </Text>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => void refetch()}
                />
              </Card>
            ) : (
              <>
                {justActivated && isPro ? (
                  <Card tone="structure">
                    <View style={styles.badgeRow}>
                      <Crown size={18} strokeWidth={2} color={c.primary} />
                      <Text style={styles.badgeText}>Hisaab Pro</Text>
                    </View>
                    <Text style={styles.title}>You&apos;re on Hisaab Pro</Text>
                    <Text style={styles.subtitle}>
                      {endsDate
                        ? `Your Pro plan is active until ${endsDate}.`
                        : 'All Pro features are now unlocked.'}
                    </Text>
                    <Button
                      label="Back to rooms"
                      variant="primary"
                      onPress={() => router.replace('/rooms')}
                      fullWidth
                    />
                  </Card>
                ) : isPro ? (
                  <Card tone="structure">
                    <View style={styles.badgeRow}>
                      <Crown size={18} strokeWidth={2} color={c.primary} />
                      <Text style={styles.badgeText}>Hisaab Pro · ₹10/month</Text>
                    </View>
                    <Text style={styles.title}>
                      {isCancelling
                        ? `Pro ends on ${endsDate || 'period end'}`
                        : `Pro active until ${endsDate || 'renewal'}`}
                    </Text>
                    <Text style={styles.subtitle}>
                      {isCancelling
                        ? 'You will not be charged again. Your Pro features stay active until this date.'
                        : 'All Pro features are unlocked across all your rooms.'}
                    </Text>
                    {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
                    {!isCancelling ? (
                      <Button
                        label="Cancel Pro"
                        variant="danger"
                        onPress={() => setConfirmCancel(true)}
                        fullWidth
                      />
                    ) : null}
                  </Card>
                ) : (
                  <View style={styles.offer}>
                    <View style={styles.offerHero}>
                      <View style={styles.badgeRow}>
                        <Crown size={18} strokeWidth={2} color={c.roomPalette[0].ink} />
                        <Text style={styles.offerText}>Hisaab Pro</Text>
                      </View>
                      <Text style={styles.offerTitle}>Unlock everything in Hisaab</Text>
                      <View style={styles.priceRow}>
                        <Text style={styles.offerPrice}>₹10</Text>
                        <Text style={styles.offerText}>/ month</Text>
                      </View>
                      <Text style={styles.offerText}>
                        Cancel any time. Using {plan?.active_rooms ?? 0} of{' '}
                        {plan?.room_limit ?? 3} free active rooms.
                      </Text>
                    </View>

                    {polling ? (
                      <View style={styles.noticeBox}>
                        <ActivityIndicator color={c.primary} />
                        <Text style={styles.noticeText}>Checking your payment…</Text>
                      </View>
                    ) : null}

                    {timeoutNotice ? (
                      <View style={styles.noticeBox}>
                        <Text style={styles.noticeText}>
                          We have not heard from Razorpay yet. Pull to refresh in a minute.
                        </Text>
                      </View>
                    ) : null}

                    {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

                    <Button
                      label="Get Pro · ₹10/month"
                      variant="primary"
                      loading={subscribing}
                      disabled={subscribing || polling}
                      onPress={() => void handleGetPro()}
                      fullWidth
                    />
                  </View>
                )}

                <Card style={styles.rowsCard}>
                  <View style={styles.compareHeader}>
                    <Text style={[styles.compareHeading, styles.compareName]}>Free vs Pro</Text>
                    <Text style={[styles.compareColLabel, styles.compareFreeCol]}>Free</Text>
                    <Text style={[styles.compareColLabel, styles.compareProCol]}>Pro</Text>
                  </View>
                  {PLAN_ROWS.map((row, idx) => {
                    const isLast = idx === PLAN_ROWS.length - 1;
                    const freeValue = row.free.replace(/^Free: /, '');
                    return (
                      <View
                        key={row.feature}
                        style={[styles.featureRow, isLast && styles.featureRowLast]}
                      >
                        <Text style={[styles.featureName, styles.compareName]}>{row.feature}</Text>
                        <Text
                          style={[
                            styles.compareFreeValue,
                            styles.compareFreeCol,
                            freeValue === 'Pro only' && styles.compareLocked,
                          ]}
                        >
                          {freeValue}
                        </Text>
                        <Text style={[styles.compareProValue, styles.compareProCol]}>
                          {row.pro}
                        </Text>
                      </View>
                    );
                  })}
                </Card>
              </>
            )}
          </ScrollView>
        </View>
      </View>

      <Modal
        visible={confirmCancel}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmCancel(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!cancelling) setConfirmCancel(false);
            }}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Cancel Hisaab Pro?</Text>
            <Text style={styles.modalBody}>
              {endsDate
                ? `You will keep Pro until ${endsDate}. After that, you move back to the Free plan.`
                : 'You will keep Pro until the end of this billing month.'}
            </Text>
            <View style={styles.modalActions}>
              <View style={styles.modalSlot}>
                <Button
                  label="Keep Pro"
                  variant="secondary"
                  disabled={cancelling}
                  onPress={() => setConfirmCancel(false)}
                  fullWidth
                />
              </View>
              <View style={styles.modalSlot}>
                <Button
                  label="Cancel Pro"
                  variant="dangerSolid"
                  loading={cancelling}
                  disabled={cancelling}
                  onPress={() => void handleCancelPro()}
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
