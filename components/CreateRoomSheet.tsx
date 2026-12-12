import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { useCreateRoom } from '@/lib/mutations';
import { colors, radius, spacing, typography, type ThemeColors } from '@/styles/theme';
import type { Room } from '@/types/db';

const EMOJIS = ['🏖️', '🏠', '🍕', '✈️', '🎉', '🏕️', '🚗', '🎬', '⚽', '📚', '💼', '💸'];

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: (room: Room) => void;
  onProRequired?: (feature: ProFeature) => void;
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
    emojiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    emojiCell: {
      width: 48,
      height: 48,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emojiCellSelected: {
      borderColor: c.primary,
      borderWidth: 2,
      backgroundColor: c.bubbleMine,
    },
    emojiText: {
      fontSize: 22,
    },
    fieldGroup: {
      gap: spacing.xs,
    },
    labelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    label: {
      ...typography.label,
      color: c.text,
    },
    counter: {
      ...typography.caption,
      color: c.textMuted,
    },
    input: {
      height: 52,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      paddingHorizontal: spacing.md,
      ...typography.body,
      color: c.text,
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
    disabled: {
      opacity: 0.4,
    },
  });
}

export function CreateRoomSheet({ open, onClose, onCreated, onProRequired }: Props) {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeStyles(c), [c]);

  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('💸');
  const [error, setError] = useState<string | null>(null);
  const createRoom = useCreateRoom();

  const trimmed = name.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= 40;

  async function handleCreate() {
    if (!valid || createRoom.isPending) return;
    setError(null);
    try {
      const room = await createRoom.mutateAsync({ name: trimmed, emoji });
      setName('');
      setEmoji('💸');
      onCreated(room);
    } catch (e) {
      const feat = proFeatureFromError(e);
      if (feat && onProRequired) {
        onClose();
        onProRequired(feat);
        return;
      }
      setError(dbErrorText(e));
    }
  }

  function handleClose() {
    if (createRoom.isPending) return;
    setError(null);
    onClose();
  }

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>New room</Text>
            <Pressable style={styles.closeBtn} onPress={handleClose} accessibilityLabel="Close">
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          <View style={styles.emojiGrid}>
            {EMOJIS.map((em) => {
              const selected = emoji === em;
              return (
                <Pressable
                  key={em}
                  style={[styles.emojiCell, selected && styles.emojiCellSelected]}
                  onPress={() => setEmoji(em)}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${em}`}
                >
                  <Text style={styles.emojiText}>{em}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Room name</Text>
              <Text style={styles.counter}>{trimmed.length}/40</Text>
            </View>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={(t) => {
                setName(t);
                if (error) setError(null);
              }}
              placeholder="Goa trip"
              placeholderTextColor={c.textFaint}
              maxLength={40}
              editable={!createRoom.isPending}
              returnKeyType="done"
              onSubmitEditing={() => void handleCreate()}
            />
            {error ? (
              <Text style={styles.errorText} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
              (!valid || createRoom.isPending) && styles.disabled,
            ]}
            onPress={() => void handleCreate()}
            disabled={!valid || createRoom.isPending}
            accessibilityRole="button"
            accessibilityLabel="Create room"
          >
            {createRoom.isPending ? (
              <ActivityIndicator color={c.onPrimary} />
            ) : (
              <Text style={styles.primaryButtonText}>Create room</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
