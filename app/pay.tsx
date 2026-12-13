import { ErrorNote } from '@/components/ErrorNote';
import { LoadError } from '@/components/LoadError';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { goBack } from '@/lib/nav';
import { StatusBar } from 'expo-status-bar';
import { Check, Copy, Download, ExternalLink, QrCode, UserX } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PaymentCheckSheet } from '@/components/PaymentCheckSheet';
import {
  AmountDisplay,
  AmountPad,
  Avatar,
  Button,
  Card,
  EmptyState,
  ScreenHeader,
  Skeleton,
  Toast,
} from '@/components/ui';
import { evaluateAmount } from '@/lib/calc';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { newRequestId } from '@/lib/ids';
import { formatINR, toUpiAmount } from '@/lib/money';
import { QUEUED, useRecordPayment } from '@/lib/mutations';
import { useRoom, useRoomPeople } from '@/lib/queries';
import { openAnyUpi, openInApp, payLink, UPI_APPS } from '@/lib/upi';
import { makePayStyles } from '@/styles/pay';
import { useTheme } from '@/styles/theme';

const MIN_UPI_PAISE = 100; // ₹1
const MAX_UPI_PAISE = 10_000_000; // ₹1,00,000

export default function PayScreen() {
  const c = useTheme();
  const styles = useMemo(() => makePayStyles(c), [c]);

  const { ready } = useGuard();
  const params = useLocalSearchParams<{
    roomId?: string;
    to?: string;
    amount?: string;
  }>();
  const roomId = typeof params.roomId === 'string' ? params.roomId : '';
  const toUserId = typeof params.to === 'string' ? params.to : '';
  const initialPaise = Number(params.amount ?? 0);
  const router = useRouter();

  const { data: room } = useRoom(roomId);
  const {
    data: people,
    isLoading: peopleLoading,
    error: peopleError,
    refetch: refetchPeople,
  } = useRoomPeople(roomId);

  const receiver = useMemo(
    () => (people ?? []).find((p) => p.user_id === toUserId),
    [people, toUserId]
  );

  const hasInitialAmount = Number.isSafeInteger(initialPaise) && initialPaise > 0;
  const [requestId] = useState(() => newRequestId());
  const awaitingReturnRef = useRef(false);
  const noAppTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qrRef = useRef<{ toDataURL?: (cb: (data: string) => void) => void } | null>(null);
  const recordPayment = useRecordPayment(roomId);

  const [editingAmount, setEditingAmount] = useState(() => !hasInitialAmount);
  const [amountInput, setAmountInput] = useState(() =>
    hasInitialAmount ? toUpiAmount(initialPaise).replace(/\.00$/, '') : ''
  );
  const [savingQr, setSavingQr] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [upiError, setUpiError] = useState<string | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<{ paise: number; name: string; queued: boolean } | null>(
    null
  );

  function backToRoom() {
    router.replace({ pathname: '/room/[id]', params: { id: roomId } });
  }

  // Back from the "Recorded" screen goes to the room, never to Pay again.
  useEffect(() => {
    if (!recorded) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace({ pathname: '/room/[id]', params: { id: roomId } });
      return true;
    });
    return () => sub.remove();
  }, [recorded, roomId, router]);

  const isIosWeb =
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod/i.test(navigator.userAgent);

  function clearNoAppTimer() {
    if (noAppTimerRef.current) {
      clearTimeout(noAppTimerRef.current);
      noAppTimerRef.current = null;
    }
  }

  function startUpiWait() {
    awaitingReturnRef.current = true;
    clearNoAppTimer();
    noAppTimerRef.current = setTimeout(() => {
      noAppTimerRef.current = null;
      if (awaitingReturnRef.current) {
        awaitingReturnRef.current = false;
        setUpiError('No UPI app opened. Use the QR code or copy the UPI ID.');
      }
    }, 2000);
  }

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document === 'undefined') return;
      const onVis = () => {
        if (document.visibilityState === 'hidden') {
          clearNoAppTimer();
        } else if (document.visibilityState === 'visible' && awaitingReturnRef.current) {
          clearNoAppTimer();
          awaitingReturnRef.current = false;
          setCheckOpen(true);
        }
      };
      document.addEventListener('visibilitychange', onVis);
      return () => {
        clearNoAppTimer();
        document.removeEventListener('visibilitychange', onVis);
      };
    }

    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        clearNoAppTimer();
      } else if (awaitingReturnRef.current) {
        clearNoAppTimer();
        awaitingReturnRef.current = false;
        setCheckOpen(true);
      }
    });
    return () => {
      clearNoAppTimer();
      sub.remove();
    };
  }, []);

  const parsedPaise = evaluateAmount(amountInput);
  const amountValid =
    parsedPaise !== null &&
    parsedPaise >= MIN_UPI_PAISE &&
    parsedPaise <= MAX_UPI_PAISE;

  const roomName = room?.name ?? 'Room';
  const upiLink = useMemo(() => {
    if (!receiver?.upi_id || !receiver?.upi_name || !amountValid || parsedPaise === null) {
      return null;
    }
    try {
      return payLink(
        { upiId: receiver.upi_id, upiName: receiver.upi_name },
        parsedPaise,
        roomName
      );
    } catch {
      return null;
    }
  }, [receiver, amountValid, parsedPaise, roomName]);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2500);
  }

  async function handleCopyUpi() {
    if (!receiver?.upi_id) return;
    await Clipboard.setStringAsync(receiver.upi_id);
    showToast('Copied UPI ID');
  }

  async function handleSaveQr() {
    if (Platform.OS !== 'android' || !qrRef.current?.toDataURL || savingQr) return;
    setSavingQr(true);
    try {
      const perm = await requestPermissionsAsync(true);
      if (!perm.granted) {
        setUpiError('Allow photo permission to save the QR code.');
        return;
      }
      const b64 = await new Promise<string>((resolve) => {
        qrRef.current?.toDataURL?.((data) => resolve(data));
      });
      const raw = atob(b64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        bytes[i] = raw.charCodeAt(i);
      }
      const file = new File(Paths.cache, `hisaab-qr-${requestId}.png`);
      file.create({ overwrite: true });
      file.write(bytes);
      await Asset.create(file.uri);
      showToast('Saved QR to gallery');
    } catch {
      setUpiError('Could not save the QR code. Try taking a screenshot.');
    } finally {
      setSavingQr(false);
    }
  }

  async function handleOpenAnyUpi() {
    if (!upiLink) return;
    setUpiError(null);
    const res = await openAnyUpi(upiLink);
    if (res.ok) {
      startUpiWait();
    } else if (res.error) {
      setUpiError(res.error);
    }
  }

  function finishAmount() {
    if (parsedPaise !== null) setAmountInput(toUpiAmount(parsedPaise).replace(/\.00$/, ''));
    setEditingAmount(false);
  }

  if (recorded) {
    return (
      <SafeAreaView style={styles.recordedSafe} edges={['top', 'bottom']}>
        <Stack.Screen options={{ gestureEnabled: false }} />
        <StatusBar style="dark" />
        <View style={styles.recordedBody} accessibilityLiveRegion="polite">
          <View style={styles.recordedBadge}>
            <Check size={48} strokeWidth={3} color={c.positive} />
          </View>
          <Text style={styles.recordedTitle} accessibilityRole="header">
            {recorded.queued ? 'Saved' : 'Recorded'}
          </Text>
          <Text style={styles.recordedAmount}>{formatINR(recorded.paise)}</Text>
          <Text style={styles.recordedNote}>
            {recorded.queued
              ? `You're offline. We'll tell ${recorded.name} when you're back online.`
              : `Waiting for ${recorded.name} to confirm they got it.`}
          </Text>
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.recordedButton,
            pressed && { opacity: 0.85 },
            Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
          ]}
          onPress={backToRoom}
          accessibilityRole="button"
        >
          <Text style={styles.recordedButtonText}>Back to room</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!ready || peopleLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Pay" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <View style={styles.amountCard}>
                <Skeleton width={80} height={14} />
                <Skeleton width={160} height={36} />
              </View>
              <Card>
                <Skeleton width="60%" height={20} />
                <Skeleton width="45%" height={16} />
              </Card>
              <Card>
                <Skeleton width="100%" height={48} />
                <Skeleton width={220} height={220} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (peopleError && !people) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Pay" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <LoadError message={dbErrorText(peopleError)} onRetry={() => void refetchPeople()} />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!receiver) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Pay" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <EmptyState
                icon={<UserX size={28} strokeWidth={2} color={c.textMuted} />}
                title="Person not found"
                body="Go back to balances and pick who you want to pay."
                actionLabel="Back"
                onAction={() => goBack()}
              />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!receiver.upi_id) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader title="Pay" />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <EmptyState
                icon={<QrCode size={28} strokeWidth={2} color={c.textMuted} />}
                title={`${receiver.display_name} has not added a UPI ID`}
                body="You can pay them outside the app or in cash and have them record it."
                actionLabel="Back"
                onAction={() => goBack()}
              />
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const showDifferentBankName =
    Boolean(receiver.upi_name) &&
    receiver.upi_name!.trim().toLowerCase() !== receiver.display_name.trim().toLowerCase();
  const showOpenUpi = Platform.OS !== 'web' || isIosWeb;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title="Pay" />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {/* 1. Amount */}
            <View style={styles.amountCard}>
              <Text style={styles.amountEyebrow}>Paying {receiver.display_name}</Text>
              <AmountDisplay
                expression={amountInput}
                label="Payment amount"
                onPress={() => setEditingAmount(true)}
              />
              {editingAmount ? null : (
                <View style={styles.amountLinksRow}>
                  <Pressable
                    style={styles.linkBtn}
                    onPress={() => setEditingAmount(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Change amount"
                  >
                    <Text style={styles.linkText}>Change amount</Text>
                  </Pressable>
                  {amountValid && parsedPaise !== null && parsedPaise % 100 !== 0 ? (
                    <Pressable
                      style={styles.linkBtn}
                      onPress={() => {
                        const rounded = Math.min(
                          MAX_UPI_PAISE,
                          Math.max(MIN_UPI_PAISE, Math.round(parsedPaise / 100) * 100)
                        );
                        setAmountInput(String(rounded / 100));
                      }}
                    >
                      <Text style={styles.linkText}>
                        Round to{' '}
                        {formatINR(
                          Math.min(
                            MAX_UPI_PAISE,
                            Math.max(MIN_UPI_PAISE, Math.round(parsedPaise / 100) * 100)
                          )
                        )}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )}

              {!amountValid ? (
                <ErrorNote>UPI payments must be between ₹1 and ₹1,00,000.</ErrorNote>
              ) : null}
            </View>

            {/* 2. Single payee block: name + UPI ID once */}
            <Card>
              <View style={styles.payeeTopRow}>
                <Avatar userId={receiver.user_id} name={receiver.display_name} size={44} />
                <View style={styles.payeeTextCol}>
                  <Text style={styles.payeeName}>{receiver.display_name}</Text>
                  <Text style={styles.payeeUpi} selectable>
                    {receiver.upi_id}
                  </Text>
                  {showDifferentBankName ? (
                    <Text style={styles.payeeBankName}>
                      UPI account name: {receiver.upi_name}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Text style={styles.checkNameNote}>
                Check this name in your UPI app before you pay.
              </Text>
            </Card>

            {/* 3. Primary Open UPI app (hidden on desktop web) */}
            {showOpenUpi ? <Text style={styles.sectionLabel}>Pay in a UPI app</Text> : null}
            {showOpenUpi || upiError ? (
            <Card>
              {showOpenUpi ? (
                <>
                  <Button
                    label="Open UPI app"
                    variant="primary"
                    icon={<ExternalLink size={20} strokeWidth={2} color={c.onPrimary} />}
                    disabled={!upiLink}
                    onPress={() => void handleOpenAnyUpi()}
                    fullWidth
                  />

                  {Platform.OS === 'android' ? (
                    <View style={styles.appsGrid}>
                      {UPI_APPS.map((app) => (
                        <Pressable
                          key={app.key}
                          style={({ pressed }) => [
                            styles.appBtn,
                            pressed && styles.appBtnPressed,
                            !upiLink && styles.disabled,
                          ]}
                          disabled={!upiLink || parsedPaise === null}
                          onPress={async () => {
                            if (!upiLink || !receiver.upi_id || parsedPaise === null) return;
                            setUpiError(null);
                            const res = await openInApp(
                              app,
                              upiLink,
                              receiver.upi_id,
                              parsedPaise,
                              showToast
                            );
                            if (res.ok) {
                              startUpiWait();
                            } else if (res.error) {
                              setUpiError(res.error);
                            }
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Open ${app.label}`}
                        >
                          <Text style={styles.appBtnText}>{app.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}

                  {isIosWeb ? (
                    <Text style={styles.helper}>
                      GPay and PhonePe may refuse links on iPhone. Use the QR code or Copy UPI ID below if it does not open.
                    </Text>
                  ) : null}
                </>
              ) : null}

              {upiError ? <ErrorNote>{upiError}</ErrorNote> : null}
            </Card>
            ) : null}

            {/* 4. QR code and Copy UPI ID */}
            <Text style={styles.sectionLabel}>Or scan the QR code or copy the UPI ID</Text>
            <Card>
              <View style={styles.qrWrap}>
                {upiLink ? (
                  <>
                    <View style={styles.qrBox}>
                      <QRCode
                        value={upiLink}
                        size={220}
                        getRef={(ref) => {
                          qrRef.current = ref;
                        }}
                      />
                    </View>
                    <Text style={styles.helper}>Scan from any UPI app</Text>
                  </>
                ) : (
                  <Text style={styles.helper}>
                    Enter a valid amount (₹1 to ₹1,00,000) to generate a QR code.
                  </Text>
                )}

                <View style={styles.qrActions}>
                  <Button
                    label="Copy UPI ID"
                    variant="secondary"
                    icon={<Copy size={18} strokeWidth={2} color={c.text} />}
                    onPress={() => void handleCopyUpi()}
                    fullWidth
                  />
                  {Platform.OS === 'android' && upiLink ? (
                    <Button
                      label={savingQr ? 'Saving…' : 'Save QR to gallery'}
                      variant="secondary"
                      icon={<Download size={18} strokeWidth={2} color={c.text} />}
                      loading={savingQr}
                      disabled={savingQr}
                      onPress={() => void handleSaveQr()}
                      fullWidth
                    />
                  ) : null}
                </View>
              </View>
            </Card>

            {/* 5. Record confirmation */}
            <Button
              label="I've paid"
              variant="secondary"
              disabled={!amountValid}
              onPress={() => {
                setRecordError(null);
                setCheckOpen(true);
              }}
              accessibilityLabel="Mark payment as sent"
              fullWidth
            />

            <Text style={styles.helper}>
              Paid in cash? Ask {receiver.display_name} to record it.
            </Text>
          </ScrollView>

          {editingAmount ? (
            <View style={styles.padFooter}>
              <AmountPad onChange={setAmountInput} disabled={checkOpen} />
              <Button label="Done" variant="primary" onPress={finishAmount} fullWidth />
            </View>
          ) : null}

          {toast ? (
            <View style={styles.toastOverlay}>
              <Toast text={toast} />
            </View>
          ) : null}
        </View>
      </View>

      <PaymentCheckSheet
        open={checkOpen}
        amountPaise={parsedPaise ?? 0}
        receiverName={receiver.display_name}
        loading={recordPayment.isPending}
        error={recordError}
        onClose={() => setCheckOpen(false)}
        onConfirmPaid={async () => {
          if (!amountValid || parsedPaise === null || recordPayment.isPending) return;
          setRecordError(null);
          try {
            const result = await recordPayment.mutateAsync({
              to_user: toUserId,
              amount_paise: parsedPaise,
              method: 'upi',
              client_request_id: requestId,
            });
            setCheckOpen(false);
            setRecorded({
              paise: parsedPaise,
              name: receiver.display_name,
              queued: result === QUEUED,
            });
          } catch (e) {
            setRecordError(dbErrorText(e));
          }
        }}
      />
    </SafeAreaView>
  );
}
