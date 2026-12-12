import * as Clipboard from 'expo-clipboard';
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

  const [requestId] = useState(() => newRequestId());
  const awaitingReturnRef = useRef(false);
  const recordPayment = useRecordPayment(roomId);

  const [editingAmount, setEditingAmount] = useState(false);
  const [amountInput, setAmountInput] = useState(() =>
    Number.isSafeInteger(initialPaise) && initialPaise > 0
      ? toUpiAmount(initialPaise).replace(/\.00$/, '')
      : '1'
  );
  const [toast, setToast] = useState<string | null>(null);
  const [upiError, setUpiError] = useState<string | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document === 'undefined') return;
      const onVis = () => {
        if (document.visibilityState === 'visible' && awaitingReturnRef.current) {
          awaitingReturnRef.current = false;
          setCheckOpen(true);
        }
      };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && awaitingReturnRef.current) {
        awaitingReturnRef.current = false;
        setCheckOpen(true);
      }
    });
    return () => sub.remove();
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
                        : 'Invalid amount'}
                    </Text>
                    <Pressable onPress={() => setEditingAmount(true)}>
                      <Text style={styles.changeLink}>Change amount</Text>
                    </Pressable>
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
                              awaitingReturnRef.current = true;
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
                          awaitingReturnRef.current = true;
                        } else if (res.error) {
                          setUpiError(res.error);
                        }
                      }}
                    >
                      <Text style={styles.primaryButtonText}>Other UPI app</Text>
                    </Pressable>
                  </>
                ) : (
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
                          awaitingReturnRef.current = true;
                        } else if (res.error) {
                          setUpiError(res.error);
                        }
                      }}
                    >
                      <Text style={styles.primaryButtonText}>Open UPI app</Text>
                    </Pressable>
                    <Text style={styles.helper}>
                      GPay and PhonePe may refuse links on iPhone. Use the QR code or Copy UPI ID if it doesn't open.
                    </Text>
                  </>
                )}

                {upiError ? <Text style={styles.errorText}>{upiError}</Text> : null}
              </View>

              {upiLink ? (
                <View style={styles.card}>
                  <View style={styles.qrWrap}>
                    <View style={styles.qrBox}>
                      <QRCode value={upiLink} size={220} />
                    </View>
                    <Text style={styles.helper}>Scan from any UPI app</Text>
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
