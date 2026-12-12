import { useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { formatINR } from '@/lib/money';
import { colors, radius, spacing, typography, type ThemeColors } from '@/styles/theme';

type Props = {
  open: boolean;
  amountPaise: number;
  receiverName: string;
  loading: boolean;
  error: string | null;
  onConfirmPaid: () => void;
  onClose: () => void;
};

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    sheet: {
      width: '100%',
      maxWidth: 560,
      backgroundColor: c.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      padding: spacing.xl,
      gap: spacing.md,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: radius.full,
      backgroundColor: c.border,
      alignSelf: 'center',
    },
    title: {
      ...typography.title,
      color: c.text,
    },
    subtitle: {
      ...typography.body,
      color: c.textMuted,
      fontVariant: ['tabular-nums'],
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    primaryButton: {
      backgroundColor: c.primary,
      borderRadius: radius.button,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryButtonPressed: {
      backgroundColor: c.primaryPressed,
    },
    primaryButtonText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryRow: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    secondaryButton: {
      flex: 1,
      backgroundColor: c.surface,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryButtonText: {
      ...typography.label,
      color: c.text,
    },
    disabled: {
      opacity: 0.4,
    },
  });
}

export function PaymentCheckSheet({
  open,
  amountPaise,
  receiverName,
  loading,
  error,
  onConfirmPaid,
  onClose,
}: Props) {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeStyles(c), [c]);

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!loading) onClose();
      }}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={() => {
            if (!loading) onClose();
          }}
        />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>Did your payment go through?</Text>
          <Text style={styles.subtitle}>
            {formatINR(amountPaise)} to {receiverName}
          </Text>

          {error ? (
            <Text style={styles.errorText} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
              loading && styles.disabled,
            ]}
            onPress={onConfirmPaid}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel="Yes, I paid"
          >
            {loading ? (
              <ActivityIndicator color={c.onPrimary} />
            ) : (
              <Text style={styles.primaryButtonText}>Yes, I paid</Text>
            )}
          </Pressable>

          <View style={styles.secondaryRow}>
            <Pressable
              style={styles.secondaryButton}
              onPress={onClose}
              disabled={loading}
            >
              <Text style={styles.secondaryButtonText}>No, it failed</Text>
            </Pressable>
            <Pressable
              style={styles.secondaryButton}
              onPress={onClose}
              disabled={loading}
            >
              <Text style={styles.secondaryButtonText}>Not yet</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
