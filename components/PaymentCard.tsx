import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { dbErrorText } from '@/lib/errors';
import { formatINR } from '@/lib/money';
import { useCancelPayment, useConfirmPayment } from '@/lib/mutations';
import { colors, radius, spacing, typography, type ThemeColors } from '@/styles/theme';
import type { Payment } from '@/types/db';

type Props = {
  payment: Payment | undefined;
  fallbackText?: string;
  myUserId: string | null | undefined;
  fromName: string;
  toName: string;
  mine?: boolean;
  fullWidth?: boolean;
};

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    wrap: {
      marginVertical: spacing.xs,
      maxWidth: '86%',
    },
    wrapFull: {
      maxWidth: '100%',
      width: '100%',
    },
    wrapMine: {
      alignSelf: 'flex-end',
    },
    wrapOther: {
      alignSelf: 'flex-start',
    },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.md,
      gap: spacing.sm,
      minWidth: 230,
    },
    cardMine: {
      borderColor: c.primary,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    methodText: {
      ...typography.caption,
      color: c.textMuted,
    },
    chip: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.full,
      backgroundColor: c.surfaceAlt,
    },
    chipPending: {
      ...typography.micro,
      color: c.warning,
    },
    chipConfirmed: {
      ...typography.micro,
      color: c.positive,
    },
    chipRejected: {
      ...typography.micro,
      color: c.danger,
    },
    chipCancelled: {
      ...typography.micro,
      color: c.textMuted,
    },
    title: {
      ...typography.bodyStrong,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    actionsRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: 2,
    },
    gotItBtn: {
      flex: 1,
      height: 40,
      borderRadius: radius.button,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    gotItText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryBtn: {
      flex: 1,
      height: 40,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    secondaryText: {
      ...typography.label,
      color: c.text,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    dialogOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.lg,
    },
    dialogCard: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: c.surface,
      borderRadius: radius.card,
      padding: spacing.xl,
      gap: spacing.lg,
    },
    dialogTitle: {
      ...typography.heading,
      color: c.text,
    },
    dialogBody: {
      ...typography.body,
      color: c.textMuted,
    },
    dialogBtns: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    dialogDangerBtn: {
      flex: 1,
      height: 48,
      borderRadius: radius.button,
      backgroundColor: c.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dialogDangerText: {
      ...typography.label,
      color: c.onDanger,
    },
  });
}

export function PaymentCard({
  payment,
  fallbackText,
  myUserId,
  fromName,
  toName,
  mine = false,
  fullWidth = false,
}: Props) {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeStyles(c), [c]);

  const confirmPayment = useConfirmPayment(payment?.room_id ?? '');
  const cancelPayment = useCancelPayment(payment?.room_id ?? '');

  const [confirmDialog, setConfirmDialog] = useState<'reject' | 'cancel' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!payment) {
    return (
      <View
        style={[
          styles.wrap,
          fullWidth ? styles.wrapFull : mine ? styles.wrapMine : styles.wrapOther,
        ]}
      >
        <View style={styles.card}>
          <Text style={styles.title}>{fallbackText ?? 'Payment'}</Text>
          <Text style={styles.methodText}>Loading…</Text>
        </View>
      </View>
    );
  }

  const isReceiver = payment.to_user === myUserId;
  const isPayer = payment.from_user === myUserId;
  const isPending = payment.status === 'pending';
  const busy = confirmPayment.isPending || cancelPayment.isPending;

  const amtText = formatINR(payment.amount_paise);
  const headline =
    payment.method === 'cash'
      ? `${isReceiver ? 'You' : toName} got ${amtText} cash from ${isPayer ? 'you' : fromName}`
      : `${isPayer ? 'You' : fromName} paid ${isReceiver ? 'you' : toName} ${amtText} · UPI`;

  const statusText =
    payment.status === 'pending'
      ? `Waiting for ${isReceiver ? 'you' : toName}`
      : payment.status === 'confirmed'
      ? 'Confirmed'
      : payment.status === 'rejected'
      ? 'Not received'
      : 'Cancelled';

  const statusStyle =
    payment.status === 'confirmed'
      ? styles.chipConfirmed
      : payment.status === 'rejected'
      ? styles.chipRejected
      : payment.status === 'pending'
      ? styles.chipPending
      : styles.chipCancelled;

  async function handleGotIt() {
    if (!payment || busy) return;
    setActionError(null);
    try {
      await confirmPayment.mutateAsync({ paymentId: payment.id, accepted: true });
    } catch (e) {
      setActionError(dbErrorText(e));
    }
  }

  async function handleConfirmDialog() {
    if (!payment || busy || !confirmDialog) return;
    setActionError(null);
    try {
      if (confirmDialog === 'reject') {
        await confirmPayment.mutateAsync({ paymentId: payment.id, accepted: false });
      } else {
        await cancelPayment.mutateAsync({ paymentId: payment.id });
      }
      setConfirmDialog(null);
    } catch (e) {
      setConfirmDialog(null);
      setActionError(dbErrorText(e));
    }
  }

  return (
    <View
      style={[
        styles.wrap,
        fullWidth ? styles.wrapFull : mine ? styles.wrapMine : styles.wrapOther,
      ]}
    >
      <View style={[styles.card, mine && !fullWidth && styles.cardMine]}>
        <View style={styles.topRow}>
          <Text style={styles.methodText}>
            {payment.method === 'cash' ? 'Cash' : 'UPI'}
          </Text>
          <View style={styles.chip}>
            <Text style={statusStyle}>{statusText}</Text>
          </View>
        </View>

        <Text style={styles.title}>{headline}</Text>

        {actionError ? (
          <Text style={styles.errorText} accessibilityLiveRegion="polite">
            {actionError}
          </Text>
        ) : null}

        {isPending && isReceiver ? (
          <View style={styles.actionsRow}>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => setConfirmDialog('reject')}
              disabled={busy}
            >
              <Text style={styles.secondaryText}>Not received</Text>
            </Pressable>
            <Pressable
              style={styles.gotItBtn}
              onPress={() => void handleGotIt()}
              disabled={busy}
            >
              {confirmPayment.isPending ? (
                <ActivityIndicator color={c.onPrimary} />
              ) : (
                <Text style={styles.gotItText}>Got it</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {isPending && isPayer ? (
          <View style={styles.actionsRow}>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => setConfirmDialog('cancel')}
              disabled={busy}
            >
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <Modal
        visible={confirmDialog !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDialog(null)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>
              {confirmDialog === 'reject'
                ? 'Did the money not arrive?'
                : 'Cancel this payment?'}
            </Text>
            <Text style={styles.dialogBody}>
              {confirmDialog === 'reject'
                ? `${fromName} will be told the ${amtText} payment was not received.`
                : `This marks your ${amtText} payment to ${toName} as cancelled.`}
            </Text>
            <View style={styles.dialogBtns}>
              <Pressable
                style={[styles.secondaryBtn, { height: 48 }]}
                onPress={() => setConfirmDialog(null)}
                disabled={busy}
              >
                <Text style={styles.secondaryText}>Keep</Text>
              </Pressable>
              <Pressable
                style={styles.dialogDangerBtn}
                onPress={() => void handleConfirmDialog()}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color={c.onDanger} />
                ) : (
                  <Text style={styles.dialogDangerText}>
                    {confirmDialog === 'reject' ? 'Not received' : 'Cancel payment'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
