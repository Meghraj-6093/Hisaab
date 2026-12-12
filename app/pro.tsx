import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, apiFetch } from '@/lib/api';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { useMyPlan } from '@/lib/queries';
import { makeProStyles } from '@/styles/pro';
import { colors } from '@/styles/theme';

const PLAN_ROWS: Array<{ feature: string; free: string; pro: string }> = [
  { feature: 'Active rooms', free: '3', pro: 'Unlimited' },
  { feature: 'Bills, chat & UPI pay', free: 'Included', pro: 'Included' },
  { feature: 'Receipt photo scan', free: '—', pro: '30 / day' },
  { feature: 'Item-by-item split', free: '—', pro: 'Included' },
  { feature: 'Monthly recurring bills', free: '—', pro: 'Included' },
  { feature: 'Auto payment reminders', free: '—', pro: 'Included' },
  { feature: 'Spending charts & export', free: '—', pro: 'Included' },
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
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = colors[scheme];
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
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={c.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const isPro = Boolean(plan?.is_pro);
  const endsDate = formatDate(plan?.pro_until ?? null);
  const isCancelling = Boolean(plan?.cancel_at_period_end || plan?.status === 'cancelled');

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrapper}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Hisaab Pro</Text>
        </View>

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
            <View style={styles.card}>
              <Text style={styles.subtitle}>
                Couldn't load your plan. Check your internet and try again.
              </Text>
              <Pressable style={styles.outlineBtn} onPress={() => void refetch()}>
                <Text style={styles.outlineBtnText}>Try again</Text>
              </Pressable>
            </View>
          ) : justActivated && isPro ? (
            <View style={styles.card}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>Hisaab Pro</Text>
              </View>
              <Text style={styles.title}>You're on Hisaab Pro</Text>
              <Text style={styles.subtitle}>
                {endsDate
                  ? `Your Pro plan is active until ${endsDate}.`
                  : 'All Pro features are now unlocked.'}
              </Text>
              <Pressable style={styles.primaryBtn} onPress={() => router.replace('/rooms')}>
                <Text style={styles.primaryBtnText}>Back to rooms</Text>
              </Pressable>
            </View>
          ) : isPro ? (
            <View style={styles.card}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>Hisaab Pro</Text>
              </View>
              <Text style={styles.title}>
                {isCancelling
                  ? `Pro ends on ${endsDate || 'period end'}`
                  : `Pro until ${endsDate || 'active'}`}
              </Text>
              <Text style={styles.subtitle}>
                {isCancelling
                  ? "You won't be charged again. Your Pro features stay active until this date."
                  : '₹10/month · Unlimited rooms, receipt scan, item split, monthly bills, reminders, charts and export.'}
              </Text>
              {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
              {!isCancelling ? (
                <Pressable
                  style={styles.dangerOutlineBtn}
                  onPress={() => setConfirmCancel(true)}
                >
                  <Text style={styles.dangerOutlineBtnText}>Cancel Pro</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <>
              <View style={styles.card}>
                <Text style={styles.title}>Unlock everything in Hisaab</Text>
                <View style={styles.priceRow}>
                  <Text style={styles.price}>₹10</Text>
                  <Text style={styles.pricePeriod}>/ month</Text>
                </View>
                <Text style={styles.subtitle}>
                  Cancel any time. You are using {plan?.active_rooms ?? 0} of {plan?.room_limit ?? 3}{' '}
                  free active rooms.
                </Text>

                {polling ? (
                  <View style={styles.noticeBox}>
                    <ActivityIndicator color={c.primary} />
                    <Text style={styles.noticeText}>Checking your payment…</Text>
                  </View>
                ) : null}

                {timeoutNotice ? (
                  <View style={styles.noticeBox}>
                    <Text style={styles.noticeText}>
                      We haven't heard from Razorpay yet. Pull to refresh in a minute.
                    </Text>
                  </View>
                ) : null}

                {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}

                <Pressable
                  style={[styles.primaryBtn, (subscribing || polling) && styles.disabled]}
                  onPress={handleGetPro}
                  disabled={subscribing || polling}
                >
                  {subscribing ? (
                    <ActivityIndicator color={c.onPrimary} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Get Pro</Text>
                  )}
                </Pressable>
              </View>

              <View style={styles.card}>
                <View style={styles.tableHeader}>
                  <Text style={styles.colFeature}>Feature</Text>
                  <Text style={styles.colPlanHeader}>Free</Text>
                  <Text style={styles.colPlanHeader}>Pro</Text>
                </View>
                {PLAN_ROWS.map((row, idx) => (
                  <View
                    key={row.feature}
                    style={[
                      styles.tableRow,
                      idx === PLAN_ROWS.length - 1 && styles.tableRowLast,
                    ]}
                  >
                    <Text style={styles.colFeature}>{row.feature}</Text>
                    <Text style={styles.colPlan}>{row.free}</Text>
                    <Text style={styles.colProValue}>{row.pro}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
        </ScrollView>

        <Modal
          visible={confirmCancel}
          transparent
          animationType="fade"
          onRequestClose={() => setConfirmCancel(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Cancel Hisaab Pro?</Text>
              <Text style={styles.modalBody}>
                {endsDate
                  ? `You'll keep Pro until ${endsDate}. After that, you'll move back to the Free plan.`
                  : "You'll keep Pro until the end of this billing month."}
              </Text>
              <View style={styles.modalActions}>
                <Pressable
                  style={styles.outlineBtn}
                  onPress={() => setConfirmCancel(false)}
                  disabled={cancelling}
                >
                  <Text style={styles.outlineBtnText}>Keep Pro</Text>
                </Pressable>
                <Pressable
                  style={[styles.dangerOutlineBtn, cancelling && styles.disabled]}
                  onPress={handleCancelPro}
                  disabled={cancelling}
                >
                  {cancelling ? (
                    <ActivityIndicator color={c.danger} />
                  ) : (
                    <Text style={styles.dangerOutlineBtnText}>Cancel Pro</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}
