import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { exportRoomCsv, exportRoomPdf } from '@/lib/export';
import { formatINR, SETTLED_THRESHOLD_PAISE } from '@/lib/money';
import {
  useArchiveRoom,
  useLeaveRoom,
  useRemoveMember,
  useRotateInviteCode,
  useUpdateRoom,
} from '@/lib/mutations';
import { useBalances, useMyPlan, useRoomPeople } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { colors, radius, spacing, typography, type ThemeColors } from '@/styles/theme';
import type { Room, RoomPerson } from '@/types/db';

const EMOJIS = ['🏖️', '🏠', '🍕', '✈️', '🎉', '🏕️', '🚗', '🎬', '⚽', '📚', '💼', '💸'];

type Props = {
  open: boolean;
  room: Room | null;
  onClose: () => void;
  onOpenInvite: () => void;
  onLeft: () => void;
};

type ConfirmAction =
  | { kind: 'rotate' }
  | { kind: 'remove'; user: RoomPerson }
  | { kind: 'archive' }
  | { kind: 'leave' };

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
      maxHeight: '88%',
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
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    title: {
      ...typography.title,
      color: c.text,
      flex: 1,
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
    scroll: {
      gap: spacing.lg,
      paddingBottom: spacing.lg,
    },
    section: {
      gap: spacing.sm,
    },
    sectionTitle: {
      ...typography.heading,
      color: c.text,
    },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    emojiGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    emojiCell: {
      width: 44,
      height: 44,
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
    input: {
      height: 48,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bg,
      paddingHorizontal: spacing.md,
      ...typography.body,
      color: c.text,
    },
    memberRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: spacing.sm,
    },
    memberInfo: {
      flex: 1,
      gap: 2,
    },
    memberNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    memberName: {
      ...typography.bodyStrong,
      color: c.text,
    },
    ownerBadge: {
      ...typography.micro,
      color: c.primary,
      backgroundColor: c.bubbleMine,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    memberNet: {
      ...typography.caption,
      color: c.textMuted,
      fontVariant: ['tabular-nums'],
    },
    removeBtn: {
      paddingHorizontal: spacing.sm,
      height: 36,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: c.border,
      justifyContent: 'center',
    },
    removeText: {
      ...typography.caption,
      color: c.danger,
    },
    primaryBtn: {
      height: 48,
      borderRadius: radius.button,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      ...typography.label,
      color: c.onPrimary,
    },
    secondaryBtn: {
      height: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    secondaryBtnText: {
      ...typography.label,
      color: c.text,
    },
    dangerBtn: {
      height: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: c.danger,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dangerBtnText: {
      ...typography.label,
      color: c.danger,
    },
    errorText: {
      ...typography.caption,
      color: c.danger,
    },
    toastText: {
      ...typography.caption,
      color: c.positive,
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

export function RoomInfoSheet({ open, room, onClose, onOpenInvite, onLeft }: Props) {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeStyles(c), [c]);

  const { userId } = useAuth();
  const supabase = useSupabase();
  const roomId = room?.id ?? '';
  const { data: people } = useRoomPeople(roomId);
  const { data: balances } = useBalances(roomId);
  const { data: plan } = useMyPlan();
  const isPro = Boolean(plan?.is_pro);

  const updateRoom = useUpdateRoom(roomId);
  const rotateCode = useRotateInviteCode(roomId);
  const removeMember = useRemoveMember(roomId);
  const leaveRoom = useLeaveRoom(roomId);
  const archiveRoom = useArchiveRoom(roomId);

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [emojiInput, setEmojiInput] = useState('💸');
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  async function handleExport(kind: 'csv' | 'pdf') {
    if (!room || exporting) return;
    if (!isPro) {
      setUpsellFeature('export');
      return;
    }
    setExporting(kind);
    setError(null);
    try {
      if (kind === 'csv') {
        await exportRoomCsv(supabase, room.id, room.name);
      } else {
        await exportRoomPdf(supabase, room.id, room.name);
      }
    } catch (e) {
      const feat = proFeatureFromError(e);
      if (feat) {
        setUpsellFeature(feat);
        return;
      }
      setError(dbErrorText(e));
    } finally {
      setExporting(null);
    }
  }

  function handleClose() {
    setEditing(false);
    setError(null);
    setNotice(null);
    onClose();
  }

  if (!room) return null;

  const members = (people ?? []).filter((p) => p.is_member);
  const meRow = members.find((m) => m.user_id === userId);
  const isOwner = meRow?.role === 'owner';
  const isArchived = Boolean(room.archived_at);

  const netMap = new Map<string, number>();
  for (const b of balances ?? []) {
    netMap.set(b.user_id, b.net_paise);
  }

  const busy =
    updateRoom.isPending ||
    rotateCode.isPending ||
    removeMember.isPending ||
    leaveRoom.isPending ||
    archiveRoom.isPending;

  async function handleSaveRename() {
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed.length > 40 || busy) return;
    setError(null);
    try {
      await updateRoom.mutateAsync({ name: trimmed, emoji: emojiInput });
      setEditing(false);
      setNotice('Room updated.');
    } catch (e) {
      setError(dbErrorText(e));
    }
  }

  async function handleConfirmAction() {
    if (!confirm || busy) return;
    setError(null);
    setNotice(null);
    try {
      if (confirm.kind === 'rotate') {
        const newCode = await rotateCode.mutateAsync();
        setConfirm(null);
        setNotice(`New invite code: ${newCode}`);
      } else if (confirm.kind === 'remove') {
        await removeMember.mutateAsync({ userId: confirm.user.user_id });
        setConfirm(null);
      } else if (confirm.kind === 'archive') {
        await archiveRoom.mutateAsync();
        setConfirm(null);
        onClose();
      } else if (confirm.kind === 'leave') {
        await leaveRoom.mutateAsync();
        setConfirm(null);
        onLeft();
      }
    } catch (e) {
      setConfirm(null);
      setError(dbErrorText(e));
    }
  }

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title} numberOfLines={1}>
              {room.emoji} {room.name}
            </Text>
            <Pressable style={styles.closeBtn} onPress={handleClose}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.scroll}>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            {notice ? <Text style={styles.toastText}>{notice}</Text> : null}

            {!isArchived ? (
              <View style={styles.section}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>Invite</Text>
                  <Text style={styles.memberNet}>Code: {room.invite_code}</Text>
                </View>
                <View style={styles.dialogBtns}>
                  <Pressable
                    style={[styles.secondaryBtn, { flex: 1 }]}
                    onPress={() => {
                      onClose();
                      onOpenInvite();
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Share invite</Text>
                  </Pressable>
                  {isOwner ? (
                    <Pressable
                      style={[styles.secondaryBtn, { flex: 1 }]}
                      onPress={() => setConfirm({ kind: 'rotate' })}
                      disabled={busy}
                    >
                      <Text style={styles.secondaryBtnText}>New code</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}

            {isOwner && !isArchived ? (
              <View style={styles.section}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>Room settings</Text>
                  {!editing ? (
                    <Pressable
                      onPress={() => {
                        setNameInput(room.name);
                        setEmojiInput(room.emoji);
                        setEditing(true);
                      }}
                    >
                      <Text style={{ ...typography.label, color: c.primary }}>Rename</Text>
                    </Pressable>
                  ) : null}
                </View>

                {editing ? (
                  <View style={styles.section}>
                    <View style={styles.emojiGrid}>
                      {EMOJIS.map((em) => (
                        <Pressable
                          key={em}
                          style={[
                            styles.emojiCell,
                            emojiInput === em && styles.emojiCellSelected,
                          ]}
                          onPress={() => setEmojiInput(em)}
                          accessibilityRole="button"
                          accessibilityLabel={`Select ${em}`}
                        >
                          <Text style={{ fontSize: 20 }}>{em}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      style={styles.input}
                      value={nameInput}
                      onChangeText={setNameInput}
                      maxLength={40}
                      placeholder="Room name"
                      placeholderTextColor={c.textFaint}
                    />
                    <View style={styles.dialogBtns}>
                      <Pressable
                        style={[styles.secondaryBtn, { flex: 1 }]}
                        onPress={() => setEditing(false)}
                      >
                        <Text style={styles.secondaryBtnText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.primaryBtn, { flex: 1 }]}
                        onPress={() => void handleSaveRename()}
                        disabled={busy || !nameInput.trim()}
                      >
                        <Text style={styles.primaryBtnText}>Save</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Members ({members.length})</Text>
              {members.map((m) => {
                const net = netMap.get(m.user_id) ?? 0;
                const settled = Math.abs(net) < SETTLED_THRESHOLD_PAISE;
                const netStr = settled
                  ? 'Settled'
                  : net > 0
                  ? `gets back ${formatINR(net)}`
                  : `owes ${formatINR(-net)}`;
                const canRemove = isOwner && !isArchived && m.user_id !== userId;

                return (
                  <View key={m.user_id} style={styles.memberRow}>
                    <View style={styles.memberInfo}>
                      <View style={styles.memberNameRow}>
                        <Text style={styles.memberName}>
                          {m.display_name}
                          {m.user_id === userId ? ' (You)' : ''}
                        </Text>
                        {m.role === 'owner' ? (
                          <Text style={styles.ownerBadge}>Owner</Text>
                        ) : null}
                      </View>
                      <Text style={styles.memberNet}>{netStr}</Text>
                    </View>
                    {canRemove ? (
                      <Pressable
                        style={styles.removeBtn}
                        onPress={() => setConfirm({ kind: 'remove', user: m })}
                        disabled={busy}
                      >
                        <Text style={styles.removeText}>Remove</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <View style={styles.section}>
              {!isArchived ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => {
                    if (!isPro) {
                      setUpsellFeature('recurring');
                      return;
                    }
                    onClose();
                    router.push({ pathname: '/recurring/[roomId]', params: { roomId: room.id } });
                  }}
                >
                  <Text style={styles.secondaryBtnText}>
                    {isPro ? 'Monthly bills' : 'Monthly bills · Pro'}
                  </Text>
                </Pressable>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => void handleExport('csv')}
                  disabled={busy || exporting !== null}
                >
                  <Text style={styles.secondaryBtnText}>
                    {exporting === 'csv'
                      ? 'Exporting…'
                      : isPro
                      ? 'Export CSV'
                      : 'CSV · Pro'}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => void handleExport('pdf')}
                  disabled={busy || exporting !== null}
                >
                  <Text style={styles.secondaryBtnText}>
                    {exporting === 'pdf'
                      ? 'Exporting…'
                      : isPro
                      ? 'Export PDF'
                      : 'PDF · Pro'}
                  </Text>
                </Pressable>
              </View>

              {isOwner && !isArchived ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => setConfirm({ kind: 'archive' })}
                  disabled={busy}
                >
                  <Text style={styles.secondaryBtnText}>Archive room</Text>
                </Pressable>
              ) : null}

              <Pressable
                style={styles.dangerBtn}
                onPress={() => setConfirm({ kind: 'leave' })}
                disabled={busy}
              >
                <Text style={styles.dangerBtnText}>Leave room</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>

      <Modal
        visible={confirm !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirm(null)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>
              {confirm?.kind === 'rotate'
                ? 'Make a new invite code?'
                : confirm?.kind === 'remove'
                ? `Remove ${confirm.user.display_name}?`
                : confirm?.kind === 'archive'
                ? 'Archive this room?'
                : 'Leave this room?'}
            </Text>
            <Text style={styles.dialogBody}>
              {confirm?.kind === 'rotate'
                ? 'The old code and links stop working.'
                : confirm?.kind === 'remove'
                ? 'They will lose access to this room.'
                : confirm?.kind === 'archive'
                ? 'The room becomes read-only. You can still read old bills and messages.'
                : "You'll lose access to its chat and bills."}
            </Text>
            <View style={styles.dialogBtns}>
              <Pressable
                style={[styles.secondaryBtn, { flex: 1 }]}
                onPress={() => setConfirm(null)}
                disabled={busy}
              >
                <Text style={styles.secondaryBtnText}>Keep</Text>
              </Pressable>
              <Pressable
                style={styles.dialogDangerBtn}
                onPress={() => void handleConfirmAction()}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color={c.onDanger} />
                ) : (
                  <Text style={styles.dialogDangerText}>
                    {confirm?.kind === 'rotate'
                      ? 'New code'
                      : confirm?.kind === 'remove'
                      ? 'Remove'
                      : confirm?.kind === 'archive'
                      ? 'Archive'
                      : 'Leave room'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <ProUpsellSheet
        open={Boolean(upsellFeature)}
        feature={upsellFeature}
        onClose={() => setUpsellFeature(null)}
      />
    </Modal>
  );
}
