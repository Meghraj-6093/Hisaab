import { useAuth, useClerk } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import * as Application from 'expo-application';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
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
import { colors } from '@/styles/theme';

export default function SettingsScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeSettingsStyles(c), [c]);

  const { ready } = useGuard();
  const { getToken, userId } = useAuth();
  const { signOut } = useClerk();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: profile, isLoading: profileLoading } = useMyProfile();
  const { data: plan } = useMyPlan();
  const isPro = Boolean(plan?.is_pro);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);
  const [remindSaving, setRemindSaving] = useState(false);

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
  const { data: rooms } = useMyRooms();
  const updateProfile = useUpdateProfile();

  const [displayName, setDisplayName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiTouched, setUpiTouched] = useState(false);
  const [upiName, setUpiName] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmUpiChange, setConfirmUpiChange] = useState(false);

  const [pushStatus, setPushStatus] = useState<string>('unavailable');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [unsettledRooms, setUnsettledRooms] = useState<
    Array<{ name: string; net: number }>
  >([]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name);
      setUpiId(profile.upi_id);
      setUpiName(profile.upi_name);
    }
  }, [profile]);

  useEffect(() => {
    if (!canUsePush()) return;
    void getPushPermissionStatus().then((s) => setPushStatus(s));
  }, []);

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
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={c.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const siteUrl = process.env.EXPO_PUBLIC_SITE_URL ?? '';
  const appVersion =
    Application.nativeApplicationVersion ?? '1.0.0';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrapper}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Settings</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Profile</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Your name</Text>
              <TextInput
                style={styles.input}
                value={displayName}
                onChangeText={(t) => {
                  setDisplayName(t);
                  setSaveNotice(null);
                }}
                maxLength={40}
                placeholder="Your name"
                placeholderTextColor={c.textFaint}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>UPI ID</Text>
              <TextInput
                style={[
                  styles.input,
                  upiTouched && !upiValid
                    ? styles.inputError
                    : upiTouched && upiValid
                    ? styles.inputValid
                    : null,
                ]}
                value={upiId}
                onChangeText={(t) => {
                  setUpiId(t);
                  setSaveNotice(null);
                }}
                onBlur={() => {
                  setUpiTouched(true);
                  setUpiId((v) => normaliseUpiId(v));
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="name@okaxis"
                placeholderTextColor={c.textFaint}
              />
              {upiTouched && !upiValid ? (
                <Text style={styles.errorText}>Enter a UPI ID like name@okaxis</Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Name on your bank account</Text>
              <TextInput
                style={styles.input}
                value={upiName}
                onChangeText={(t) => {
                  setUpiName(t);
                  setSaveNotice(null);
                }}
                maxLength={60}
                placeholder="Bank account name"
                placeholderTextColor={c.textFaint}
              />
            </View>

            {saveError ? <Text style={styles.errorText}>{saveError}</Text> : null}
            {saveNotice ? <Text style={styles.validText}>{saveNotice}</Text> : null}

            <Pressable
              style={[
                styles.primaryBtn,
                (!formValid || !hasChanges || updateProfile.isPending) && styles.disabled,
              ]}
              onPress={handleSavePress}
              disabled={!formValid || !hasChanges || updateProfile.isPending}
            >
              {updateProfile.isPending ? (
                <ActivityIndicator color={c.onPrimary} />
              ) : (
                <Text style={styles.primaryBtnText}>Save changes</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>Plan</Text>
            <View style={styles.rowBetween}>
              <Text style={styles.helper}>
                {isPro ? 'Hisaab Pro (₹10/month)' : 'Free plan · ₹10/month for Pro'}
              </Text>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => router.push('/pro')}
              >
                <Text style={styles.secondaryBtnText}>Manage plan</Text>
              </Pressable>
            </View>

            <View style={styles.rowBetween}>
              <Text style={styles.helper}>
                {isPro ? 'Auto reminders' : 'Auto reminders · Pro'}
              </Text>
              <Switch
                value={isPro ? Boolean(profile?.auto_remind ?? true) : false}
                onValueChange={(val) => void updateRemindPref({ auto_remind: val })}
                disabled={remindSaving}
              />
            </View>

            {!isPro || (profile?.auto_remind ?? true) ? (
              <View style={styles.rowBetween}>
                <Text style={styles.helper}>Remind every</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {([3, 7] as const).map((days) => {
                    const active = (profile?.remind_every_days ?? 3) === days;
                    return (
                      <Pressable
                        key={days}
                        style={[
                          styles.secondaryBtn,
                          active && isPro && { borderColor: c.primary, borderWidth: 2 },
                        ]}
                        onPress={() => void updateRemindPref({ remind_every_days: days })}
                        disabled={remindSaving}
                      >
                        <Text
                          style={[
                            styles.secondaryBtnText,
                            active && isPro && { color: c.primary },
                          ]}
                        >
                          {days} days
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>

          {Platform.OS === 'android' && pushStatus !== 'unavailable' ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>Notifications</Text>
              <View style={styles.rowBetween}>
                <Text style={styles.helper}>
                  Status: {pushStatus === 'granted' ? 'On' : 'Off'}
                </Text>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => void Linking.openSettings()}
                >
                  <Text style={styles.secondaryBtnText}>System settings</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>About Hisaab</Text>
            <Text style={styles.helper}>Version {appVersion}</Text>
            {siteUrl ? (
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => void Linking.openURL(siteUrl)}
              >
                <Text style={styles.secondaryBtnText}>Get the Android app</Text>
              </Pressable>
            ) : null}
            <Text style={styles.helper}>
              Hisaab keeps your name, UPI ID, rooms, bills, payments, chat messages and any receipt photos you add. People in your rooms can see your name and UPI ID so they can pay you.
            </Text>
          </View>

          <View style={styles.card}>
            <Pressable
              style={styles.secondaryBtn}
              onPress={async () => {
                await unregisterPush(supabase);
                await signOut();
                queryClient.clear();
                router.replace('/');
              }}
            >
              <Text style={styles.secondaryBtnText}>Sign out</Text>
            </Pressable>

            <Pressable
              style={styles.dangerBtn}
              onPress={() => {
                setDeleteConfirmText('');
                setDeleteError(null);
                setUnsettledRooms([]);
                setDeleteOpen(true);
              }}
            >
              <Text style={styles.dangerBtnText}>Delete my account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>

      <Modal
        visible={confirmUpiChange}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmUpiChange(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogCard}>
            <Text style={styles.sectionHeading}>Change your UPI ID?</Text>
            <Text style={styles.helper}>
              Your rooms will see a message that your UPI ID changed.
            </Text>
            <View style={styles.dialogBtns}>
              <Pressable
                style={[styles.secondaryBtn, { flex: 1 }]}
                onPress={() => setConfirmUpiChange(false)}
              >
                <Text style={styles.secondaryBtnText}>Keep</Text>
              </Pressable>
              <Pressable
                style={[styles.primaryBtn, { flex: 1 }]}
                onPress={() => void saveProfileNow()}
              >
                <Text style={styles.primaryBtnText}>Change UPI ID</Text>
              </Pressable>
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
          <View style={styles.dialogCard}>
            <Text style={styles.sectionHeading}>Delete my account</Text>
            <Text style={styles.helper}>
              You must be settled up in every room. Your old bills stay but show 'Deleted user'. Type DELETE to confirm.
            </Text>
            <TextInput
              style={styles.input}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder="DELETE"
              placeholderTextColor={c.textFaint}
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
              <Pressable
                style={[styles.secondaryBtn, { flex: 1 }]}
                onPress={() => setDeleteOpen(false)}
                disabled={deleting}
              >
                <Text style={styles.secondaryBtnText}>Keep</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.dialogDangerBtn,
                  (deleteConfirmText.trim() !== 'DELETE' || deleting) && styles.disabled,
                ]}
                onPress={() => void handleDeleteAccount()}
                disabled={deleteConfirmText.trim() !== 'DELETE' || deleting}
              >
                {deleting ? (
                  <ActivityIndicator color={c.onDanger} />
                ) : (
                  <Text style={styles.dialogDangerText}>Delete account</Text>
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
    </SafeAreaView>
  );
}
