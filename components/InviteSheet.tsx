import * as Clipboard from 'expo-clipboard';
import { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { colors, radius, spacing, typography, type ThemeColors } from '@/styles/theme';
import type { Room } from '@/types/db';

type Props = {
  room: Pick<Room, 'id' | 'name' | 'emoji' | 'invite_code'> | null;
  onClose: () => void;
  onOpenRoom?: (roomId: string) => void;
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
      gap: spacing.lg,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: radius.full,
      backgroundColor: c.border,
      alignSelf: 'center',
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    title: {
      ...typography.title,
      color: c.text,
    },
    closeBtn: {
      minWidth: 48,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeText: {
      ...typography.label,
      color: c.textMuted,
    },
    subtitle: {
      ...typography.body,
      color: c.textMuted,
    },
    codeBox: {
      backgroundColor: c.surfaceAlt,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: c.border,
      paddingVertical: spacing.xl,
      paddingHorizontal: spacing.lg,
      alignItems: 'center',
      gap: spacing.xs,
    },
    codeText: {
      fontSize: 32,
      lineHeight: 38,
      fontWeight: '700',
      letterSpacing: 6,
      color: c.text,
    },
    linkText: {
      ...typography.caption,
      color: c.textMuted,
      textAlign: 'center',
    },
    row: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    primaryButton: {
      flex: 1,
      backgroundColor: c.primary,
      borderRadius: radius.button,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    primaryButtonPressed: {
      backgroundColor: c.primaryPressed,
    },
    primaryButtonText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryButton: {
      flex: 1,
      backgroundColor: c.surface,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    secondaryButtonText: {
      ...typography.label,
      color: c.text,
    },
    openRoomButton: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    openRoomText: {
      ...typography.label,
      color: c.primary,
    },
    toast: {
      ...typography.caption,
      color: c.positive,
      textAlign: 'center',
    },
  });
}

export function InviteSheet({ room, onClose, onOpenRoom }: Props) {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeStyles(c), [c]);

  const [feedback, setFeedback] = useState<string | null>(null);

  if (!room) return null;

  const siteUrl = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
  const inviteLink = siteUrl ? `${siteUrl}/join.html?code=${room.invite_code}` : '';
  const shareMessage = inviteLink
    ? `Join my room ${room.emoji} ${room.name} on Hisaab: ${inviteLink}  Code: ${room.invite_code}`
    : `Join my room ${room.emoji} ${room.name} on Hisaab. Code: ${room.invite_code}`;

  function showToast(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2500);
  }

  async function handleCopyCode() {
    if (!room) return;
    await Clipboard.setStringAsync(room.invite_code);
    showToast('Code copied');
  }

  async function handleShare() {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ text: shareMessage, url: inviteLink || undefined });
          return;
        } catch {
          // User cancelled or share failed; fall back to clipboard.
        }
      }
      await Clipboard.setStringAsync(shareMessage);
      showToast('Invite copied');
      return;
    }

    await Share.share({ message: shareMessage });
  }

  return (
    <Modal visible={Boolean(room)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>Invite friends</Text>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          <Text style={styles.subtitle}>
            Share this code or link for {room.emoji} {room.name}.
          </Text>

          <View style={styles.codeBox}>
            <Text style={styles.codeText} selectable>
              {room.invite_code}
            </Text>
            {inviteLink ? <Text style={styles.linkText}>{inviteLink}</Text> : null}
          </View>

          {feedback ? (
            <Text style={styles.toast} accessibilityLiveRegion="polite">
              {feedback}
            </Text>
          ) : null}

          <View style={styles.row}>
            <Pressable
              style={styles.secondaryButton}
              onPress={() => void handleCopyCode()}
              accessibilityRole="button"
              accessibilityLabel="Copy code"
            >
              <Text style={styles.secondaryButtonText}>Copy code</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
              ]}
              onPress={() => void handleShare()}
              accessibilityRole="button"
              accessibilityLabel="Share invite"
            >
              <Text style={styles.primaryButtonText}>Share invite</Text>
            </Pressable>
          </View>

          {onOpenRoom ? (
            <Pressable
              style={styles.openRoomButton}
              onPress={() => onOpenRoom(room.id)}
              accessibilityRole="button"
              accessibilityLabel="Open room"
            >
              <Text style={styles.openRoomText}>Open room</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
