import { useAuth, useClerk } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import * as Application from 'expo-application';
import { useRouter } from 'expo-router';
import { Bell, ChevronRight, Crown, ExternalLink, Info } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { useTabBarSpace } from '@/components/TabBar';
import {
  Avatar,
  Button,
  Card,
  Chip,
  ScreenHeader,
  Skeleton,
  TextField,
} from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { dbErrorText, type ProFeature } from '@/lib/errors';
import { useGuard } from '@/lib/guard';
import {
  formatINR,
  isValidUpiId,
  normaliseUpiId,
  SETTLED_THRESHOLD_PAISE,
} from '@/lib/money';
import { useUpdateProfile } from '@/lib/mutations';
import { canUsePush, getPushPermissionStatus, unregisterPush } from '@/lib/push';
import { useMyPlan, useMyProfile, useMyRooms } from '@/lib/queries';
import { useSupabase } from '@/lib/supabase';
import { makeSettingsStyles } from '@/styles/settings';
import { useTheme } from '@/styles/theme';

export default function SettingsScreen({ title = 'Settings' }: { title?: string }) {
  const c = useTheme();
  const tabSpace = useTabBarSpace();
  const styles = useMemo(() => makeSettingsStyles(c), [c]);

  const { ready } = useGuard();
  const { getToken, userId } = useAuth();
  const { signOut } = useClerk();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const router = useRouter();

  const {
    data: profile,
    isLoading: profileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useMyProfile();
  const { data: plan } = useMyPlan();
  const isPro = Boolean(plan?.is_pro);
  const { data: rooms } = useMyRooms();
  const updateProfile = useUpdateProfile();

  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftUpiId, setDraftUpiId] = useState<string | null>(null);
  const [draftUpiName, setDraftUpiName] = useState<string | null>(null);
  const [upiTouched, setUpiTouched] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmUpiChange, setConfirmUpiChange] = useState(false);

  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);
  const [remindSaving, setRemindSaving] = useState(false);
  const [pushStatus, setPushStatus] = useState<string>('unavailable');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [unsettledRooms, setUnsettledRooms] = useState<{ name: string; net: number }[]>([]);

  useEffect(() => {
    if (!canUsePush()) return;
    let active = true;
    void getPushPermissionStatus().then((s) => {
      if (active) setPushStatus(s);
    });
    return () => {
      active = false;
    };
  }, []);

  const displayName = draftName ?? profile?.display_name ?? '';
  const upiId = draftUpiId ?? profile?.upi_id ?? '';
  const upiName = draftUpiName ?? profile?.upi_name ?? '';

  const trimmedName = displayName.trim();
  const normUpi = normaliseUpiId(upiId);
  const upiValid = isValidUpiId(normUpi);
  const trimmedUpiName = upiName.trim();
  const formValid =
    trimmedName.length >= 1 &&
    trimmedName.length <= 40 &&
    upiValid &&
    trimmedUpiName.length >= 1 &&
    trimmedUpiName.length <= 60;

  const hasChanges =
    Boolean(profile) &&
    (trimmedName !== profile?.display_name ||
      normUpi !== profile?.upi_id ||
      trimmedUpiName !== profile?.upi_name);

  const upiChanged = Boolean(profile) && normUpi !== profile?.upi_id;

  async function updateRemindPref(patch: { auto_remind?: boolean; remind_every_days?: 3 | 7 }) {
    if (!isPro) {
      setUpsellFeature('auto_remind');
      return;
    }
    if (!userId || remindSaving) return;
    setRemindSaving(true);
    try {
      const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
      if (error) throw error;
      void queryClient.invalidateQueries({ queryKey: ['profile', userId] });
    } catch (e) {
      setSaveError(dbErrorText(e));
    } finally {
      setRemindSaving(false);
    }
  }

  async function saveProfileNow() {
    if (!formValid || updateProfile.isPending) return;
    setSaveError(null);
    setSaveNotice(null);
    try {
      await updateProfile.mutateAsync({
        display_name: trimmedName,
        upi_id: normUpi,
        upi_name: trimmedUpiName,
      });
      setDraftName(null);
      setDraftUpiId(null);
      setDraftUpiName(null);
      setConfirmUpiChange(false);
      setSaveNotice('Saved.');
    } catch (e) {
      setConfirmUpiChange(false);
      setSaveError(dbErrorText(e));
    }
  }

  function handleSavePress() {
    setUpiTouched(true);
    if (!formValid || !hasChanges) return;
    if (upiChanged) {
      setConfirmUpiChange(true);
      return;
    }
    void saveProfileNow();
  }

  async function handleDeleteAccount() {
    if (deleteConfirmText.trim() !== 'DELETE' || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    setUnsettledRooms([]);
    try {
      await apiFetch<{ ok: boolean }>('/api/account/delete', getToken, {
        method: 'POST',
        body: {},
      });
      setDeleteOpen(false);
      await signOut();
      queryClient.clear();
      router.replace('/');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'not_settled') {
        const list = (rooms ?? [])
          .filter((r) => Math.abs(r.my_net_paise) >= SETTLED_THRESHOLD_PAISE)
          .map((r) => ({ name: r.name, net: r.my_net_paise }));
        setUnsettledRooms(list);
        setDeleteError('Settle up in every room first.');
      } else if (e instanceof ApiError) {
        setDeleteError(e.message);
      } else {
        setDeleteError(dbErrorText(e));
      }
    } finally {
      setDeleting(false);
    }
  }

  if (!ready || profileLoading) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        <ScreenHeader title={title} showBack={false} />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Card>
                <Skeleton width="35%" height={18} />
                <Skeleton width="100%" height={48} />
                <Skeleton width="100%" height={48} />
                <Skeleton width="100%" height={48} />
              </Card>
              <Card>
                <Skeleton width="40%" height={18} />
                <Skeleton width="100%" height={40} />
                <Skeleton width="100%" height={40} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (profileError) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
        <ScreenHeader title={title} showBack={false} />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.centerBox}>
              <Card>
                <Text style={styles.errorText}>{dbErrorText(profileError)}</Text>
                <Button
                  label="Try again"
                  variant="secondary"
                  onPress={() => void refetchProfile()}
                />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const siteUrl = process.env.EXPO_PUBLIC_SITE_URL ?? '';
  const appVersion = Application.nativeApplicationVersion ?? '1.0.0';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <ScreenHeader title={title} showBack={false} />

      <View style={styles.bodyWrap}>
        <View style={styles.wrapper}>
          <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabSpace }]} keyboardShouldPersistTaps="handled">
            {/* Profile card */}
            <Text style={styles.sectionLabel}>Profile</Text>
            <Card>
              <View style={styles.profileHeader}>
                <Avatar userId={userId ?? undefined} name={displayName || 'You'} size={44} />
                <View style={styles.profileMeta}>
                  <Text style={styles.profileName} numberOfLines={1}>
                    {displayName || 'Your profile'}
                  </Text>
                  <Text style={styles.profileUpi} numberOfLines={1}>
                    {normUpi || 'No UPI ID yet'}
                  </Text>
                </View>
              </View>

              <TextField
                label="Your name"
                value={displayName}
                onChangeText={(t) => {
                  setDraftName(t);
                  setSaveNotice(null);
                }}
                maxLength={40}
                placeholder="Your name"
              />

              <TextField
                label="UPI ID"
                value={upiId}
                onChangeText={(t) => {
                  setDraftUpiId(t);
                  setSaveNotice(null);
                }}
                onBlur={() => {
                  setUpiTouched(true);
                  setDraftUpiId(normaliseUpiId(upiId));
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="name@okaxis"
                error={upiTouched && !upiValid ? 'Enter a UPI ID like name@okaxis' : undefined}
                valid={upiTouched && upiValid}
              />

              <TextField
                label="Name on your bank account"
                value={upiName}
                onChangeText={(t) => {
                  setDraftUpiName(t);
                  setSaveNotice(null);
                }}
                maxLength={60}
                placeholder="Bank account name"
              />

              {saveError ? <Text style={styles.errorText}>{saveError}</Text> : null}
              {saveNotice ? <Text style={styles.validText}>{saveNotice}</Text> : null}

              <Button
                label="Save changes"
                variant="primary"
                loading={updateProfile.isPending}
                disabled={!formValid || !hasChanges || updateProfile.isPending}
                onPress={handleSavePress}
                fullWidth
              />
            </Card>

            {/* Grouped Plan & Reminders rows */}
            <Text style={styles.sectionLabel}>Plan and reminders</Text>
            <Card style={styles.rowsCard}>
              <Pressable
                style={({ pressed }) => [
                  styles.rowItem,
                  styles.rowDivider,
                  pressed && { backgroundColor: c.surfaceAlt },
                  Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                ]}
                onPress={() => router.push('/pro')}
                accessibilityRole="button"
                accessibilityLabel="Manage Hisaab Pro plan"
              >
                <View style={styles.rowLeft}>
                  <Crown
                    size={22}
                    strokeWidth={2}
                    color={isPro ? c.primary : c.textMuted}
                  />
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>
                      {isPro ? 'Hisaab Pro' : 'Free plan'}
                    </Text>
                    <Text style={styles.rowSub}>
                      {isPro ? '₹10/month · Active' : '₹10/month for Pro features'}
                    </Text>
                  </View>
                </View>
                <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
              </Pressable>

              <View style={[styles.rowItem, (!isPro || (profile?.auto_remind ?? true)) && styles.rowDivider]}>
                <View style={styles.rowLeft}>
                  <Bell size={22} strokeWidth={2} color={c.textMuted} />
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>Auto reminders</Text>
                    <Text style={styles.rowSub}>
                      {isPro ? 'Nudge friends with unsettled balances' : 'Hisaab Pro feature'}
                    </Text>
                  </View>
                </View>
                <Switch
                  value={isPro ? Boolean(profile?.auto_remind ?? true) : false}
                  onValueChange={(val) => void updateRemindPref({ auto_remind: val })}
                  disabled={remindSaving}
                  trackColor={{ false: c.border, true: c.primary }}
                  thumbColor={c.surface}
                />
              </View>

              {!isPro || (profile?.auto_remind ?? true) ? (
                <View style={styles.rowItem}>
                  <Text style={styles.rowSub}>Remind every</Text>
                  <View style={styles.chipsRow}>
                    {([3, 7] as const).map((days) => (
                      <Chip
                        key={days}
                        label={`${days} days`}
                        selected={isPro && (profile?.remind_every_days ?? 3) === days}
                        disabled={remindSaving}
                        onPress={() => void updateRemindPref({ remind_every_days: days })}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </Card>

            {/* Grouped Notifications + About rows */}
            <Text style={styles.sectionLabel}>App</Text>
            <Card style={styles.rowsCard}>
              {Platform.OS === 'android' && pushStatus !== 'unavailable' ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.rowItem,
                    styles.rowDivider,
                    pressed && { backgroundColor: c.surfaceAlt },
                  ]}
                  onPress={() => void Linking.openSettings()}
                  accessibilityRole="button"
                  accessibilityLabel="Notification permissions"
                >
                  <View style={styles.rowLeft}>
                    <Bell size={22} strokeWidth={2} color={c.textMuted} />
                    <View style={styles.rowTextCol}>
                      <Text style={styles.rowTitle}>Notifications</Text>
                      <Text style={styles.rowSub}>
                        {pushStatus === 'granted' ? 'On' : 'Off · Open system settings'}
                      </Text>
                    </View>
                  </View>
                  <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                </Pressable>
              ) : null}

              {siteUrl ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.rowItem,
                    styles.rowDivider,
                    pressed && { backgroundColor: c.surfaceAlt },
                    Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
                  ]}
                  onPress={() => void Linking.openURL(siteUrl)}
                  accessibilityRole="button"
                  accessibilityLabel="Get the Android app"
                >
                  <View style={styles.rowLeft}>
                    <ExternalLink size={22} strokeWidth={2} color={c.textMuted} />
                    <View style={styles.rowTextCol}>
                      <Text style={styles.rowTitle}>Get the Android app</Text>
                      <Text style={styles.rowSub}>Download APK from Hisaab site</Text>
                    </View>
                  </View>
                  <ChevronRight size={20} strokeWidth={2} color={c.textFaint} />
                </Pressable>
              ) : null}

              <View style={styles.rowItem}>
                <View style={styles.rowLeft}>
                  <Info size={22} strokeWidth={2} color={c.textMuted} />
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>About Hisaab · v{appVersion}</Text>
                    <Text style={styles.rowSub}>
                      Keeps your name, UPI ID, rooms, bills, payments, chat and receipts. Room members see your name and UPI ID to pay you.
                    </Text>
                  </View>
                </View>
              </View>
            </Card>

            {/* Account actions */}
            <Text style={styles.sectionLabel}>Account</Text>
            <View style={styles.actionsGroup}>
              <Button
                label="Sign out"
                variant="secondary"
                onPress={async () => {
                  await unregisterPush(supabase);
                  await signOut();
                  queryClient.clear();
                  router.replace('/');
                }}
                fullWidth
              />
              <Button
                label="Delete my account"
                variant="danger"
                onPress={() => {
                  setDeleteConfirmText('');
                  setDeleteError(null);
                  setUnsettledRooms([]);
                  setDeleteOpen(true);
                }}
                fullWidth
              />
            </View>
          </ScrollView>
        </View>
      </View>

      <Modal
        visible={confirmUpiChange}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmUpiChange(false)}
      >
        <View style={styles.dialogOverlay}>
          <Pressable
            style={styles.dialogBackdrop}
            onPress={() => setConfirmUpiChange(false)}
          />
          <View style={styles.dialogCard}>
            <Text style={styles.sectionHeading}>Change your UPI ID?</Text>
            <Text style={styles.helper}>
              Your rooms will see a message that your UPI ID changed.
            </Text>
            <View style={styles.dialogBtns}>
              <View style={styles.dialogSlot}>
                <Button
                  label="Keep"
                  variant="secondary"
                  onPress={() => setConfirmUpiChange(false)}
                  fullWidth
                />
              </View>
              <View style={styles.dialogSlot}>
                <Button
                  label="Change UPI ID"
                  variant="primary"
                  loading={updateProfile.isPending}
                  onPress={() => void saveProfileNow()}
                  fullWidth
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={deleteOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      >
        <View style={styles.dialogOverlay}>
          <Pressable
            style={styles.dialogBackdrop}
            onPress={() => {
              if (!deleting) setDeleteOpen(false);
            }}
          />
          <View style={styles.dialogCard}>
            <Text style={styles.sectionHeading}>Delete my account</Text>
            <Text style={styles.helper}>
              You must be settled up in every room. Your old bills stay but show Deleted user. Type DELETE to confirm.
            </Text>
            <TextField
              label="Type DELETE to confirm"
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder="DELETE"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!deleting}
            />
            {deleteError ? <Text style={styles.errorText}>{deleteError}</Text> : null}
            {unsettledRooms.map((r) => (
              <Text key={r.name} style={styles.errorText}>
                • {r.name}: {r.net > 0 ? `owed ${formatINR(r.net)}` : `owe ${formatINR(-r.net)}`}
              </Text>
            ))}
            <View style={styles.dialogBtns}>
              <View style={styles.dialogSlot}>
                <Button
                  label="Keep"
                  variant="secondary"
                  disabled={deleting}
                  onPress={() => setDeleteOpen(false)}
                  fullWidth
                />
              </View>
              <View style={styles.dialogSlot}>
                <Button
                  label="Delete account"
                  variant="dangerSolid"
                  loading={deleting}
                  disabled={deleteConfirmText.trim() !== 'DELETE' || deleting}
                  onPress={() => void handleDeleteAccount()}
                  fullWidth
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <ProUpsellSheet
        open={Boolean(upsellFeature)}
        feature={upsellFeature}
        onClose={() => setUpsellFeature(null)}
      />
    </SafeAreaView>
  );
}
