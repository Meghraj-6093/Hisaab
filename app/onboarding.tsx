import { useAuth, useClerk, useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dbErrorText } from '@/lib/errors';
import { consumePendingJoinCode, useAuthScreenRedirect } from '@/lib/guard';
import { isValidUpiId, normaliseUpiId } from '@/lib/money';
import { unregisterPush } from '@/lib/push';
import { useSupabase } from '@/lib/supabase';
import { makeOnboardingStyles } from '@/styles/onboarding';
import { colors } from '@/styles/theme';

export default function OnboardingScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeOnboardingStyles(c), [c]);

  const { checking } = useAuthScreenRedirect('onboarding');
  const { userId } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [displayName, setDisplayName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiTouched, setUpiTouched] = useState(false);
  const [upiName, setUpiName] = useState('');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!displayName && user) {
      const initial = (user.firstName ?? user.fullName ?? '').trim().slice(0, 40);
      if (initial) setDisplayName(initial);
    }
  }, [user, displayName]);

  const trimmedName = displayName.trim();
  const normUpi = normaliseUpiId(upiId);
  const upiValid = isValidUpiId(normUpi);
  const trimmedUpiName = upiName.trim();

  const nameValid = trimmedName.length >= 1 && trimmedName.length <= 40;
  const upiNameValid = trimmedUpiName.length >= 1 && trimmedUpiName.length <= 60;
  const formValid = nameValid && upiValid && upiNameValid;

  const upiError =
    upiTouched && normUpi.length > 0 && !upiValid
      ? 'Enter a UPI ID like name@okaxis'
      : upiTouched && normUpi.length === 0
      ? 'Enter your UPI ID'
      : null;

  async function handleSave() {
    setUpiTouched(true);
    if (!formValid || saving) return;

    setSaving(true);
    setSubmitError(null);
    try {
      const { error } = await supabase.from('profiles').insert({
        display_name: trimmedName,
        upi_id: normUpi,
        upi_name: trimmedUpiName,
      });
      if (error) {
        setSubmitError(dbErrorText(error));
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['profile', userId] });
      const code = consumePendingJoinCode();
      if (code) {
        router.replace({ pathname: '/join' as never, params: { code } } as never);
      } else {
        router.replace('/rooms');
      }
    } catch (e) {
      setSubmitError(dbErrorText(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await unregisterPush(supabase);
    await signOut();
    router.replace('/');
  }

  if (checking) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.container}>
            <Text style={styles.title}>Set up how friends pay you</Text>

            <View style={styles.card}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Your name</Text>
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={(t) => {
                    setDisplayName(t);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="Riya"
                  placeholderTextColor={c.textFaint}
                  maxLength={40}
                  autoCapitalize="words"
                  editable={!saving}
                />
                <Text style={styles.helper}>What friends see in rooms, 1 to 40 characters.</Text>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>UPI ID</Text>
                <TextInput
                  style={[
                    styles.input,
                    upiError ? styles.inputError : upiTouched && upiValid ? styles.inputValid : null,
                  ]}
                  value={upiId}
                  onChangeText={(t) => {
                    setUpiId(t);
                    if (submitError) setSubmitError(null);
                  }}
                  onBlur={() => {
                    setUpiTouched(true);
                    setUpiId((v) => normaliseUpiId(v));
                  }}
                  placeholder="name@okaxis"
                  placeholderTextColor={c.textFaint}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!saving}
                />
                {upiError ? (
                  <Text style={styles.errorText} accessibilityLiveRegion="polite">
                    {upiError}
                  </Text>
                ) : upiTouched && upiValid ? (
                  <Text style={styles.validText} accessibilityLiveRegion="polite">
                    Looks right
                  </Text>
                ) : (
                  <Text style={styles.helper}>
                    Like name@okaxis or 98xxxxxx10@paytm. Find it in your UPI app under your profile.
                  </Text>
                )}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Name on your bank account</Text>
                <TextInput
                  style={styles.input}
                  value={upiName}
                  onChangeText={(t) => {
                    setUpiName(t);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="Riya Shah"
                  placeholderTextColor={c.textFaint}
                  maxLength={60}
                  autoCapitalize="words"
                  editable={!saving}
                />
                <Text style={styles.helper}>
                  Shown in the UPI app when friends pay you, so they know it's really you.
                </Text>
              </View>

              <Text style={styles.warningNote}>
                Double-check it. Money sent to a wrong UPI ID is hard to get back.
              </Text>

              {submitError ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {submitError}
                </Text>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                  (!formValid || saving) && styles.disabled,
                ]}
                onPress={() => void handleSave()}
                disabled={!formValid || saving}
                accessibilityRole="button"
                accessibilityLabel="Save and continue"
              >
                {saving ? (
                  <ActivityIndicator color={c.onPrimary} />
                ) : (
                  <Text style={styles.primaryButtonText}>Save and continue</Text>
                )}
              </Pressable>
            </View>

            <Pressable
              style={styles.signOutButton}
              onPress={() => void handleSignOut()}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
            >
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
