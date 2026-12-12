import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PaymentCheckSheet } from '@/components/PaymentCheckSheet';
import { dbErrorText } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import { newRequestId } from '@/lib/ids';
import { formatINR, parseRupeesToPaise, toUpiAmount } from '@/lib/money';
import { useRecordPayment } from '@/lib/mutations';
import { useRoom, useRoomPeople } from '@/lib/queries';
import { openAnyUpi, openInApp, payLink, UPI_APPS } from '@/lib/upi';
import { makePayStyles } from '@/styles/pay';
import { colors } from '@/styles/theme';

const MIN_UPI_PAISE = 100; // ₹1
const MAX_UPI_PAISE = 10_000_000; // ₹1,00,000

export default function PayScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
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
  const { data: people, isLoading: peopleLoading } = useRoomPeople(roomId);

  const receiver = useMemo(
    () => (people ?? []).find((p) => p.user_id === toUserId),
    [people, toUserId]
  );

  const hasInitialAmount = Number.isSafeInteger(initialPaise) && initialPaise > 0;
  const [requestId] = useState(() => newRequestId());
  const awaitingReturnRef = useRef(false);
  const noAppTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  const parsedPaise = parseRupeesToPaise(amountInput);
  const amountValid =
    parsedPaise !== null &&
    parsedPaise >= MIN_UPI_PAISE &&
    parsedPaise <= MAX_UPI_PAISE;

  const upiLink = useMemo(() => {
    if (!receiver?.upi_id || !receiver?.upi_name || !amountValid || parsedPaise === null) {
      return null;
    }
    try {
      return payLink(
        { upiId: receiver.upi_id, upiName: receiver.upi_name },
        parsedPaise,
        room?.name ?? 'Room'
      );
    } catch {
      return null;
    }
  }, [receiver, amountValid, parsedPaise, room?.name]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  async function handleCopyUpi() {
    if (!receiver?.upi_id) return;
    await Clipboard.setStringAsync(receiver.upi_id);
    showToast(`Copied ${receiver.upi_id}`);
  }

  async function handleSaveQr() {
    if (Platform.OS !== 'android' || !qrRef.current?.toDataURL || savingQr) return;
    setSavingQr(true);
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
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
      const file = new File(Paths.cache, `hisaab-qr-${Date.now()}.png`);
      file.create({ overwrite: true });
      file.write(bytes);
      await MediaLibrary.saveToLibraryAsync(file.uri);
      showToast('Saved QR to gallery');
    } catch {
      setUpiError("Couldn't save the QR code. Try taking a screenshot.");
    } finally {
      setSavingQr(false);
    }
  }

  if (!ready || peopleLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={c.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrapper}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Pay</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {!receiver?.upi_id ? (
            <View style={styles.card}>
              <Text style={styles.payeeName}>
                {receiver?.display_name ?? 'This member'} hasn't added a UPI ID
              </Text>
              <Text style={styles.helper}>
                You can pay them outside the app or in cash.
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.amountCard}>
                {editingAmount ? (
                  <>
                    <View style={styles.amountEditRow}>
                      <Text style={styles.rupeePrefix}>₹</Text>
                      <TextInput
                        style={styles.amountInput}
                        value={amountInput}
                        onChangeText={setAmountInput}
                        keyboardType="decimal-pad"
                        inputMode="decimal"
                        autoFocus
                      />
                    </View>
                    <Pressable onPress={() => setEditingAmount(false)}>
                      <Text style={styles.changeLink}>Done</Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text style={styles.amountBig}>
                      {amountValid && parsedPaise !== null
                        ? formatINR(parsedPaise)
                        : 'Enter amount'}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
                      <Pressable onPress={() => setEditingAmount(true)}>
                        <Text style={styles.changeLink}>Change amount</Text>
                      </Pressable>
                      {amountValid && parsedPaise !== null && parsedPaise % 100 !== 0 ? (
                        <Pressable
                          onPress={() => {
                            const rounded = Math.min(
                              MAX_UPI_PAISE,
                              Math.max(MIN_UPI_PAISE, Math.round(parsedPaise / 100) * 100)
                            );
                            setAmountInput(String(rounded / 100));
                          }}
                        >
                          <Text style={styles.changeLink}>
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
                  </>
                )}
                {!amountValid ? (
                  <Text style={styles.errorText}>
                    UPI payments must be between ₹1 and ₹1,00,000.
                  </Text>
                ) : null}
              </View>

              <View style={styles.card}>
                <Text style={styles.payeeName}>
                  Paying {receiver.upi_name} ({receiver.upi_id})
                </Text>
                <Text style={styles.payeeUpi}>{receiver.display_name}</Text>
                <Text style={styles.checkNameNote}>
                  Check this name in your UPI app before you pay.
                </Text>
                <Pressable
                  style={styles.secondaryButton}
                  onPress={() => void handleCopyUpi()}
                >
                  <Text style={styles.secondaryButtonText}>Copy UPI ID</Text>
                </Pressable>
                {toast ? <Text style={styles.toast}>{toast}</Text> : null}
              </View>

              <View style={styles.card}>
                {Platform.OS === 'android' ? (
                  <>
                    <View style={styles.appsGrid}>
                      {UPI_APPS.map((app) => (
                        <Pressable
                          key={app.key}
                          style={[styles.appBtn, !upiLink && styles.disabled]}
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
                        >
                          <Text style={styles.appBtnText}>{app.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Pressable
                      style={({ pressed }) => [
                        styles.primaryButton,
                        pressed && styles.primaryButtonPressed,
                        !upiLink && styles.disabled,
                      ]}
                      disabled={!upiLink}
                      onPress={async () => {
                        if (!upiLink) return;
                        setUpiError(null);
                        const res = await openAnyUpi(upiLink);
                        if (res.ok) {
                          startUpiWait();
                        } else if (res.error) {
                          setUpiError(res.error);
                        }
                      }}
                    >
                      <Text style={styles.primaryButtonText}>Other UPI app</Text>
                    </Pressable>
                  </>
                ) : Platform.OS !== 'web' || isIosWeb ? (
                  <>
                    <Pressable
                      style={({ pressed }) => [
                        styles.primaryButton,
                        pressed && styles.primaryButtonPressed,
                        !upiLink && styles.disabled,
                      ]}
                      disabled={!upiLink}
                      onPress={async () => {
                        if (!upiLink) return;
                        setUpiError(null);
                        const res = await openAnyUpi(upiLink);
                        if (res.ok) {
                          startUpiWait();
                        } else if (res.error) {
                          setUpiError(res.error);
                        }
                      }}
                    >
                      <Text style={styles.primaryButtonText}>Open UPI app</Text>
                    </Pressable>
                    {isIosWeb ? (
                      <Text style={styles.helper}>
                        GPay and PhonePe may refuse links on iPhone. Use the QR code or Copy UPI ID if it doesn't open.
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.helper}>
                    Scan the QR code below with your phone's UPI app, or copy the UPI ID above.
                  </Text>
                )}

                {upiError ? <Text style={styles.errorText}>{upiError}</Text> : null}
              </View>

              {upiLink ? (
                <View style={styles.card}>
                  <View style={styles.qrWrap}>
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
                    {Platform.OS === 'android' ? (
                      <Pressable
                        style={styles.secondaryButton}
                        onPress={() => void handleSaveQr()}
                        disabled={savingQr}
                      >
                        <Text style={styles.secondaryButtonText}>
                          {savingQr ? 'Saving…' : 'Save QR to gallery'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ) : null}

              <Pressable
                style={[styles.secondaryButton, !amountValid && styles.disabled]}
                disabled={!amountValid}
                onPress={() => {
                  setRecordError(null);
                  setCheckOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="I've paid"
              >
                <Text style={styles.secondaryButtonText}>I've paid</Text>
              </Pressable>

              <Text style={styles.helper}>
                Paid in cash? Ask {receiver.display_name} to record it.
              </Text>
            </>
          )}
        </ScrollView>
      </View>

      <PaymentCheckSheet
        open={checkOpen}
        amountPaise={parsedPaise ?? 0}
        receiverName={receiver?.display_name ?? 'your friend'}
        loading={recordPayment.isPending}
        error={recordError}
        onClose={() => setCheckOpen(false)}
        onConfirmPaid={async () => {
          if (!amountValid || parsedPaise === null || recordPayment.isPending) return;
          setRecordError(null);
          try {
            await recordPayment.mutateAsync({
              to_user: toUserId,
              amount_paise: parsedPaise,
              method: 'upi',
              client_request_id: requestId,
            });
            setCheckOpen(false);
            showToast(`Marked as paid. Waiting for ${receiver?.display_name ?? 'them'} to confirm.`);
            router.replace({ pathname: '/room/[id]', params: { id: roomId } });
          } catch (e) {
            setRecordError(dbErrorText(e));
          }
        }}
      />
    </SafeAreaView>
  );
}
