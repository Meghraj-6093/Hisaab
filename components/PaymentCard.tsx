import { Banknote, Smartphone } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Skeleton } from '@/components/ui';
import { dbErrorText } from '@/lib/errors';
import { formatINR } from '@/lib/money';
import { useCancelPayment, useConfirmPayment } from '@/lib/mutations';
import { radius, shadows, spacing, tabularNums, typography, useTheme, type ThemeColors } from '@/styles/theme';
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
      maxWidth: '88%',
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
      ...shadows.card,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      flexWrap: 'wrap',
    },
    methodRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    methodText: {
      ...typography.caption,
      color: c.textMuted,
    },
    chip: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.full,
      backgroundColor: c.structure,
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
      ...tabularNums,
      color: c.text,
    },
    actionsRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: 2,
    },
    actionSlot: {
      flex: 1,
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
    dialogBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    dialogCard: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: c.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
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
  const c = useTheme();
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
          <View style={{ gap: spacing.xs }} accessibilityLabel="Loading payment">
            <Skeleton width="40%" height={12} />
          </View>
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

  const MethodIcon = payment.method === 'cash' ? Banknote : Smartphone;

  return (
    <View
      style={[
        styles.wrap,
        fullWidth ? styles.wrapFull : mine ? styles.wrapMine : styles.wrapOther,
      ]}
    >
      <View style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.methodRow}>
            <MethodIcon size={16} strokeWidth={2} color={c.textMuted} />
            <Text style={styles.methodText}>
              {payment.method === 'cash' ? 'Cash' : 'UPI'}
            </Text>
          </View>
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
            <View style={styles.actionSlot}>
              <Button
                label="Not received"
                variant="secondary"
                disabled={busy}
                onPress={() => setConfirmDialog('reject')}
                fullWidth
              />
            </View>
            <View style={styles.actionSlot}>
              <Button
                label="Got it"
                variant="primary"
                loading={confirmPayment.isPending}
                disabled={busy}
                onPress={() => void handleGotIt()}
                fullWidth
              />
            </View>
          </View>
        ) : null}

        {isPending && isPayer ? (
          <View style={styles.actionsRow}>
            <View style={styles.actionSlot}>
              <Button
                label="Cancel payment"
                variant="secondary"
                disabled={busy}
                onPress={() => setConfirmDialog('cancel')}
                fullWidth
              />
            </View>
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
          <Pressable
            style={styles.dialogBackdrop}
            onPress={() => setConfirmDialog(null)}
          />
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
              <View style={styles.actionSlot}>
                <Button
                  label="Keep"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => setConfirmDialog(null)}
                  fullWidth
                />
              </View>
              <View style={styles.actionSlot}>
                <Button
                  label={confirmDialog === 'reject' ? 'Not received' : 'Cancel payment'}
                  variant="dangerSolid"
                  loading={busy}
                  disabled={busy}
                  onPress={() => void handleConfirmDialog()}
                  fullWidth
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
