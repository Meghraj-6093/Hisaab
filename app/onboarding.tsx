import { useAuth, useClerk, useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Skeleton, TextField } from '@/components/ui';
import { dbErrorText } from '@/lib/errors';
import { useAuthScreenRedirect } from '@/lib/guard';
import { isValidUpiId, normaliseUpiId } from '@/lib/money';
import { unregisterPush } from '@/lib/push';
import { useSupabase } from '@/lib/supabase';
import { makeOnboardingStyles } from '@/styles/onboarding';
import { useTheme } from '@/styles/theme';

export default function OnboardingScreen() {
  const c = useTheme();
  const styles = useMemo(() => makeOnboardingStyles(c), [c]);

  const { checking, profileError, retryProfile } = useAuthScreenRedirect('onboarding');
  const { userId } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [upiId, setUpiId] = useState('');
  const [upiTouched, setUpiTouched] = useState(false);
  const [upiName, setUpiName] = useState('');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const defaultName = (user?.firstName ?? user?.fullName ?? '').trim().slice(0, 40);
  const displayName = displayNameDraft ?? defaultName;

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
      // The redirect (back to /join with a pending invite code, or /rooms) is
      // handled once by useAuthScreenRedirect when the profile arrives. Doing it
      // here too raced with the guard and could drop the invite code.
      await queryClient.invalidateQueries({ queryKey: ['profile', userId] });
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

  if (profileError) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.scroll}>
          <View style={styles.container}>
            <Card>
              <Text style={styles.title}>We couldn’t load your profile</Text>
              <Text>Check your internet and try again.</Text>
              <Button label="Try again" onPress={retryProfile} />
            </Card>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (checking) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.scroll}>
          <View style={styles.container}>
            <Skeleton width="70%" height={28} />
            <Card>
              <Skeleton width="100%" height={48} />
              <Skeleton width="100%" height={48} />
              <Skeleton width="100%" height={48} />
            </Card>
          </View>
        </View>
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

            <Card>
              <TextField
                label="Your name"
                value={displayName}
                onChangeText={(t) => {
                  setDisplayNameDraft(t);
                  if (submitError) setSubmitError(null);
                }}
                placeholder="Riya"
                maxLength={40}
                autoCapitalize="words"
                editable={!saving}
                helper="What friends see in rooms, 1 to 40 characters."
              />

              <TextField
                label="UPI ID"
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
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!saving}
                error={upiError}
                valid={upiTouched && upiValid}
                helper={
                  upiError
                    ? undefined
                    : upiTouched && upiValid
                    ? 'Looks right'
                    : 'Like name@okaxis or 98xxxxxx10@paytm. Find it in your UPI app under your profile.'
                }
              />

              <TextField
                label="Name on your bank account"
                value={upiName}
                onChangeText={(t) => {
                  setUpiName(t);
                  if (submitError) setSubmitError(null);
                }}
                placeholder="Riya Shah"
                maxLength={60}
                autoCapitalize="words"
                editable={!saving}
                helper="Shown in the UPI app when friends pay you, so they know it&apos;s really you."
              />

              <Text style={styles.warningNote}>
                Double-check it. Money sent to a wrong UPI ID is hard to get back.
              </Text>

              {submitError ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {submitError}
                </Text>
              ) : null}

              <Button
                label="Save and continue"
                variant="primary"
                loading={saving}
                disabled={!formValid || saving}
                onPress={() => void handleSave()}
                fullWidth
              />
            </Card>

            <Button
              label="Sign out"
              variant="ghost"
              disabled={saving}
              onPress={() => void handleSignOut()}
              fullWidth
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
